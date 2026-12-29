#!/usr/bin/env bash
# Coloca as chaves de produção do Clerk no .env.vps (só neste computador). Pede as duas sem mostrar na tela.
# Depois: ./scripts/vps/publicar.sh --env
set -euo pipefail
cd "$(dirname "$0")/../.."
erro() { echo "✗ $*" >&2; exit 1; }

[ -f .env.vps ] || erro "Não achei o .env.vps. Ele é criado pelo ./scripts/vps/publicar.sh --env"
read -rsp "Cole a Publishable key (pk_live_...) e tecle Enter: " PK; echo
read -rsp "Cole a Secret key (sk_live_...) e tecle Enter: " SK; echo
# O terminal às vezes põe marcas invisíveis em volta do que é colado, além de espaços.
limpar() { printf '%s' "$1" | sed -E $'s/\x1b\\[20[01]~//g' | tr -d '[:space:]"'; }
PK=$(limpar "$PK"); SK=$(limpar "$SK")

[[ "$PK" =~ ^pk_live_[A-Za-z0-9+/=_-]+$ ]] || erro "A primeira chave precisa começar com pk_live_. Nada foi alterado."
[[ "$SK" =~ ^sk_live_[A-Za-z0-9_-]+$ ]] || erro "A segunda chave precisa começar com sk_live_. Nada foi alterado."
DONO=$(printf '%s' "${PK#pk_live_}" | base64 -d 2>/dev/null || true)
[ "$DONO" = 'clerk.cadaovelha.com.br$' ] || erro "Esta chave não é do cadaovelha.com.br (ou veio incompleta). Nada foi alterado."

umask 077
NOVO=$(mktemp .env.vps.XXXXXX)
trap 'rm -f "$NOVO"' EXIT
grep -vE '^(NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY|CLERK_SECRET_KEY)=' .env.vps > "$NOVO"
printf 'NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY="%s"\nCLERK_SECRET_KEY="%s"\n' "$PK" "$SK" >> "$NOVO"
mv "$NOVO" .env.vps
echo "✓ Chaves guardadas no .env.vps"
