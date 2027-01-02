"use server"

import type { z } from "zod"

import { secureAction } from "../action"
import { ActionError } from "../church"
import { db } from "../db"
import { assignmentInclude, membrosScope, ministeriosQueEscala, toAssignment, toISO } from "../data"
import { formatDate } from "../format"
import { escaladoSchema, escalaSchema } from "../validations"

/**
 * Salva a escala de um ministério num evento: a lista enviada substitui a anterior. Quem continua na mesma função
 * mantém a resposta e o aviso. Devolve também quem já serve em outro ministério no mesmo dia (avisa, não impede).
 */
export async function saveEscala(input: z.input<typeof escalaSchema>) {
  return secureAction("escalas", escalaSchema, input, async ({ eventoId, ministerioId, pessoas }, { church, user }, registrar) => {
    const churchId = church.id
    const ministerio = await db.ministry.findFirst({ where: { id: ministerioId, churchId, ...ministeriosQueEscala(user) } })
    if (!ministerio) throw new ActionError("Você só pode escalar nos ministérios que cuida.")
    const evento = await db.event.findFirst({ where: { id: eventoId, churchId } })
    if (!evento) throw new ActionError("Este evento não existe mais. Recarregue a página.")

    const daEscala = { churchId, eventId: eventoId, ministryId: ministerioId }
    const chave = (memberId: string, funcao: string) => `${memberId}:${funcao}`
    const ids = [...new Set(pessoas.map((p) => p.membroId))]

    const rows = await db.$transaction(async (tx) => {
      // Quem é de outra filial não aparece para quem edita: só a parte visível da escala é trocada.
      const antes = await tx.assignment.findMany({ where: { ...daEscala, member: membrosScope(user) } })
      const servem = await tx.ministryMember.findMany({ where: { ministryId: ministerioId, memberId: { in: ids }, member: { churchId, ...membrosScope(user) } } })
      // Quem saiu do ministério pode continuar na escala em que já estava, mas não entra em outra.
      const podem = new Set([...servem, ...antes].map((x) => x.memberId))
      if (ids.some((x) => !podem.has(x))) throw new ActionError("Só dá para escalar quem serve neste ministério.")

      const novas = new Map(pessoas.map((p) => [chave(p.membroId, p.funcao), p]))
      const atuais = new Map(antes.map((a) => [chave(a.memberId, a.funcao), a]))
      await tx.assignment.deleteMany({ where: { id: { in: antes.filter((a) => !novas.has(chave(a.memberId, a.funcao))).map((a) => a.id) } } })
      await tx.assignment.createMany({
        data: [...novas].filter(([k]) => !atuais.has(k)).map(([, p]) => ({ ...daEscala, memberId: p.membroId, funcao: p.funcao, observacao: p.observacao })),
      })
      for (const [k, p] of novas) {
        const a = atuais.get(k)
        if (a && a.observacao !== p.observacao) await tx.assignment.update({ where: { id: a.id }, data: { observacao: p.observacao } })
      }
      return tx.assignment.findMany({ where: { ...daEscala, member: membrosScope(user) }, include: assignmentInclude, orderBy: { createdAt: "asc" } })
    })

    const noutro = await db.assignment.findMany({
      where: { churchId, memberId: { in: ids }, ministryId: { not: ministerioId }, status: { not: "recusado" }, event: { data: evento.data } },
      select: { member: { select: { nome: true } } },
      distinct: ["memberId"],
    })
    registrar(`Salvou a escala de ${ministerio.nome} em "${evento.titulo}" de ${formatDate(toISO(evento.data))} (${ids.length} ${ids.length === 1 ? "pessoa" : "pessoas"})`)
    return { escala: rows.map(toAssignment), jaServem: noutro.map((x) => x.member.nome) }
  })
}

/** Anota a resposta de quem não usa o portal, ou que a pessoa já foi avisada. */
export async function updateEscalado(input: z.input<typeof escaladoSchema>) {
  return secureAction("escalas", escaladoSchema, input, async ({ id, status, avisado }, { church, user }, registrar) => {
    const row = await db.assignment.update({
      where: { id, churchId: church.id, member: membrosScope(user), ministry: ministeriosQueEscala(user) },
      data: {
        ...(status && { status, motivo: "" }),
        ...(avisado !== undefined && { avisadoEm: avisado ? new Date() : null }),
      },
      include: { ...assignmentInclude, event: { select: { titulo: true, data: true } } },
    })
    const onde = `${row.member.nome} em "${row.event.titulo}" de ${formatDate(toISO(row.event.data))}`
    if (status) registrar(`Anotou ${{ confirmado: "que confirmou", recusado: "que não pode", pendente: "sem resposta" }[status]}: ${onde}`)
    return toAssignment(row)
  })
}
