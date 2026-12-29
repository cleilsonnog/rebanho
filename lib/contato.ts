import "server-only"

/** WhatsApp do Cada Ovelha (CONTATO_WHATSAPP, com DDD); sem a variável, o site e o painel não mostram o botão. */
export const contatoWhatsApp = () => process.env.CONTATO_WHATSAPP?.replace(/\D/g, "") || undefined
