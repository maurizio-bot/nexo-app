#!/usr/bin/env bash
# Resumen CORTO (≤ 30 líneas) de un CI rojo, para no meter logs enteros en el contexto (medición 14-12: cat/sed/logs = 35–38 % del
# crecimiento de A y B). Uso: tools/ci_fallos.sh <run_id>   (o sin argumento: el último rojo de rev/*).
set -u
R=maurizio-bot/nexo-app
id=${1:-$(gh api "repos/$R/actions/runs?per_page=20" --jq '[.workflow_runs[]|select(.conclusion=="failure")][0].id')}
[ -z "$id" ] && { echo "sin CI rojo"; exit 0; }
gh api "repos/$R/actions/runs/$id" --jq '"run \(.id) \(.head_branch) \(.conclusion)"'
gh api "repos/$R/actions/runs/$id/jobs?per_page=50" --jq '.jobs[]|select(.conclusion=="failure")|"\(.id) \(.name)"' | head -5 | while read -r jid jname; do
  echo "== $jname"
  gh api "repos/$R/actions/jobs/$jid/logs" 2>/dev/null | sed 's/^[0-9T:.Z-]* //' | grep -E '✗|FALL|FAIL|Error|ERROR|assert|TAMAÑO|rojo' | grep -v -E '^\s*at |^✓' | cut -c1-200 | head -8
done | head -28
