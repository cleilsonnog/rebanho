import "server-only"

/** WhatsApp do Cada Ovelha (CONTATO_WHATSAPP, com DDD); sem a variável, o site e o painel não mostram o botão. */
export const contatoWhatsApp = () => process.env.CONTATO_WHATSAPP?.replace(/\D/g, "") || undefined

/** Quem responde pelo Cada Ovelha; aparece nos Termos e na Política de Privacidade. */
export const RESPONSAVEL = { nome: "Cleilson Honorio Nogueira", email: "cleilsondev80@gmail.com" }
