# pi.dev ミニマルリプロダクション

[pi.dev](https://pi.dev/) (= `@mariozechner/pi-coding-agent`、monorepo は [`badlogic/pi-mono`](https://github.com/badlogic/pi-mono)) を **OpenAI バックエンド** で動かすための、**CLI** と **SDK** の最小サンプル。

## pi.dev とは

Mario Zechner 氏による「ターミナルで動く最小の AI コーディングエージェント」。設計思想は *opinionated and minimal*：

- エージェントループは 1 種類のみ（`prompt → model → tool 呼び出し → 結果を戻す → 収束まで loop`）
- 組み込みツールは **`read` / `write` / `edit` / `bash`** の 4 つ（+ `grep` / `find` / `ls`）
- マルチプロバイダ対応（Anthropic / OpenAI / Google / Azure / Bedrock / Mistral など）
- **CLI** (`pi`) と **SDK** (`createAgentSession` 等) の両インターフェースを提供
- 拡張は npm / git パッケージとして install（`pi install npm:@foo/pi-tools`）

## ディレクトリ構成

```
pi-cording-agent/
├── README.md                # このファイル
├── package.json             # @mariozechner/pi-coding-agent + tsx + typescript
├── tsconfig.json
├── .env.example             # OPENAI_API_KEY のプレースホルダ
├── scripts/
│   └── cli-demo.sh          # pi CLI を OpenAI で一発実行するデモ
└── src/
    └── minimal-sdk.ts       # createAgentSession + session.prompt の最小例
```

## 前提

- Node.js 20+ / npm
- OpenAI の API キー（`OPENAI_API_KEY`）

## セットアップ

```bash
cd pi-cording-agent
npm install
cp .env.example .env       # 任意。export OPENAI_API_KEY=... でも OK
export OPENAI_API_KEY=sk-...
```

## 1. CLI で試す（`pi -p` ワンショット）

```bash
npm run cli:demo
# または独自プロンプトで:
bash scripts/cli-demo.sh "今日の予定を立てる手順を 3 ステップで"
```

- `pi` がグローバルに無くても `npx --yes -p @mariozechner/pi-coding-agent pi ...` にフォールバックする。
- モデルは `PI_MODEL=openai/gpt-5-mini bash scripts/cli-demo.sh` 等で差し替え可能。
- `pi -p` は print mode（非対話・実行して終了）。インタラクティブに触りたいときは `pi --model openai/gpt-4o-mini` を直接起動。

## 2. SDK で試す（`createAgentSession` + `session.prompt`）

```bash
npm run sdk -- "list files in current directory and summarize"
# モデル切り替え:
PI_MODEL=gpt-4o npm run sdk -- "git status を実行して結果を要約して"
```

`src/minimal-sdk.ts` のポイント：

```ts
import {
  AuthStorage, createAgentSession, ModelRegistry, SessionManager,
} from "@mariozechner/pi-coding-agent";
import { getModel } from "@mariozechner/pi-ai";

const auth = AuthStorage.inMemory();
auth.setRuntimeApiKey("openai", process.env.OPENAI_API_KEY!);

const { session } = await createAgentSession({
  authStorage: auth,
  modelRegistry: ModelRegistry.create(auth),
  sessionManager: SessionManager.inMemory(),
  model: getModel("openai", "gpt-4o-mini"),
});

session.subscribe((e) => { /* assistant_message / tool_execution_* / turn_end を表示 */ });
await session.prompt("…");
```

- `AuthStorage.inMemory()` + `setRuntimeApiKey()` で `~/.pi/auth.json` を汚さずに OpenAI キーを注入。
- `SessionManager.inMemory()` でセッション履歴を `~/.pi/agent/sessions/` に書かない。
- `model` には文字列ではなく `getModel(provider, modelId)` で得た `Model<...>` を渡す（`@mariozechner/pi-ai` の責務）。
- 出力は `session.prompt()` 自体ではなく `session.subscribe()` で受信する **イベント駆動**。

## 検証

```bash
npm run typecheck   # tsc --noEmit
OPENAI_API_KEY=sk-... npm run sdk -- "echo 'hi' を bash で実行して結果を返して"
```

期待動作：

1. `[tool:bash] args={...}` が表示される（pi が組み込みの bash ツールを呼ぶ）
2. `[tool:bash] ok` が続く
3. `[assistant] ...` で要約が返る
4. `--- turn end ---` で 1 ターン終了

## トラブルシュート

| 症状 | 対処 |
| --- | --- |
| `OPENAI_API_KEY が未設定` | `export OPENAI_API_KEY=sk-...` |
| `getModel` が型エラー | `MODEL_ID` を `models.generated.js` にある実在 ID に合わせる（`gpt-4o-mini` / `gpt-5-mini` 等） |
| CLI 実行時に `pi: not found` | スクリプトが `npx` フォールバックする。手動で `npm i -g @mariozechner/pi-coding-agent` でも良い |

## 参考

- npm: <https://www.npmjs.com/package/@mariozechner/pi-coding-agent>
- monorepo: <https://github.com/badlogic/pi-mono>
- 作者ブログ: <https://mariozechner.at/posts/2025-11-30-pi-coding-agent/>
- 公式サイト: <https://shittycodingagent.ai/>
