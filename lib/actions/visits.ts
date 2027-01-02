"use server"

import { z } from "zod"

import { secureAction } from "../action"
import { ActionError } from "../church"
import { db } from "../db"
import { assertMembers, membrosScope, toAppointment, toDate, toISO, toVisit } from "../data"
import { formatDate, hojeISO } from "../format"
import type { TipoAtendimento } from "../types"
import { appointmentSchema, idSchema, visitSchema } from "../validations"

const comNome = { member: { select: { nome: true } } } as const
const oQue = (tipo: TipoAtendimento, nome: string) => (tipo === "gabinete" ? `o gabinete com ${nome}` : `a visita a ${nome}`)

/** Sem o aviso, também não há confirmação. */
const SEM_AVISO = { avisadoEm: null, avisadoPor: null, confirmadoEm: null }

/** Registra o que já aconteceu. Se veio da agenda, o agendamento sai dela; a "próxima data" entra, sem hora. */
export async function createVisit(input: z.input<typeof visitSchema>) {
  return secureAction("visitas", visitSchema, input, async ({ membroId, agendamentoId, data, proximaVisita, ...v }, { church, user }, registrar) => {
    await assertMembers(church.id, [membroId], membrosScope(user))
    const { row, proximo } = await db.$transaction(async (tx) => {
      if (agendamentoId) {
        const { count } = await tx.appointment.deleteMany({ where: { id: agendamentoId, churchId: church.id, memberId: membroId } })
        // Evita registrar duas vezes o mesmo atendimento (outra pessoa da equipe já registrou ou cancelou).
        if (!count) throw new ActionError("Este agendamento já foi registrado ou cancelado. Recarregue a página.")
      }
      const row = await tx.visit.create({
        data: { ...v, churchId: church.id, memberId: membroId, data: toDate(data), proximaVisita: proximaVisita ? toDate(proximaVisita) : null },
        include: comNome,
      })
      // Ao lançar um registro antigo, a "próxima" daquela época não volta para a agenda.
      const proximo = proximaVisita && proximaVisita >= hojeISO()
        ? await tx.appointment.create({
            data: { churchId: church.id, memberId: membroId, tipo: v.tipo, data: toDate(proximaVisita), responsavel: v.responsavel, motivo: v.motivo },
          })
        : undefined
      return { row, proximo }
    })
    registrar(`Registrou ${oQue(row.tipo, row.member.nome)}`)
    if (proximo) registrar(`Agendou ${oQue(row.tipo, row.member.nome)} para ${formatDate(proximaVisita)}`)
    return { visita: toVisit(row), proximo: proximo && toAppointment(proximo) }
  })
}

export async function deleteVisit(id: string) {
  return secureAction("visitas", idSchema, id, async (id, { church, user }, registrar) => {
    const row = await db.visit.delete({
      where: { id, churchId: church.id, member: membrosScope(user) },
      include: comNome,
    })
    registrar(`Excluiu ${oQue(row.tipo, row.member.nome)}`)
  })
}

/** Marca uma visita ou gabinete (sem `id`) ou remarca/corrige um que está na agenda. */
export async function saveAppointment(id: string | undefined, input: z.input<typeof appointmentSchema>) {
  const schema = z.object({ id: idSchema.optional(), agendamento: appointmentSchema })
  return secureAction("visitas", schema, { id, agendamento: input }, async ({ id, agendamento }, { church, user }, registrar) => {
    const { membroId, data, ...a } = agendamento
    await assertMembers(church.id, [membroId], membrosScope(user))

    // A mesma pessoa não atende duas no mesmo horário. A mensagem não diz com quem é: pode ser de outra filial.
    if (a.hora) {
      const ocupado = await db.appointment.findFirst({
        where: { churchId: church.id, data: toDate(data), hora: a.hora, responsavel: { equals: a.responsavel, mode: "insensitive" }, id: { not: id } },
        select: { id: true },
      })
      if (ocupado) throw new ActionError(`${a.responsavel} já tem um compromisso em ${formatDate(data)} às ${a.hora}. Escolha outro horário.`)
    }

    const dados = { ...a, memberId: membroId, data: toDate(data) }
    // Mudou o que a pessoa foi avisada (quem, quando, com quem): precisa avisar e confirmar de novo.
    const antes = id && (await db.appointment.findFirst({ where: { id, churchId: church.id, member: membrosScope(user) } }))
    const mudou =
      antes &&
      (antes.memberId !== membroId || toISO(antes.data) !== data || antes.hora !== a.hora || antes.tipo !== a.tipo || antes.responsavel !== a.responsavel)
    const row = id
      ? await db.appointment.update({ where: { id, churchId: church.id, member: membrosScope(user) }, data: { ...dados, ...(mudou && SEM_AVISO) }, include: comNome })
      : await db.appointment.create({ data: { ...dados, churchId: church.id }, include: comNome })
    registrar(`${id ? "Alterou" : "Agendou"} ${oQue(row.tipo, row.member.nome)} ${id ? "na agenda, em" : "para"} ${formatDate(data)}${a.hora && ` às ${a.hora}`}`)
    return toAppointment(row)
  })
}

/** Marca (ou desmarca) que a pessoa já foi avisada do agendamento. */
export async function setAvisado(id: string, avisado: boolean) {
  return secureAction("visitas", z.object({ id: idSchema, avisado: z.boolean() }), { id, avisado }, async ({ id, avisado }, { church, user }, registrar) => {
    const row = await db.appointment.update({
      where: { id, churchId: church.id, member: membrosScope(user) },
      data: avisado ? { avisadoEm: new Date(), avisadoPor: user.nome } : SEM_AVISO,
      include: comNome,
    })
    registrar(`${avisado ? "Marcou" : "Desmarcou"} como avisado: ${row.member.nome}, agendamento de ${formatDate(toISO(row.data))}`)
    return toAppointment(row)
  })
}

/** Anota (ou tira) que a pessoa confirmou. Quem confirmou já sabe: se faltava o aviso, ele fica marcado junto. */
export async function setConfirmado(id: string, confirmado: boolean) {
  return secureAction("visitas", z.object({ id: idSchema, confirmado: z.boolean() }), { id, confirmado }, async ({ id, confirmado }, { church, user }, registrar) => {
    const where = { id, churchId: church.id, member: membrosScope(user) }
    const agora = new Date()
    const [, row] = await db.$transaction([
      db.appointment.updateMany({ where: { ...where, avisadoEm: null }, data: confirmado ? { avisadoEm: agora, avisadoPor: user.nome } : {} }),
      db.appointment.update({ where, data: { confirmadoEm: confirmado ? agora : null }, include: comNome }),
    ])
    registrar(`${confirmado ? "Marcou" : "Desmarcou"} como confirmado: ${row.member.nome}, agendamento de ${formatDate(toISO(row.data))}`)
    return toAppointment(row)
  })
}

export async function deleteAppointment(id: string) {
  return secureAction("visitas", idSchema, id, async (id, { church, user }, registrar) => {
    const row = await db.appointment.delete({ where: { id, churchId: church.id, member: membrosScope(user) }, include: comNome })
    registrar(`Cancelou ${oQue(row.tipo, row.member.nome)} de ${formatDate(toISO(row.data))}`)
  })
}
