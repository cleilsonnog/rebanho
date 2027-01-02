"use server"

import { randomUUID } from "node:crypto"
import { z } from "zod"

import { secureAction } from "../action"
import { db } from "../db"
import { toDate, toEvent, toISO } from "../data"
import { formatDate } from "../format"
import { datasDoEvento, escopoSchema, eventSchema, idSchema, newEventSchema, type Escopo } from "../validations"

/** O dia ou a hora mudou: quem estava escalado precisa ser avisado e responder de novo. */
const SEM_RESPOSTA = { status: "pendente", motivo: "", avisadoEm: null } as const

/** Cria o evento ou, com `repetirAte`, um por semana até essa data. Devolve todos os criados. */
export async function createEvent(input: z.input<typeof newEventSchema>) {
  return secureAction("agenda", newEventSchema, input, async ({ data, repetirAte, ...e }, { church }, registrar) => {
    const datas = datasDoEvento({ data, repetirAte })
    const serieId = datas.length > 1 ? randomUUID() : null
    const rows = await db.event.createManyAndReturn({ data: datas.map((d) => ({ ...e, churchId: church.id, data: toDate(d), serieId })) })
    registrar(`Criou o evento "${e.titulo}"${serieId ? `, toda semana até ${formatDate(datas.at(-1)!)} (${datas.length} datas)` : ""}`)
    return rows.map(toEvent)
  })
}

/**
 * Edita o evento. Com "proximos", as datas seguintes da mesma série recebem só os campos que mudaram: uma data com nome
 * próprio (ex.: Santa Ceia) continua com ele quando se muda só a hora. Se o dia mudou, todas andam os mesmos dias.
 */
export async function updateEvent(id: string, input: z.input<typeof eventSchema>, escopo: Escopo = "este") {
  const schema = z.object({ id: idSchema, evento: eventSchema, escopo: escopoSchema })
  return secureAction("agenda", schema, { id, evento: input, escopo }, async ({ id, evento, escopo }, { church }, registrar) => {
    const churchId = church.id
    const atual = await db.event.findUniqueOrThrow({ where: { id, churchId } })
    const { data, descricao, ...resto } = evento
    const campos = { ...resto, descricao: descricao ?? null }
    if (escopo === "este" || !atual.serieId) {
      const remarcou = toISO(atual.data) !== data || atual.hora !== campos.hora
      const [row] = await db.$transaction([
        db.event.update({ where: { id, churchId }, data: { ...campos, data: toDate(data) } }),
        ...(remarcou ? [db.assignment.updateMany({ where: { churchId, eventId: id }, data: SEM_RESPOSTA })] : []),
      ])
      registrar(`Editou o evento "${row.titulo}" de ${formatDate(toISO(row.data))}`)
      return [toEvent(row)]
    }

    const serieId = atual.serieId
    const mudou = Object.fromEntries(Object.entries(campos).filter(([k, v]) => atual[k as keyof typeof campos] !== v))
    const dias = (toDate(data).getTime() - atual.data.getTime()) / 86_400_000
    const rows = await db.$transaction(async (tx) => {
      const alvo = { churchId, id: { in: (await tx.event.findMany({ where: { churchId, serieId, data: { gte: atual.data } }, select: { id: true } })).map((e) => e.id) } }
      if (Object.keys(mudou).length) await tx.event.updateMany({ where: alvo, data: mudou })
      if (dias) await tx.$executeRaw`UPDATE "Event" SET "data" = "data" + ${dias}::int WHERE "churchId" = ${churchId} AND "id" = ANY(${alvo.id.in}::text[])`
      if (dias || "hora" in mudou) await tx.assignment.updateMany({ where: { churchId, eventId: alvo.id }, data: SEM_RESPOSTA })
      return tx.event.findMany({ where: alvo })
    })
    registrar(`Editou o evento "${campos.titulo}" de ${formatDate(data)} e das próximas semanas (${rows.length} datas)`)
    return rows.map(toEvent)
  })
}

/** Quantas pessoas estão escaladas no que vai ser excluído, para a tela avisar antes. */
export async function contarEscalados(id: string, escopo: Escopo = "este") {
  return secureAction("agenda", z.object({ id: idSchema, escopo: escopoSchema }), { id, escopo }, async ({ id, escopo }, { church }) => {
    const e = await db.event.findUniqueOrThrow({ where: { id, churchId: church.id } })
    const event = escopo === "proximos" && e.serieId ? { serieId: e.serieId, data: { gte: e.data } } : { id }
    return (await db.assignment.findMany({ where: { churchId: church.id, event }, distinct: ["memberId"], select: { id: true } })).length
  })
}

/** Exclui o evento ou, com "proximos", ele e as datas seguintes da mesma série. Devolve os ids excluídos. */
export async function deleteEvent(id: string, escopo: Escopo = "este") {
  return secureAction("agenda", z.object({ id: idSchema, escopo: escopoSchema }), { id, escopo }, async ({ id, escopo }, { church }, registrar) => {
    const churchId = church.id
    const e = await db.event.findUniqueOrThrow({ where: { id, churchId } })
    const varios = escopo === "proximos" && !!e.serieId
    const where = varios ? { churchId, serieId: e.serieId, data: { gte: e.data } } : { churchId, id }
    const ids = (await db.event.findMany({ where, select: { id: true } })).map((x) => x.id)
    await db.event.deleteMany({ where: { churchId, id: { in: ids } } })
    registrar(`Excluiu o evento "${e.titulo}" de ${formatDate(toISO(e.data))}${varios ? ` e das próximas semanas (${ids.length} datas)` : ""}`)
    return ids
  })
}
