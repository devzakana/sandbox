#!/usr/bin/env bash
# Hermes Agent ミニマムセットアップスクリプト
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
HERMES_DIR="$HOME/.hermes"
VENV_DIR="$SCRIPT_DIR/.venv"

echo "=== Hermes Agent セットアップ ==="

# uv の確認
if ! command -v uv &>/dev/null; then
  echo "[1/5] uv をインストール中..."
  curl -fsSL https://astral.sh/uv/install.sh | bash
  export PATH="$HOME/.local/bin:$PATH"
else
  echo "[1/5] uv: $(uv --version) - OK"
fi

# Python 3.11 venv 作成
if [ ! -d "$VENV_DIR" ]; then
  echo "[2/5] Python 3.11 venv を作成中..."
  uv venv "$VENV_DIR" --python 3.11
else
  echo "[2/5] venv: $VENV_DIR - 既に存在"
fi

# hermes-agent リポジトリの確認・clone
REPO_DIR="$SCRIPT_DIR/hermes-agent"
if [ ! -d "$REPO_DIR" ]; then
  echo "[3/5] hermes-agent を clone 中..."
  git clone https://github.com/NousResearch/hermes-agent.git "$REPO_DIR"
else
  echo "[3/5] hermes-agent: $REPO_DIR - 既に存在"
fi

# 依存パッケージのインストール
echo "[4/5] 依存パッケージをインストール中 (anthropic + cli)..."
uv pip install -e "$REPO_DIR[anthropic,cli]"

# ~/.hermes/ の初期化
echo "[5/5] ~/.hermes/ を初期化中..."
mkdir -p "$HERMES_DIR/skills" "$HERMES_DIR/logs" "$HERMES_DIR/sessions" "$HERMES_DIR/cron"

if [ ! -f "$HERMES_DIR/.env" ]; then
  cp "$SCRIPT_DIR/.env" "$HERMES_DIR/.env"
  echo "  -> .env を $HERMES_DIR/.env にコピーしました"
fi

if [ ! -f "$HERMES_DIR/config.yaml" ]; then
  cp "$SCRIPT_DIR/config.yaml" "$HERMES_DIR/config.yaml"
  echo "  -> config.yaml を $HERMES_DIR/config.yaml にコピーしました"
fi

echo ""
echo "=== セットアップ完了 ==="
echo ""
echo "次のステップ:"
echo "  1. $HERMES_DIR/.env を編集して ANTHROPIC_API_KEY を設定"
echo "  2. venv を有効化: source $VENV_DIR/bin/activate"
echo "  3. 起動: hermes"
echo ""
echo "モデル確認: hermes model"
echo "ヘルプ:    hermes --help"
