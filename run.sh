#!/bin/sh
set -eu
cd "$(dirname "$0")"
if ! command -v node >/dev/null 2>&1; then
  PIPKEEP_NODE_DIR="$HOME/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin"
  if [ -x "$PIPKEEP_NODE_DIR/node" ]; then export PATH="$PIPKEEP_NODE_DIR:$PATH"; else echo 'Install Node.js 22.13+ and pnpm, then run this command again.' >&2; exit 1; fi
fi
if command -v pnpm >/dev/null 2>&1; then exec pnpm "${@:-dev}"; fi
PIPKEEP_PNPM="$HOME/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/pnpm/bin/pnpm.cjs"
if [ -f "$PIPKEEP_PNPM" ]; then exec node "$PIPKEEP_PNPM" "${@:-dev}"; fi
echo 'Install pnpm, then run ./run.sh install and ./run.sh dev.' >&2
exit 1
