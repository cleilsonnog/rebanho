import "server-only"

/**
 * Manda um aviso ao dono da plataforma pelo Telegram (TELEGRAM_BOT_TOKEN e TELEGRAM_CHAT_ID; sem elas, não faz nada).
 * Só o indispensável: nunca dados de membros. Falha ou demora do Telegram não atrapalha quem está usando o sistema.
 */
export async function avisarDono(texto: string) {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim()
  const chat = process.env.TELEGRAM_CHAT_ID?.trim()
  if (!token || !chat) return
  try {
    const r = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chat, text: texto, link_preview_options: { is_disabled: true } }),
      signal: AbortSignal.timeout(3000),
    })
    if (!r.ok) console.error("[telegram] resposta", r.status)
  } catch (e) {
    // Só o tipo do erro: o endereço leva a chave do bot.
    console.error("[telegram]", e instanceof Error ? e.name : "erro")
  }
}
