import "server-only"

import type { Metadata, MetadataRoute } from "next"
import { cookies } from "next/headers"

import { db } from "./db"
import { idSchema } from "./validations"

// A cara da igreja antes do login: o aparelho lembra a última igreja (link /i/[id], painel aberto ou "Sair") e as
// telas de entrada mostram a logo e o nome dela. É só aparência: não dá acesso a nada nem escolhe a igreja do painel
// (isso é o COOKIE_IGREJA, conferido em lib/church.ts).

export const COOKIE_MARCA = "rebanho_marca"

export type Marca = { nome: string; sigla?: string; logoUrl?: string }

export async function lembrarMarca(churchId: string) {
  ;(await cookies()).set(COOKIE_MARCA, churchId, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 365 * 86_400,
  })
}

/** Só o que já é público (nome e logo). Igreja bloqueada, apagada ou código inválido: marca do Cada Ovelha. */
export async function buscarMarca(churchId: string | undefined): Promise<Marca | null> {
  const id = idSchema.safeParse(churchId)
  if (!id.success) return null
  const c = await db.church.findFirst({ where: { id: id.data, bloqueada: false }, select: { nome: true, sigla: true, logoUrl: true } })
  return c && { nome: c.nome, sigla: c.sigla || undefined, logoUrl: c.logoUrl ?? undefined }
}

const igrejaDoAparelho = async () => (await cookies()).get(COOKIE_MARCA)?.value

export const marcaDoAparelho = async () => buscarMarca(await igrejaDoAparelho())

// Instalável no celular (PWA): dois aplicativos, o painel da equipe (/app) e o portal do membro (/membro), os dois com
// o nome e a logo da igreja. Não há app/manifest.ts porque ele valeria para o site todo.
const APPS = {
  app: { nome: "Painel · Cada Ovelha", curto: "Cada Ovelha", descricao: "Painel da equipe da igreja." },
  membro: { nome: "Portal do membro · Cada Ovelha", curto: "Minha igreja", descricao: "Carteirinha, célula, escolas e agenda da sua igreja." },
}
type AppInstalavel = keyof typeof APPS

const nomeCurto = (app: AppInstalavel, marca: Marca | null) => marca?.sigla || marca?.nome || APPS[app].curto

/** Manifest, ícone e nome do aplicativo para o `generateMetadata`. Sem `churchId`, a igreja lembrada no aparelho. */
export async function metadadosDoApp(app: AppInstalavel, churchId?: string) {
  const id = churchId ?? (await igrejaDoAparelho())
  const marca = await buscarMarca(id)
  const igreja = marca && id ? { id, logoUrl: marca.logoUrl } : undefined
  return {
    marca,
    metadata: {
      manifest: `/${app}/manifest.webmanifest${igreja ? `?igreja=${igreja.id}` : ""}`,
      appleWebApp: { capable: true, title: nomeCurto(app, marca), statusBarStyle: "default" },
      icons: { apple: { url: iconeDaIgreja(180, igreja), sizes: "180x180" } },
    } satisfies Metadata,
  }
}

/** Resposta do manifest. A igreja vem no endereço (?igreja=) porque o navegador busca o manifest sem cookies. */
export async function manifestDoApp(app: AppInstalavel, req: Request) {
  const id = new URL(req.url).searchParams.get("igreja") ?? undefined
  const marca = await buscarMarca(id)
  const icone = (t: number) => iconeDaIgreja(t, marca && id ? { id, logoUrl: marca.logoUrl } : undefined)
  const manifest: MetadataRoute.Manifest = {
    id: `/${app}`,
    name: marca?.nome ?? APPS[app].nome,
    short_name: nomeCurto(app, marca),
    description: APPS[app].descricao,
    start_url: `/${app}`,
    scope: `/${app}`,
    display: "standalone",
    background_color: "#f6f5fb",
    theme_color: "#5f3cc5",
    lang: "pt-BR",
    icons: [
      { src: icone(192), sizes: "192x192", type: "image/png", purpose: "any" },
      { src: icone(512), sizes: "512x512", type: "image/png", purpose: "any" },
      { src: icone(512), sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  }
  return Response.json(manifest, { headers: { "Content-Type": "application/manifest+json" } })
}

/** Endereço do ícone do aplicativo no celular. O `v` muda junto com a logo, para o aparelho buscar o ícone novo. */
export function iconeDaIgreja(tamanho: number, igreja?: { id: string; logoUrl?: string }) {
  if (!igreja?.logoUrl) return `/membro/icone/${tamanho}`
  const v = igreja.logoUrl.split("v=")[1] ?? "1"
  return `/membro/icone/${tamanho}?${new URLSearchParams({ igreja: igreja.id, v })}`
}

/** Logo da igreja como data URL para desenhar o ícone (o gerador só lê PNG e JPG), ou null. */
export async function logoParaIcone(churchId: string | undefined): Promise<string | null> {
  const marca = await buscarMarca(churchId)
  if (!marca?.logoUrl) return null
  const logo = await db.churchLogo.findUnique({ where: { churchId } })
  let dados: Uint8Array | undefined = logo?.dados
  let tipo = logo?.tipo
  // Logos enviadas antes de 01/11/2026 ficaram no Clerk.
  if (!logo && marca.logoUrl.startsWith("https://img.clerk.com/")) {
    const r = await fetch(marca.logoUrl, { signal: AbortSignal.timeout(5000) }).catch(() => null)
    if (r?.ok) [dados, tipo] = [new Uint8Array(await r.arrayBuffer()), r.headers.get("content-type") ?? undefined]
  }
  if (!dados || !tipo || !["image/png", "image/jpeg"].includes(tipo)) return null
  return `data:${tipo};base64,${Buffer.from(dados).toString("base64")}`
}
