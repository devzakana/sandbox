# Agent Workflow Runner MVP 設計書

日付: 2026-08-14

ステータス: 実装計画の作成を承認済み

英語版: [Agent Workflow Runner MVP Design](./2026-08-14-agent-workflow-runner-design.md)

## 1. 目的

OpenAI Agents SDKを使用し、コードで制御する小規模なオーケストレーションRunnerを構築する。Runnerは、計画、人間による承認、実装、統合、レビューを明確に分離し、すべてのエージェントroleを明示的なprovider、model、reasoning effortへ固定しなければならない。

初期ワークフローは次のとおり。

1. GPT-5.6 Solをhigh effortで実行し、構造化された実装計画を作成する。
2. 人間が、計画とワークフロー設定の正確な内容を確認して承認する。
3. GPT-5.6 Lunaをmax effortで実行するworkerとDeepSeekモデルのworkerが、承認済みタスクを隔離されたGit worktreeで実装する。安全に並列化できる場合だけ並列実行する。
4. Runnerが成功したタスクのcommitを決定論的な順序で統合し、設定された検査を実行する。
5. GPT-5.6 Solをhigh effortで実行し、統合済みdiffと検査結果をレビューする。

このプロジェクトは、Symphonyやhiroppy/orchestratorsの複製ではない。Symphonyは、Issueを起点にCodexタスクを隔離されたworkspaceで継続実行するシステムである。hiroppy/orchestratorsは、複数のSymphonyインスタンスをSlackとLinearから運用するための集約レイヤーである。一方、このMVPが担当するのは単一runの内側にある実行プロトコル、すなわち正確なモデル固定、承認、スケジューリング、統合、レビューである。将来、Issue TrackerやSlackのレイヤーからこのRunnerを呼び出せる。

## 2. 決定論的制御の定義

Runnerが保証するのはワークフローの決定性であり、LLM出力の同一性ではない。

次の項目を保証する。

- すべてのroleが、明示的なprovider、API形式、model identifier、effortへ解決される。
- SDKのdefaultやprovider fallbackによって、設定されたモデルが暗黙に置き換わることはない。
- 明示的な承認記録が存在するまで実装を開始できない。
- 承認は、計画と有効な設定の両方のhashに紐づく。
- 依存関係を満たしたタスクだけを実行できる。
- 宣言されたfile scopeが重複しないことを証明できるタスクだけを並列実行する。
- 成功したタスクの変更を、トポロジカル順、続いてtask ID順で統合する。
- 各呼び出しで実際に指定したモデルと、取得可能なusage metadataを記録する。
- providerが未対応の機能を指定した場合、設定を暗黙に破棄せず明示的に失敗する。

繰り返し実行した際に、byte単位で同一のコードが生成されることは保証しない。provider側のモデル動作、確率的sampling、インフラ、上流モデルのsnapshotは変化し得る。providerが安定したsnapshot identifierを公開している場合は、正確なsnapshotを使用する。

## 3. 目標

- OpenAIとDeepSeekのエージェントが、コードで管理される1つのワークフローに参加できることを実証する。
- エージェントが計画から実装への承認境界を迂回できないようにする。
- modelとeffortの選択を宣言的に保ちながら、Pythonコードで強制する。
- 独立した実装タスクを、書き込み可能なworktreeを共有せずに並列実行する。
- 検査可能なrun artifactと、完全な状態遷移ログを保存する。
- ユーザーのsource branchとworking treeを変更しない。
- fake modelを使用しながら実際のorchestratorを通すunit testを用意する。
- 両provider向けに、任意実行のlive smoke testを用意する。

## 4. 対象外

- SlackまたはLinearとの連携
- background daemonまたはtask queue
- 自動push、Pull Request作成、merge、deployment
- 自動的なconflict解決
- 自律的なrework loop
- 複数hostにまたがる分散実行
- Web UI
- 信頼できないrepositoryやpromptを安全に実行するための堅牢なsecurity sandbox
- provider fallbackまたは自動的なモデル置換
- 汎用的なworkflow graph作成機能

## 5. 技術構成とプロジェクトレイアウト

Python 3.12と`uv`を使用する。packageには`openai-agents`、Pydantic model、YAML設定、小規模なCLI frameworkを使用する。

予定するレイアウト:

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

runtime stateは、対象repositoryの外にあるユーザー用state directoryへ保存する。defaultは、たとえば`~/.local/state/agent-workflow-runner`とする。testやlocal experiment向けに、CLI optionとenvironment variableで上書きできるようにする。

## 6. CLI契約

MVPでは、計画と実装がモデル制御下の1つの連続処理にならないよう、意図的にcommandを分離する。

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

`plan`はrepositoryと設定を検証し、base commitを記録し、plannerだけを呼び出してdraft planを書き込み、終了する。workerを起動することはない。

`approve`は、計画のsummaryと有効なrole bindingを表示し、対話形式で確認を要求する。その後、plan hash、configuration hash、承認時刻、base commitを保存する。MVPには`--yes` flagを用意しない。testではproduction CLIを迂回するのではなく、明示的なtest approverを指定してapproval serviceを直接呼び出す。

`execute`は、有効な承認がなければ実行を拒否する。worktreeを作成する前に、hash、base commit、repositoryのclean状態、role binding、依存関係、file scopeを再検証する。

`doctor`は、defaultではofflineの設定検査を行う。`doctor --live`は最小限のprovider callを行い、credential、model access、API形式、structured output、tool calling、有効なreasoning設定を確認する。live checkはAPI usageを発生させるため、明示的に指定した場合だけ実行する。

## 7. 状態機械

許可する遷移を、application code内の明示的なtableとして定義する。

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

上記以外のすべての遷移はfail closedとする。状態変更はatomicに行い、CLIが成功を報告する前に`events.jsonl`へ追記する。

中断された`EXECUTING` runは、MVPでは自動再開しない。worktreeとartifactは調査できるように残す。将来のversionで、guard付きresume protocolを導入できる。

## 8. ワークフロー設定

設定例:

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

各roleをimmutableな`ResolvedModelSpec`へ検証・変換する。roleには、空のmodel名、`auto`、model familyのwildcard、fallback listを指定できない。

OpenAI providerはnativeのResponses model pathを使用する。DeepSeek roleには、DeepSeekのbase URLとcredentialを設定した専用`AsyncOpenAI` clientを使用する、per-agentの具体的な`OpenAIResponsesModel`を渡す。これによりSDKのglobal default clientを書き換えず、一方のprovider設定が別roleへ漏れることを防ぐ。DeepSeekが利用できない場合に、DeepSeek roleをOpenAI modelへ置き換えてはならない。

設定したAPI形式またはeffortが未対応の場合、validationを失敗させる。DeepSeekをResponsesからChat Completionsへ変更する場合は、明示的に設定を編集して再承認する必要がある。runtimeで暗黙にfallbackしてはならない。

## 9. 構造化された計画の契約

plannerは実行可能な自由文ではなく、Pydanticで検証されたobjectを返す。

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

規則:

- task IDは一意かつ安定している。
- dependenciesは存在するtaskを参照し、DAGを構成する。
- `worker_role`は許可された実装roleへ解決できる。
- plannerはprovider名、model ID、API key、acceptance check以外のraw commandを指定できない。
- すべての実装taskが空でないfile scopeを宣言する。
- absolute pathとparent traversalを禁止する。
- scopeを安全に解析できない計画も有効とするが、該当taskは逐次実行する。
- acceptance checkは承認時に表示し、command policy下で実行する。

人間は作業分割とworker-role割り当ての両方を承認する。

## 10. スケジューリングと並列処理

schedulerは、承認済みDAGから安定した実行順序を導出する。

すべてのdependencyが正常終了したtaskだけを実行可能とする。実行可能な2つのtaskは、正規化済みfile scopeが重複しないとschedulerが証明できる場合だけ同時実行できる。曖昧な場合は保守的に逐次実行する。

同時実行数は`max_parallel_tasks`で制限する。同一ready set内ではtask ID順に開始する。完了順序が異なる場合でも、scheduleを検査可能にするためである。

1つのtaskが失敗した場合、新しいdependent taskを開始しない。すでに実行中の独立taskは、ログを有用な状態で残すため完了を許可してよい。ただしexecution group全体がterminal stateになるまで統合を開始しない。必須taskが1つでも失敗すればrunを`FAILED`にする。

## 11. Worktreeと統合プロトコル

対象は、安定したbase commitを持つcleanなGit repositoryでなければならない。merge、rebase、cherry-pickの途中にあるrepositoryはMVPで拒否する。

Runnerは次を作成する。

- taskごとに1つの隔離された実装worktreeとbranch
- runごとに1つの隔離された統合worktreeとbranch

すべて承認済みbase commitから開始し、Runnerのstate directory配下に配置する。ユーザーがcheckoutしているbranchとworking treeは変更しない。

workerは、自身のworktreeだけを検査・編集できる。worker終了後、Runnerは次を行う。

1. statusとdiffを取得する。
2. 承認済みfile scope外の変更を拒否する。
3. 禁止されたrepository metadataの変更を拒否する。
4. taskのacceptance checkを実行する。
5. 安定したcommit message形式を使い、Runner自身がcommitを作成する。
6. commit SHAを記録する。

workerには、commit、push、reset、branch、worktree、remote変更の操作を提供しない。command toolでも該当するGit subcommandを拒否する。

すべての必須taskが成功した後、Runnerはtask commitを、トポロジカル順、続いてtask ID順でintegration branchへcherry-pickする。conflictが発生した場合、自動解決せずrunを停止する。調査できるようにintegration worktreeとbranchを残す。

正常終了時は、integration branch、最終commit SHA、worktree path、結果を確認または取り込むための正確なcommandを報告する。Runner自身はpushもmergeも行わない。

## 12. Worker toolの境界

LunaとDeepSeekのworkerには、同一のprovider-neutralなtool契約を提供する。

- 割り当てられたworktree配下のfileを一覧・読み取りする。
- 割り当てられたworktree配下へpatchを適用する。
- read-onlyのRunner functionを通じてGit statusとdiffを確認する。
- 固定されたworking directoryとtimeoutで、argument vector形式のcommandを実行する。

commandはdefaultでshellを介さずに実行する。toolは、absolute working directory、path traversal、破壊的なfilesystem操作、Git履歴またはremoteの変更、task worktree外でのcommand実行を拒否する。MVPではnetwork isolationを保証しない。

この境界の目的は、偶発的なrepository破壊を制限することであり、悪意あるコードを安全に実行することではない。対象は信頼できるlocal repositoryとtaskだけとする。Dockerまたはhosted `SandboxAgent` providerを、将来のhardening手段とする。

## 13. 人間による承認境界

承認はLLM toolではなく、orchestration applicationが所有する。

plannerは`approve`を呼び出せず、workerは承認検証が終わるまで構築されない。approval recordには次を含める。

- run ID
- plan hash
- 有効なconfiguration hash
- repository pathとbase commit
- 承認されたworker-role割り当て
- 承認時刻
- auditに適し、機微なidentity dataを含まないlocal approver identifier

plan、configuration、base commitのいずれかを編集すると承認は無効になる。ユーザーは新しいrevisionを作成または承認しなければならない。

将来、承認済みtask内の機微な操作に対してAgents SDKのhuman-in-the-loop tool approvalを追加できる。ただし、これは最上位の計画承認gateを代替するものではない。

## 14. レビュープロトコル

決定論的な統合後、Runnerは対象repository用に設定されたglobal checkを実行する。その後、次の情報を渡してreviewerをread-only modeで呼び出す。

- 承認済みのgoalとplan
- baseからintegrationまでのdiff
- task結果と変更file一覧
- acceptance checkとglobal checkの結果
- 宣言されたriskとassumption

reviewerは構造化されたverdictを返す。

```yaml
verdict: completed | changes_requested
summary: string
findings:
  - severity: critical | high | medium | low
    file: optional/path
    line: optional integer
    message: string
```

必須checkが失敗した場合、modelのverdictにかかわらず`COMPLETED`へ遷移できない。reviewerにcriticalまたはhighのfindingがある場合、`CHANGES_REQUESTED`へ遷移する。reviewerはfileを編集できない。

MVPでは自動repair agentを起動しない。変更要求は新しいplanへのinputとし、costとscopeに対する人間の制御を維持する。

## 15. Run artifactと可観測性

各runで次を保存する。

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

eventには、timestamp、state transition、role、provider、要求したmodel、要求したeffort、task ID、取得可能な場合のtrace ID、latency、providerが返したtoken usageを含める。

Runnerは、API key、authorization header、hidden reasoning content、完全なenvironment dump、secretを含み得るprovider request bodyを保存しない。promptとfinal outputはauditに必要なため保存するが、taskやrepository instructionへsecretを書かないようdocumentationで警告する。

DeepSeekとOpenAIではusage fieldが異なる可能性がある。usageを取得できない場合は推測せず、unavailableとして記録する。

providerの動作を、使用した正確なSDKおよびadapter codeと関連付けられるよう、run metadataにRunner versionと解決済みdependency versionも記録する。

## 16. Credential

必要なenvironment variable:

```text
OPENAI_API_KEY=
DEEPSEEK_API_KEY=
DEEPSEEK_BASE_URL=https://api.deepseek.com
```

`.env.example`には変数名と説明だけを記載する。実値を含む`.env` fileはignoreする。credentialはRunnerからprovider clientへ渡し、agent instructionやworkspace fileとして公開しない。

## 17. 失敗時の処理

次の場合、Runnerはfail closedとする。

- model credentialが存在しない、または利用できない。
- modelまたはeffortのcapabilityが一致しない。
- planが無効、または循環している。
- 未知のworker roleが指定されている。
- 対象repositoryがdirty、または承認後に変更されている。
- approval hashが一致しない。
- file scope外が編集されている。
- 禁止されたcommandが要求されている。
- task checkまたはglobal checkが失敗する。
- workerがtimeoutする。
- bounded retry後もprovider errorが続く。
- integration conflictが発生する。
- reviewer outputが無効である。

provider retryは、一時的なtransport failureとrate limitだけを対象とする。retry時も同一のprovider、model、API形式、effortを維持する。retry policyがmodelを切り替えることはない。

失敗時もartifactとworktreeを保持する。diagnostic evidenceを破壊する可能性があるため、MVPでは自動削除せず、cleanupを明示的な後続操作とする。

## 18. Test戦略

core test suiteではfake SDK model implementationを使用するが、実際のCLI service、state machine、scheduler、workspace manager、event writerを通す。

必須のunit testおよびintegration形式test:

- すべてのroleに対する明示的なmodel解決
- model未指定、`auto`、wildcard、fallbackの拒否
- provider固有のeffort validation
- plan schemaとDAG validation
- execute前のapproval必須化
- plan、configuration、base commit hashの変更による承認無効化
- 重複しないscopeの安全な並列schedule
- 重複または曖昧なscopeの保守的な逐次化
- worktree隔離
- scope外編集の拒否
- command policyの強制
- Runner所有のcommit作成
- 決定論的な統合順序
- conflictの保持とfailure state
- check failureがreviewer approvalより優先されること
- structured reviewer verdictの処理
- eventのredactionとcredential値が含まれないこと
- 対象working treeが変更されないこと

live testにはmarkerを付け、default suiteから除外する。OpenAIの最小structured-output call、DeepSeekの最小structured-output call、workerが使用するDeepSeek tool loopを検証する。明示的なenvironment variableを必須とし、推定または返却されたusageを報告する。

## 19. MVP受け入れ条件

次を満たしたとき、MVPを完成とする。

1. ユーザーがcleanなlocal Git repositoryに対するplanを作成できる。
2. `plan`実行中にworker callが発生しない。
3. 明示的なapproval前の`execute`が失敗する。
4. 承認済みplanで、Luna taskとDeepSeek taskを少なくとも1つずつ実行できる。
5. 独立taskが別々のworktreeで並列実行される。
6. Runnerがfile scope外の変更を拒否する。
7. 成功したtask commitが、stableな順序で別のintegration branchへ統合される。
8. 設定されたcheckとSol reviewerがfinal verdictを生成する。
9. run artifactに、各roleで要求した正確なprovider、model、effortが記録される。
10. defaultの自動testが実API keyなしで成功する。
11. live smoke testがdocument化され、任意実行になっている。
12. 対象repositoryの元branchとworking treeが変更されない。

## 20. 将来の拡張

- Dockerまたはhosted Sandbox Agent backend
- 中断されたrunのresume
- scopeを限定したtask内human approval
- 明示的なbudgetを持つ制御されたrework round
- Pull Request作成とCI連携
- LinearまたはGitHub Issueをtask sourceにするadapter
- Slackによるstatus確認とapproval UI
- Symphony互換task adapter
- LunaとDeepSeekのtask quality、latency、costを比較するevaluation dataset
- team向けの署名付きまたはremote approval record

## 21. 参考資料

- OpenAIはAgentごとの明示的なmodel選択を推奨し、mixed-provider向けadapter surfaceを説明している: <https://developers.openai.com/api/docs/guides/agents/models>
- Agents SDKはSDK管理のagent loopとapplication管理のorchestrationを区別し、state、tracing、guardrail、approvalを提供する: <https://developers.openai.com/api/docs/guides/agents>
- human reviewは機微なtool actionをpauseできるが、この設計では計画承認を意図的にtool実行より上位へ配置する: <https://developers.openai.com/api/docs/guides/agents/guardrails-approvals>
- Sandbox Agentsは、永続file、command、package、隔離workspaceを扱う将来のexecution boundaryになる: <https://developers.openai.com/api/docs/guides/agents/sandboxes>
- OpenAI Agents SDK Python repositoryは、組み込みprovider integrationとbest-effortのthird-party adapterを説明している: <https://github.com/openai/openai-agents-python/blob/main/docs/models/index.md>
- hiroppy/orchestratorsは、単一runのmixed-model executorではなく、複数のSymphony instanceに対する運用・可視化レイヤーである: <https://hiroppy.me/blog/posts/introduce-orchestrators>
