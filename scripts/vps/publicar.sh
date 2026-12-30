#!/usr/bin/env bash
# Publica o Cada Ovelha na VPS. Faça commit e push antes: a VPS baixa a versão do GitHub.
#
#   ./scripts/vps/publicar.sh            publica o que está no GitHub
#   ./scripts/vps/publicar.sh --env      envia antes as variáveis do .env.vps (na 1ª vez, ou quando mudar uma chave)
#   ./scripts/vps/publicar.sh --voltar   volta para a versão anterior
#
# A versão nova é montada ao lado da que está no ar. Só troca se montar sem erro e, se não responder, volta sozinho.
set -euo pipefail

HOST="${VPS_HOST:-cadaovelha@cadaovelha.com.br}"
RAMO=master
REPO=https://github.com/cleilsonnog/rebanho.git
MODO="${1:-}"

cd "$(dirname "$0")/../.."
erro() { echo "✗ $*" >&2; exit 1; }
case "$MODO" in ""|--env|--voltar) ;; *) erro "Opção desconhecida: $MODO (use --env ou --voltar)" ;; esac

VERSAO=""
if [ "$MODO" != --voltar ]; then
  [ -z "$(git status --porcelain)" ] || erro "Há mudanças sem commit. Faça commit e push antes de publicar."
  git fetch -q origin "$RAMO"
  VERSAO=$(git rev-parse HEAD)
  [ "$VERSAO" = "$(git rev-parse "origin/$RAMO")" ] || erro "Seu commit não é o que está no GitHub. Faça o push (ou pull) primeiro."
  # Só consulta. Código novo com banco antigo quebraria o site.
  # O banco da Neon dorme sem uso, e a primeira consulta pode falhar enquanto ele acorda: tenta até três vezes.
  for i in 1 2 3; do
    npx prisma migrate status >/dev/null 2>&1 && break
    [ "$i" -lt 3 ] || erro "O banco tem migração pendente ou não respondeu. Veja: npx prisma migrate status"
    sleep 3
  done
fi

if [ "$MODO" = --env ]; then
  # .env.vps fica só neste computador (o Git ignora). Nasce do .env, sem as variáveis de teste.
  if [ ! -f .env.vps ]; then
    (umask 077; grep -E '^(DATABASE_URL|DIRECT_URL|NEXT_PUBLIC_CLERK_[A-Z_]+|CLERK_SECRET_KEY|NEON_API_KEY|NEON_PROJECT_ID|CRON_SECRET|PLATFORM_ADMIN_EMAILS|CONTATO_WHATSAPP|PIX_APOIO|TELEGRAM_BOT_TOKEN|TELEGRAM_CHAT_ID)=' .env > .env.vps)
    echo "→ Criei o .env.vps a partir do .env"
  fi
  for v in DATABASE_URL NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY CLERK_SECRET_KEY CRON_SECRET; do
    grep -qE "^$v=.+" .env.vps || erro "Falta $v no .env.vps"
  done
  ssh "$HOST" 'umask 077; cat > .env.novo && mv .env.novo .env' < .env.vps
  echo "→ Variáveis enviadas"
fi

ssh "$HOST" "MODO=$MODO VERSAO=$VERSAO RAMO=$RAMO REPO=$REPO bash -s" <<'REMOTO'
set -euo pipefail
BASE="${BASE:-$HOME}"
PORTA="${PORTA:-3100}"
GUARDAR=3

erro() { echo "✗ $*" >&2; exit 1; }

# Troca o atalho "atual" de uma vez só, sem momento em que ele não exista.
apontar() { ln -sfn "$1" "$BASE/atual.novo" && mv -T "$BASE/atual.novo" "$BASE/atual"; }

# Reinicia e espera a tela de login e uma consulta ao banco responderem (até 30 s).
no_ar() {
  sudo -n /usr/bin/systemctl restart cadaovelha 9>&- || return 1
  local fim=$((SECONDS + 30))
  while [ "$SECONDS" -lt "$fim" ]; do
    sleep 1
    if curl -fs --max-time 5 -o /dev/null "http://127.0.0.1:$PORTA/entrar" &&
       curl -fs --max-time 5 -o /dev/null "http://127.0.0.1:$PORTA/app/manifest.webmanifest?igreja=igreja-demo"; then
      return 0
    fi
  done
  return 1
}

voltar() {
  local atual anterior
  atual=$(readlink "$BASE/atual") || erro "Nenhuma versão publicada."
  anterior=$(find "$BASE/releases" -mindepth 1 -maxdepth 1 -type d | sort | awk -v a="$atual" '$0 < a' | tail -1)
  [ -n "$anterior" ] || erro "Não há versão anterior guardada."
  apontar "$anterior"
  no_ar || erro "A versão anterior também não respondeu. Veja: journalctl -u cadaovelha (como root)"
  echo "✓ Voltou para $(basename "$anterior")"
}

publicar() {
  local git=(git --git-dir="$BASE/repo.git") nova anterior
  [ -f "$BASE/.env" ] || erro "Faltam as variáveis na VPS. Rode com --env."
  if [ ! -d "$BASE/repo.git" ]; then git clone -q --bare "$REPO" "$BASE/repo.git"; fi
  "${git[@]}" fetch -q "$REPO" "$RAMO"
  "${git[@]}" cat-file -e "$VERSAO^{commit}" || erro "O GitHub ainda não tem o commit $VERSAO."

  anterior=$(readlink "$BASE/atual" || true)
  nova="$BASE/releases/$(date -u +%Y%m%d-%H%M%S)-${VERSAO:0:7}"
  mkdir -p "$nova"
  # Se algo falhar antes da troca, apaga só a versão que estava sendo montada.
  trap 'rm -rf "$nova"; echo "✗ Não publiquei. O site continua na versão de antes." >&2' EXIT
  "${git[@]}" archive "$VERSAO" | tar -x -C "$nova"
  ln -s "$BASE/.env" "$nova/.env"
  cd "$nova"

  if [ -n "$anterior" ] && cmp -s package-lock.json "$anterior/package-lock.json"; then
    # Dependências iguais: reaproveita as da versão anterior sem ocupar mais disco.
    cp -al "$anterior/node_modules" node_modules
    npx prisma generate >/dev/null
  else
    echo "→ Instalando dependências..."
    npm ci --include=dev --no-audit --no-fund --loglevel=error
  fi
  echo "→ Montando a versão ${VERSAO:0:7}..."
  TZ=UTC NEXT_TELEMETRY_DISABLED=1 nice -n 10 npx next build > "$BASE/build.log" 2>&1 || { tail -30 "$BASE/build.log" >&2; exit 1; }
  trap - EXIT

  apontar "$nova"
  if ! no_ar; then
    if [ -n "$anterior" ]; then
      apontar "$anterior"
      if no_ar; then
        rm -rf "$nova"
        erro "A versão nova não respondeu. Voltei para a anterior, que está no ar."
      fi
      erro "A versão nova não respondeu e a anterior também não. Veja: journalctl -u cadaovelha (como root)"
    fi
    erro "O site não respondeu. Veja: journalctl -u cadaovelha (como root)"
  fi

  # Guarda as últimas versões para o --voltar.
  find "$BASE/releases" -mindepth 1 -maxdepth 1 -type d | sort | head -n -"$GUARDAR" | while read -r v; do
    [ "$v" = "$nova" ] || rm -rf "$v"
  done
  echo "✓ No ar: $("${git[@]}" log -1 --format='%h %s' "$VERSAO")"
}

main() {
  exec 9> "$BASE/.publicando"
  flock -n 9 || erro "Já existe uma publicação em andamento."
  if [ "$MODO" = --voltar ]; then voltar; else publicar; fi
}
main </dev/null
REMOTO
