/**
 * pi.dev (@mariozechner/pi-coding-agent) を SDK として最小構成で叩く例。
 *
 * 流れ:
 *  1. AuthStorage / ModelRegistry を作成（OPENAI_API_KEY を runtime override で注入）
 *  2. getModel("openai", "<model-id>") で Model を取得
 *  3. createAgentSession({ ... }) で AgentSession を作成
 *  4. session.subscribe(...) で AgentEvent を購読
 *  5. session.prompt(...) で実行
 *
 * 実行: npm run sdk -- "your prompt here"
 */

import {
	AuthStorage,
	createAgentSession,
	ModelRegistry,
	SessionManager,
	type AgentSessionEvent,
} from "@mariozechner/pi-coding-agent";
import { getModel } from "@mariozechner/pi-ai";

const PROVIDER = "openai" as const;
const MODEL_ID = (process.env.PI_MODEL ?? "gpt-4o-mini") as "gpt-4o-mini";

if (!process.env.OPENAI_API_KEY) {
	console.error("OPENAI_API_KEY が未設定です。export してから再実行してください。");
	process.exit(1);
}

const authStorage = AuthStorage.inMemory();
authStorage.setRuntimeApiKey(PROVIDER, process.env.OPENAI_API_KEY);

const modelRegistry = ModelRegistry.create(authStorage);
const model = getModel(PROVIDER, MODEL_ID);

const { session } = await createAgentSession({
	authStorage,
	modelRegistry,
	sessionManager: SessionManager.inMemory(),
	model,
});

const unsubscribe = session.subscribe((event: AgentSessionEvent) => {
	switch (event.type) {
		case "message_end": {
			const msg = event.message;
			if (msg.role !== "assistant") break;
			const text = msg.content
				.filter((c): c is { type: "text"; text: string } => c.type === "text")
				.map((c) => c.text)
				.join("");
			if (text.trim()) process.stdout.write(`\n[assistant] ${text}\n`);
			break;
		}
		case "tool_execution_start":
			process.stdout.write(`\n[tool:${event.toolName}] args=${JSON.stringify(event.args)}\n`);
			break;
		case "tool_execution_end":
			process.stdout.write(
				`[tool:${event.toolName}] ${event.isError ? "ERROR" : "ok"}\n`,
			);
			break;
		case "turn_end":
			process.stdout.write(`\n--- turn end ---\n`);
			break;
		default:
			// agent_start / agent_end / message_start / message_update など他のイベントは無視
			break;
	}
});

const prompt =
	process.argv.slice(2).join(" ") ||
	"Print the current working directory and list the top-level files. Keep it short.";

console.log(`> ${prompt}\n`);

try {
	await session.prompt(prompt);
} finally {
	unsubscribe();
}
