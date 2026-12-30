import { cookies } from "next/headers"
import { redirect } from "next/navigation"

import { COOKIE_MARCA, type Marca, buscarMarca, iconeDaIgreja, lembrarMarca } from "@/lib/marca"

// Link de entrada da igreja (/i/[id]): lembra a igreja neste aparelho e abre a tela de login com a logo dela.
// Destinos fixos, nunca um endereço vindo do link. Código que não existe (ex.: /i/nenhuma) esquece a igreja.
const DESTINOS: Record<string, string> = {
  equipe: "/entrar",
  membro: "/membro",
  convite: `/entrar?redirect_url=${encodeURIComponent("/igreja")}`,
}

// Quem monta a miniatura do link nas conversas. Não guarda cookie: se fosse redirecionado, veria a marca do Cada Ovelha.
const MINIATURA = /WhatsApp|facebookexternalhit|Facebot|TelegramBot|Twitterbot|Slackbot|Discordbot|LinkedInBot|SkypeUriPreview/i

const escapar = (s: string) => s.replace(/&/g, "&amp;").replace(/[<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

/** Página só com o nome e a logo da igreja (o que já é público) para a miniatura; o link serve se uma pessoa cair nela. */
function miniatura(req: Request, id: string, marca: Marca, para: string, destino: string) {
  const origem = `${req.headers.get("x-forwarded-proto") ?? "http"}://${req.headers.get("host") ?? new URL(req.url).host}`
  const nome = escapar(marca.nome)
  const descricao = para === "membro" ? "Portal do membro: carteirinha, célula, escolas e agenda." : "Entrada da equipe da igreja."
  const imagem = escapar(origem + iconeDaIgreja(512, { id, logoUrl: marca.logoUrl }))
  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${nome}</title>
<meta name="robots" content="noindex"><meta name="description" content="${descricao}">
<meta property="og:type" content="website"><meta property="og:site_name" content="${nome}">
<meta property="og:title" content="${nome}"><meta property="og:description" content="${descricao}">
<meta property="og:image" content="${imagem}"><meta property="og:image:type" content="image/png">
<meta property="og:image:width" content="512"><meta property="og:image:height" content="512">
<meta name="twitter:card" content="summary"></head><body><a href="${escapar(destino)}">Entrar</a></body></html>`
  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } })
}

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const marca = await buscarMarca(id)
  if (marca) await lembrarMarca(id)
  else (await cookies()).delete(COOKIE_MARCA)
  const para = new URL(req.url).searchParams.get("para") ?? "equipe"
  const destino = Object.hasOwn(DESTINOS, para) ? DESTINOS[para] : DESTINOS.equipe
  if (marca && MINIATURA.test(req.headers.get("user-agent") ?? "")) return miniatura(req, id, marca, para, destino)
  redirect(destino)
}
