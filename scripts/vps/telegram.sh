#!/usr/bin/env bash
# Liga o aviso de igreja nova no Telegram do dono: guarda a chave do bot no .env.vps, acha a conversa e manda um teste.
# Antes: criar o bot com o @BotFather e mandar "oi" para ele. Depois: ./scripts/vps/publicar.sh --env
set -euo pipefail
cd "$(dirname "$0")/../.."
erro() { echo "✗ $*" >&2; exit 1; }

[ -f .env.vps ] || erro "Não achei o .env.vps. Ele é criado pelo ./scripts/vps/publicar.sh --env"
read -rsp "Cole a chave (token) que o BotFather deu e tecle Enter: " T; echo
# O terminal às vezes põe marcas invisíveis em volta do que é colado, além de espaços.
T=$(printf '%s' "$T" | sed -E $'s/\x1b\\[20[01]~//g' | tr -d '[:space:]"')
[[ "$T" =~ ^[0-9]+:[A-Za-z0-9_-]{30,}$ ]] || erro "Isso não parece a chave de um bot (números, dois-pontos e letras). Nada foi alterado."

# A chave vai pela variável de ambiente, não na linha de comando.
CHAT=$(T="$T" node -e '
const api = (m, b) => fetch(`https://api.telegram.org/bot${process.env.T}/${m}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(b ?? {}) }).then((r) => r.json());
const sair = (m) => { console.error("✗ " + m + " Nada foi alterado."); process.exit(1) };
(async () => {
  const u = await api("getUpdates");
  if (!u.ok) sair("O Telegram não aceitou essa chave.");
  const chat = u.result.map((x) => x.message?.chat).filter((c) => c?.type === "private").pop();
  if (!chat) sair("Não achei a sua mensagem. Abra o bot no Telegram, toque em Iniciar, mande \"oi\" e rode de novo.");
  const r = await api("sendMessage", { chat_id: chat.id, text: "✓ Cada Ovelha: os avisos de igreja nova vão chegar aqui." });
  if (!r.ok) sair("Achei a conversa, mas não consegui mandar o teste.");
  console.error(`→ Teste enviado para ${[chat.first_name, chat.last_name].filter(Boolean).join(" ")}`);
  process.stdout.write(String(chat.id));
})().catch(() => sair("Não consegui falar com o Telegram."));
')

umask 077
NOVO=$(mktemp .env.vps.XXXXXX)
trap 'rm -f "$NOVO"' EXIT
grep -vE '^TELEGRAM_(BOT_TOKEN|CHAT_ID)=' .env.vps > "$NOVO"
printf '\nTELEGRAM_BOT_TOKEN="%s"\nTELEGRAM_CHAT_ID="%s"\n' "$T" "$CHAT" >> "$NOVO"
mv "$NOVO" .env.vps
echo "✓ Guardado no .env.vps. Confira se o teste chegou no SEU Telegram e rode: ./scripts/vps/publicar.sh --env"
