# workflows/scripts/export_all.sh
#!/usr/bin/env bash
set -euo pipefail
# Requires N8N_URL and N8N_API_KEY in env
WORKDIR="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$WORKDIR/export"
mkdir -p "$OUT"

# List workflows and export each
curl -s -H "X-N8N-API-KEY: $N8N_API_KEY" "$N8N_URL/rest/workflows" \
| jq -c '.data[]' \
| while read -r wf; do
  id=$(echo "$wf" | jq -r '.id')
  name=$(echo "$wf" | jq -r '.name' | tr ' ' '_' | tr '[:upper:]' '[:lower:]')
  curl -s -H "X-N8N-API-KEY: $N8N_API_KEY" "$N8N_URL/rest/workflows/$id" \
  | jq '.' > "$OUT/$(printf "%03d" "$id")_${name}.json"
done
echo "Exported to $OUT"
