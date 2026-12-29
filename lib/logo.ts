import "server-only"

import { z } from "zod"

import { db } from "./db"

export const logoSchema = z
  .instanceof(File, { message: "Escolha uma imagem" })
  .refine((f) => ["image/png", "image/jpeg", "image/webp"].includes(f.type), "Use uma imagem PNG, JPG ou WebP")
  .refine((f) => f.size <= 1_000_000, "A imagem deve ter no máximo 1 MB")

/**
 * Guarda a logo no banco (ChurchLogo) e anota na igreja o endereço /logo/[id], com a versão no fim para o navegador
 * não mostrar a antiga. Logos enviadas antes de 01/11/2026 ficaram no Clerk e continuam pelo endereço de lá.
 */
export async function gravarLogo(churchId: string, file: File) {
  const dados = new Uint8Array(await file.arrayBuffer())
  const logo = await db.churchLogo.upsert({
    where: { churchId },
    create: { churchId, dados, tipo: file.type },
    update: { dados, tipo: file.type },
  })
  const logoUrl = `/logo/${churchId}?v=${logo.updatedAt.getTime()}`
  await db.church.update({ where: { id: churchId }, data: { logoUrl } })
  return logoUrl
}
