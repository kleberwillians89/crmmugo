#!/usr/bin/env bash
# Lê da entrada padrão a lista de arquivos alterados e imprime as Edge Functions a publicar:
# as pastas alteradas diretamente + as que importam (direta ou indiretamente) um arquivo alterado de _shared.
set -euo pipefail
root="${1:-supabase/functions}"
changed=$(cat)
direct=$(echo "$changed" | grep -oE "^${root}/[^/]+" | sed "s#^${root}/##" | grep -vx '_shared' || true)
pending=$(echo "$changed" | grep -E "^${root}/_shared/" | xargs -r -n1 basename | sed 's/\.[^.]*$//' || true)
seen=""
while [ -n "$(echo "$pending" | tr -d '[:space:]')" ]; do
  seen=$(printf '%s\n%s\n' "$seen" "$pending" | grep -v '^$' | sort -u)
  next=""
  for mod in $pending; do
    next="$next $(grep -rlE "[/'\"]${mod}(\.js|\.ts)?['\"]" "$root/_shared" 2>/dev/null | xargs -r -n1 basename | sed 's/\.[^.]*$//' || true)"
  done
  pending=$(echo $next | tr ' ' '\n' | grep -v '^$' | sort -u | grep -vxF -f <(echo "$seen") || true)
done
users=""
for mod in $seen; do
  users="$users $(grep -rlE "_shared/(.*/)?${mod}(\.js|\.ts)?['\"]" "$root" --include=*.ts --include=*.js 2>/dev/null | grep -v '/_shared/' | sed -E "s#^${root}/([^/]+)/.*#\1#" || true)"
done
echo $direct $users | tr ' ' '\n' | grep -v '^$' | sort -u | tr '\n' ' '
