# Agent Workflow Runner MVP Design

Date: 2026-08-14

Status: Approved for implementation planning

## 1. Purpose

Build a small, code-driven orchestration runner using the OpenAI Agents SDK. The runner must separate planning, human approval, implementation, integration, and review while binding every agent role to an explicit provider, model, and reasoning effort.

The initial workflow is:

1. GPT-5.6 Sol at high effort creates a structured implementation plan.
2. A human reviews and approves the exact plan and workflow configuration.
3. GPT-5.6 Luna at max effort and a DeepSeek model implement approved tasks in isolated Git worktrees, in parallel only when safe.
4. The runner integrates successful task commits in a deterministic order and runs configured checks.
5. GPT-5.6 Sol at high effort reviews the integrated diff and check results.

This project is not a clone of Symphony or hiroppy/orchestrators. Symphony is an issue-driven system for continuously running Codex tasks in isolated workspaces, while hiroppy/orchestrators aggregates multiple Symphony instances into Slack and Linear operations. This MVP owns the inner, single-run execution protocol: exact model binding, approval, scheduling, integration, and review. A future issue tracker or Slack layer can invoke this runner.

## 2. Definition of Deterministic Control

The runner guarantees workflow determinism, not identical LLM output.

It guarantees that:

- every role resolves to an explicit provider, API shape, model identifier, and effort;
- no SDK default or provider fallback can silently replace the configured model;
- implementation cannot begin before an explicit approval record exists;
- approval binds hashes of both the plan and effective configuration;
- only tasks whose dependencies are satisfied may run;
- tasks run concurrently only when their declared file scopes are provably disjoint;
- successful task changes are integrated in topological order and then by task ID;
- the effective model binding and available usage metadata are recorded for every call;
- unsupported provider capabilities cause a visible failure instead of silently dropping settings.

It does not guarantee byte-for-byte identical code across repeated runs. Provider-side model behavior, stochastic sampling, infrastructure, and upstream model snapshots can change. Exact model snapshots should be used when providers expose stable snapshot identifiers.

## 3. Goals

- Prove that OpenAI and DeepSeek agents can participate in one code-owned workflow.
- Make the plan-to-execution approval boundary impossible for an agent to bypass.
- Keep model and effort selection declarative while enforcing it in Python.
- Run independent implementation tasks concurrently without sharing a writable worktree.
- Preserve inspectable run artifacts and a complete state transition log.
- Leave the user's source branch and working tree unchanged.
- Provide unit tests that exercise the real orchestrator with fake model implementations.
- Provide opt-in live smoke tests for both providers.

## 4. Non-goals

- Slack or Linear integration
- A background daemon or task queue
- Automatic push, pull request creation, merge, or deployment
- Automatic conflict resolution
- An autonomous rework loop
- Multi-host distributed execution
- A web UI
- A hardened security sandbox for untrusted repositories or prompts
- Provider fallback or automatic model substitution
- General-purpose workflow graph authoring

## 5. Technology and Project Layout

Use Python 3.12 and `uv`. The package will use `openai-agents`, Pydantic models, YAML configuration, and a small CLI framework.

Planned layout:

```text
agent-workflow-runner/
├── pyproject.toml
├── uv.lock
├── README.md
├── .env.example
├── .gitignore
├── config/
│   └── workflow.example.yaml
├── docs/
│   └── superpowers/specs/
├── src/agent_workflow_runner/
│   ├── cli.py
│   ├── config.py
│   ├── domain.py
│   ├── state.py
│   ├── providers.py
│   ├── planner.py
│   ├── scheduler.py
│   ├── worker.py
│   ├── workspace.py
│   ├── checks.py
│   ├── reviewer.py
│   └── events.py
└── tests/
    ├── unit/
    └── live/
```

Runtime state defaults to a user state directory outside the target repository, for example `~/.local/state/agent-workflow-runner`. A CLI option and environment variable may override it for tests and local experimentation.

## 6. CLI Contract

The MVP deliberately separates commands so that planning and execution cannot occur in one uninterrupted model-controlled path.

```bash
agent-runner doctor [--live]

agent-runner plan \
  --repo /absolute/path/to/repository \
  --task "Add authentication" \
  --config config/workflow.yaml

agent-runner show <run-id>
agent-runner approve <run-id>
agent-runner reject <run-id> --reason "Split the migration task"
agent-runner execute <run-id>
agent-runner status <run-id>
```

`plan` validates the repository and configuration, captures the base commit, invokes only the planner, writes a draft plan, and exits. It never starts workers.

`approve` displays the plan summary and effective role bindings, requires an interactive confirmation, and stores the plan hash, configuration hash, approver timestamp, and base commit. There is no `--yes` flag in the MVP. Tests call the approval service directly with an explicit test approver rather than bypassing production CLI behavior.

`execute` refuses to run unless the approval is valid. It revalidates hashes, base commit, repository cleanliness, role bindings, dependencies, and file scopes before creating worktrees.

`doctor` performs offline configuration checks by default. `doctor --live` makes minimal provider calls to verify credentials, model access, API shape, structured output, tool calling, and effective reasoning settings. Live checks are opt-in because they incur API usage.

## 7. State Machine

Allowed transitions are encoded as an explicit table in application code:

```text
DRAFT -> APPROVED
DRAFT -> REJECTED
APPROVED -> EXECUTING
EXECUTING -> REVIEWING
EXECUTING -> FAILED
REVIEWING -> COMPLETED
REVIEWING -> CHANGES_REQUESTED
REVIEWING -> FAILED
```

All other transitions fail closed. State changes are atomic and appended to `events.jsonl` before the CLI reports success.

An interrupted `EXECUTING` run is not automatically resumed in the MVP. Its worktrees and artifacts remain available for inspection. A later version may introduce a guarded resume protocol.

## 8. Workflow Configuration

Example configuration:

```yaml
version: 1

agents:
  planner:
    provider: openai
    api: responses
    model: gpt-5.6-sol
    effort: high

  luna_worker:
    provider: openai
    api: responses
    model: gpt-5.6-luna
    effort: max

  deepseek_worker:
    provider: deepseek
    api: responses
    model: deepseek-v4-flash
    effort: high

  reviewer:
    provider: openai
    api: responses
    model: gpt-5.6-sol
    effort: high

execution:
  max_parallel_tasks: 2
  command_timeout_seconds: 600
  require_clean_repository: true

checks:
  commands: []
```

Each role is validated into an immutable `ResolvedModelSpec`. A role is not allowed to contain an empty model name, `auto`, a model family wildcard, or a fallback list.

The OpenAI provider uses the native Responses model path. The DeepSeek role receives a concrete per-agent `OpenAIResponsesModel` backed by a separate `AsyncOpenAI` client configured with the DeepSeek base URL and credential. This avoids changing the SDK's global default client and prevents one provider's configuration from leaking into another role. The implementation must not replace the DeepSeek role with an OpenAI model when DeepSeek is unavailable.

If a configured API shape or effort is unsupported, validation fails. Switching DeepSeek from Responses to Chat Completions requires an explicit configuration edit followed by a new approval; it is never an implicit runtime fallback.

## 9. Structured Plan Contract

The planner returns a Pydantic-validated object rather than executable prose.

```yaml
goal: Add authentication
assumptions:
  - Existing user records remain unchanged.
tasks:
  - id: auth-api
    title: Implement API authentication
    description: Add token validation and protected routes.
    worker_role: deepseek_worker
    dependencies: []
    file_scope:
      - src/api/**
      - tests/api/**
    acceptance_checks:
      - uv run pytest tests/api
  - id: auth-ui
    title: Implement login UI
    description: Add the login form and session state.
    worker_role: luna_worker
    dependencies: []
    file_scope:
      - src/ui/**
      - tests/ui/**
    acceptance_checks:
      - npm test
risks:
  - Authentication changes require security review.
```

Rules:

- task IDs are unique and stable;
- dependencies must reference existing tasks and form a DAG;
- `worker_role` must resolve to an allowed implementation role;
- the planner cannot supply provider names, model IDs, API keys, or raw commands outside acceptance checks;
- every implementation task declares a non-empty file scope;
- absolute paths and parent traversal are forbidden;
- plans with scopes that cannot be analyzed safely remain valid but those tasks run sequentially;
- acceptance checks are displayed during approval and executed under the command policy.

The human approves both the work decomposition and worker-role assignments.

## 10. Scheduling and Parallelism

The scheduler derives a stable execution order from the approved DAG.

A task is runnable when all dependencies completed successfully. Two runnable tasks may execute concurrently only when the scheduler can prove their normalized file scopes do not overlap. Conservative ambiguity means sequential execution.

Concurrency is capped by `max_parallel_tasks`. Within the same ready set, tasks are started in task-ID order. This makes scheduling inspectable even though completion order may differ.

If one task fails, no new dependent task is started. Already-running independent tasks may finish so their logs remain useful, but integration does not begin until the execution group reaches a terminal state. Any failed required task makes the run `FAILED`.

## 11. Worktree and Integration Protocol

The target must be a clean Git repository with a stable base commit. The MVP rejects repositories with an in-progress merge, rebase, or cherry-pick.

The runner creates:

- one isolated implementation worktree and branch per task;
- one isolated integration worktree and branch per run.

All begin at the approved base commit and live under the runner state directory. The user's checked-out branch and working tree are never changed.

Workers may inspect and edit only their worktree. After a worker finishes, the runner:

1. captures status and diff;
2. rejects changes outside the approved file scope;
3. rejects forbidden repository metadata changes;
4. runs task acceptance checks;
5. creates a commit itself using a stable commit-message format;
6. records the commit SHA.

Workers are not given operations for commit, push, reset, branch, worktree, or remote mutation. The command tool also blocks these Git subcommands.

After every required task succeeds, the runner cherry-picks task commits into the integration branch in topological order and then task-ID order. A conflict stops the run without automatic resolution. The integration worktree and branches remain for inspection.

Successful completion reports the integration branch, final commit SHA, worktree path, and exact commands a human can use to inspect or adopt the result. The runner does not push or merge it.

## 12. Worker Tool Boundary

Both Luna and DeepSeek workers receive the same provider-neutral tool contract:

- list and read files under the assigned worktree;
- apply a patch under the assigned worktree;
- inspect Git status and diff through read-only runner functions;
- run an argument-vector command with a fixed working directory and timeout.

Commands are executed without a shell by default. The tool rejects absolute working directories, path traversal, destructive filesystem operations, Git history or remote mutations, and commands outside the task worktree. Network isolation is not guaranteed in this MVP.

This boundary is intended to constrain accidental repository damage, not to safely execute malicious code. Only trusted local repositories and tasks are in scope. Docker or a hosted `SandboxAgent` provider is the intended hardening path.

## 13. Human Approval Boundary

Approval belongs to the orchestration application, not to an LLM tool.

The planner cannot call `approve`, and workers are not constructed until after approval validation. The approval record contains:

- run ID;
- plan hash;
- effective configuration hash;
- repository path and base commit;
- approved worker-role assignments;
- approval timestamp;
- local approver identifier suitable for audit, without sensitive identity data.

Editing the plan, configuration, or base commit invalidates approval. The user must create or approve a new revision.

Agents SDK human-in-the-loop tool approvals may be added later for sensitive actions inside an already approved task. They are not a substitute for the top-level plan approval gate.

## 14. Review Protocol

After deterministic integration, the runner executes global checks configured for the target repository. It then invokes the reviewer in read-only mode with:

- the approved goal and plan;
- the base-to-integration diff;
- task results and changed-file lists;
- acceptance and global check results;
- declared risks and assumptions.

The reviewer returns a structured verdict:

```yaml
verdict: completed | changes_requested
summary: string
findings:
  - severity: critical | high | medium | low
    file: optional/path
    line: optional integer
    message: string
```

Any failed required check prevents `COMPLETED`, regardless of the model verdict. Critical or high reviewer findings produce `CHANGES_REQUESTED`. The reviewer cannot edit files.

The MVP does not launch automatic repair agents. A requested change becomes input to a new plan, preserving human control over cost and scope.

## 15. Run Artifacts and Observability

Each run stores:

```text
<state-dir>/runs/<run-id>/
├── request.json
├── plan.yaml
├── approval.json
├── config.snapshot.yaml
├── events.jsonl
├── workers/
│   └── <task-id>.json
├── checks.json
├── review.json
└── result.json
```

Events include timestamps, state transitions, role, provider, requested model, requested effort, task ID, trace ID when available, latency, and token usage when supplied by the provider.

The runner never persists API keys, authorization headers, hidden reasoning content, full environment dumps, or provider request bodies that may contain secrets. Prompts and final outputs are stored because they are necessary for audit; documentation must warn users not to place secrets in tasks or repository instructions.

DeepSeek and OpenAI usage fields may differ. Missing usage is recorded as unavailable, not synthesized.

The run metadata also records the runner version and resolved dependency versions so provider behavior can be correlated with the exact SDK and adapter code in use.

## 16. Credentials

Required environment variables:

```text
OPENAI_API_KEY=
DEEPSEEK_API_KEY=
DEEPSEEK_BASE_URL=https://api.deepseek.com
```

`.env.example` contains names and documentation only. Real `.env` files are ignored. Credentials are supplied to provider clients by the runner and are never exposed as agent instructions or workspace files.

## 17. Failure Handling

The runner fails closed for:

- missing or inaccessible model credentials;
- model or effort capability mismatch;
- invalid or cyclic plans;
- unknown worker roles;
- dirty or changed target repositories;
- approval hash mismatch;
- out-of-scope file edits;
- blocked commands;
- task or global check failures;
- worker timeouts;
- provider errors after bounded retries;
- integration conflicts;
- invalid reviewer output.

Provider retries cover only transient transport and rate-limit failures. They retain the same provider, model, API shape, and effort. The retry policy never switches models.

Failures retain artifacts and worktrees. Cleanup is an explicit later operation; the MVP avoids automatic deletion that could destroy diagnostic evidence.

## 18. Testing Strategy

The core test suite uses fake SDK model implementations while exercising the real CLI services, state machine, scheduler, workspace manager, and event writer.

Required unit and integration-style tests:

- explicit model resolution for every role;
- rejection of missing models, `auto`, wildcards, and fallbacks;
- provider-specific effort validation;
- plan schema and DAG validation;
- approval required before execute;
- plan, configuration, and base-commit hash invalidation;
- safe parallel scheduling for disjoint scopes;
- conservative serialization for overlapping or ambiguous scopes;
- worktree isolation;
- out-of-scope edit rejection;
- command-policy enforcement;
- runner-owned commits;
- deterministic integration order;
- conflict preservation and failure state;
- check failure overriding reviewer approval;
- structured reviewer verdict handling;
- event redaction and absence of credential values;
- target working tree remains unchanged.

Live tests are marked and excluded from the default suite. They verify one minimal structured-output call for OpenAI, one for DeepSeek, and the DeepSeek tool loop used by workers. They require explicit environment variables and report estimated or returned usage.

## 19. MVP Acceptance Criteria

The MVP is complete when:

1. a user can create a plan for a clean local Git repository;
2. no worker call occurs during `plan`;
3. `execute` fails before explicit approval;
4. an approved plan can run at least one Luna task and one DeepSeek task;
5. independent tasks execute concurrently in separate worktrees;
6. the runner rejects out-of-scope changes;
7. successful task commits integrate into a separate integration branch in stable order;
8. configured checks and the Sol reviewer produce a final verdict;
9. run artifacts show the exact requested provider, model, and effort for every role;
10. the default automated tests pass without real API keys;
11. live smoke tests are documented and opt-in;
12. the target repository's original branch and working tree remain unchanged.

## 20. Future Extensions

- Docker or hosted Sandbox Agent backends
- resumable interrupted runs
- scoped in-task human approvals
- controlled rework rounds with explicit budgets
- PR creation and CI integration
- Linear or GitHub Issue task sources
- Slack status and approval UI
- Symphony-compatible task adapters
- evaluation datasets comparing Luna and DeepSeek task quality, latency, and cost
- signed or remote approval records for teams

## 21. Source Notes

- OpenAI recommends explicit per-agent model selection and documents mixed-provider adapter surfaces: <https://developers.openai.com/api/docs/guides/agents/models>
- Agents SDK distinguishes SDK-managed agent loops from application-owned orchestration and provides state, tracing, guardrails, and approvals: <https://developers.openai.com/api/docs/guides/agents>
- Human review can pause sensitive tool actions, while this design intentionally places the plan approval one level above tool execution: <https://developers.openai.com/api/docs/guides/agents/guardrails-approvals>
- Sandbox Agents provide a future execution boundary for persistent files, commands, packages, and isolated workspaces: <https://developers.openai.com/api/docs/guides/agents/sandboxes>
- The OpenAI Agents SDK Python repository documents built-in provider integration and best-effort third-party adapters: <https://github.com/openai/openai-agents-python/blob/main/docs/models/index.md>
- hiroppy/orchestrators is an operations and visibility layer around multiple Symphony instances, rather than a per-run mixed-model executor: <https://hiroppy.me/blog/posts/introduce-orchestrators>
