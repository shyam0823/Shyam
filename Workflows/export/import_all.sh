# workflows/scripts/import_all.sh
#!/usr/bin/env bash
set -euo pipefail
WORKDIR="$(cd "$(dirname "$0")/.." && pwd)"
IN="$WORKDIR/export"

for file in "$IN"/*.json; do
  echo "Importing $file"
  # Upsert by name to avoid duplicates
  name=$(jq -r '.name' "$file")
  data=$(cat "$file")
  curl -s -X POST -H "Content-Type: application/json" \
       -H "X-N8N-API-KEY: $N8N_API_KEY" \
       -d "$data" "$N8N_URL/rest/workflows" >/dev/null
done
echo "Imported from $IN"

