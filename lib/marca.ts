import "server-only"

import { cookies } from "next/headers"

import { db } from "./db"
import { idSchema } from "./validations"

// A cara da igreja antes do login: o aparelho lembra a última igreja (link /i/[id], painel aberto ou "Sair") e as
// telas de entrada mostram a logo e o nome dela. É só aparência: não dá acesso a nada nem escolhe a igreja do painel
// (isso é o COOKIE_IGREJA, conferido em lib/church.ts).

export const COOKIE_MARCA = "rebanho_marca"

export type Marca = { nome: string; logoUrl?: string }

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
  const c = await db.church.findFirst({ where: { id: id.data, bloqueada: false }, select: { nome: true, logoUrl: true } })
  return c && { nome: c.nome, logoUrl: c.logoUrl ?? undefined }
}

export const marcaDoAparelho = async () => buscarMarca((await cookies()).get(COOKIE_MARCA)?.value)
