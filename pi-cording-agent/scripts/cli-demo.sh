#!/usr/bin/env bash
# pi.dev CLI を OpenAI バックエンドで一発実行するデモ。
#
# 前提: OPENAI_API_KEY を export 済みであること。
# 使い方:
#   bash scripts/cli-demo.sh                       # デフォルトプロンプト
#   bash scripts/cli-demo.sh "あなた自身のプロンプト" # 任意プロンプト

set -euo pipefail

: "${OPENAI_API_KEY:?OPENAI_API_KEY is required (export OPENAI_API_KEY=sk-...)}"

PI_MODEL="${PI_MODEL:-openai/gpt-4o-mini}"
PROMPT="${1:-Say hello in Japanese, then list the files in the current directory.}"

# pi が未インストールならローカルにインストール（グローバル汚染を避ける）
if ! command -v pi >/dev/null 2>&1; then
  echo "[cli-demo] pi が見つからないので npx 経由で実行します…" >&2
  exec npx --yes -p @mariozechner/pi-coding-agent pi --model "$PI_MODEL" -p "$PROMPT"
fi

exec pi --model "$PI_MODEL" -p "$PROMPT"
