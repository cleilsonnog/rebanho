import "server-only"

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

/** Só o que já é público (nome e logo). Igreja bloqueada, apagada ou código inválido: marca do Rebanho. */
export async function buscarMarca(churchId: string | undefined): Promise<Marca | null> {
  const id = idSchema.safeParse(churchId)
  if (!id.success) return null
  const c = await db.church.findFirst({ where: { id: id.data, bloqueada: false }, select: { nome: true, sigla: true, logoUrl: true } })
  return c && { nome: c.nome, sigla: c.sigla || undefined, logoUrl: c.logoUrl ?? undefined }
}

export const marcaDoAparelho = async () => buscarMarca((await cookies()).get(COOKIE_MARCA)?.value)

/** Endereço do ícone do portal no celular. O `v` muda junto com a logo, para o aparelho buscar o ícone novo. */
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
