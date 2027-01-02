import { afterAll, beforeAll, describe, expect, it } from "vitest"

import { createVisit, deleteAppointment, saveAppointment, setAvisado, setConfirmado } from "@/lib/actions/visits"
import { loadAppData } from "@/lib/data"
import { db } from "@/lib/db"
import { hojeISO } from "@/lib/format"
import type { Church, ChurchUser } from "@/lib/generated/prisma/client"

import { apagarIgrejasDeTeste, criarIgreja, criarUsuario, filialPorNome, logar, sede, visita } from "./helpers"

// Agenda pastoral: marcar, remarcar, cancelar e registrar; só quem cuida das pessoas vê e altera.

const NEGADO = { ok: false, error: "Sua função não permite fazer isso." }
const daquiA = (dias: number) => new Date(Date.parse(`${hojeISO()}T00:00:00Z`) + dias * 86_400_000).toISOString().slice(0, 10)

let igreja: Church
let outra: Church
let secretaria: ChurchUser
let pessoa: string
let pessoaDaOutra: string

const agendamento = (extra: Record<string, unknown> = {}) => ({
  membroId: pessoa, tipo: "gabinete" as const, data: daquiA(10), hora: "15:00", responsavel: "Pr. Agenda", motivo: "Aconselhamento", observacao: "", ...extra,
})
async function marcar(extra: Record<string, unknown> = {}) {
  const r = await saveAppointment(undefined, agendamento(extra))
  if (!r.ok) throw new Error(r.error)
  return r.data
}
const naAgenda = (id: string) => db.appointment.count({ where: { id } })

beforeAll(async () => {
  await apagarIgrejasDeTeste()
  ;[igreja, outra] = await Promise.all([criarIgreja("Agenda pastoral"), criarIgreja("Agenda pastoral outra")])
  secretaria = await criarUsuario(igreja.id, "secretaria")
  const daSede = await sede(igreja.id)
  pessoa = (await db.member.findFirstOrThrow({ where: { churchId: igreja.id, congregationId: daSede.id } })).id
  pessoaDaOutra = (await db.member.findFirstOrThrow({ where: { churchId: outra.id } })).id
})

afterAll(apagarIgrejasDeTeste)

describe("secretaria", () => {
  beforeAll(() => logar(secretaria))

  it("marca para uma data futura, sem contar como visita feita", async () => {
    const antes = await db.visit.count({ where: { churchId: igreja.id } })
    const a = await marcar({ hora: "09:00" })
    const d = await loadAppData({ church: igreja, user: secretaria })
    expect(d.appointments.find((x) => x.id === a.id)).toMatchObject({ tipo: "gabinete", data: daquiA(10), hora: "09:00" })
    expect(await db.visit.count({ where: { churchId: igreja.id } })).toBe(antes)
    expect(await db.auditLog.count({ where: { churchId: igreja.id, area: "visitas" } })).toBe(1)
  })

  it("aceita hoje e sem hora; recusa data que já passou", async () => {
    await marcar({ data: hojeISO(), hora: "" })
    expect((await saveAppointment(undefined, agendamento({ data: daquiA(-1) }))).ok).toBe(false)
  })

  it("não marca dois compromissos do mesmo responsável no mesmo horário", async () => {
    const a = await marcar({ hora: "10:00" })
    expect((await saveAppointment(undefined, agendamento({ hora: "10:00", responsavel: "pr. agenda" }))).ok).toBe(false)
    await marcar({ hora: "10:00", responsavel: "Outro pastor" })
    // Corrigir o próprio agendamento, sem mudar o horário, não conta como conflito.
    expect((await saveAppointment(a.id, agendamento({ hora: "10:00", observacao: "Ligar antes" }))).ok).toBe(true)
  })

  it("remarca e cancela", async () => {
    const a = await marcar({ hora: "11:00" })
    expect(await saveAppointment(a.id, agendamento({ data: daquiA(12), hora: "11:30" }))).toMatchObject({ ok: true, data: { id: a.id, data: daquiA(12), hora: "11:30" } })
    expect((await deleteAppointment(a.id)).ok).toBe(true)
    expect(await naAgenda(a.id)).toBe(0)
  })

  it("marca quem foi avisado, por quem; remarcar pede novo aviso, corrigir a observação não", async () => {
    const a = await marcar({ hora: "17:00" })
    expect(a.avisado).toBeUndefined()
    expect(await setAvisado(a.id, true)).toMatchObject({ ok: true, data: { avisado: { em: hojeISO(), por: secretaria.nome } } })
    expect(await saveAppointment(a.id, agendamento({ hora: "17:00", observacao: "Ligar antes" }))).toMatchObject({ ok: true, data: { avisado: { por: secretaria.nome } } })
    const remarcado = await saveAppointment(a.id, agendamento({ hora: "17:30" }))
    expect(remarcado.ok && remarcado.data.avisado).toBeUndefined()
    await setAvisado(a.id, true)
    const desmarcado = await setAvisado(a.id, false)
    expect(desmarcado.ok && desmarcado.data.avisado).toBeUndefined()
  })

  it("confirmar marca também o aviso; avisar de novo mantém; tirar o aviso ou remarcar limpa a confirmação", async () => {
    const a = await marcar({ hora: "18:00" })
    const estado = async () => {
      const { avisadoEm, confirmadoEm } = await db.appointment.findUniqueOrThrow({ where: { id: a.id } })
      return [!!avisadoEm, !!confirmadoEm]
    }
    expect(await setConfirmado(a.id, true)).toMatchObject({ ok: true, data: { confirmadoEm: hojeISO(), avisado: { por: secretaria.nome } } })
    await setAvisado(a.id, true)
    expect(await estado()).toEqual([true, true])
    await setConfirmado(a.id, false)
    expect(await estado()).toEqual([true, false])
    await setConfirmado(a.id, true)
    await setAvisado(a.id, false)
    expect(await estado()).toEqual([false, false])
    await setConfirmado(a.id, true)
    await saveAppointment(a.id, agendamento({ hora: "18:30" }))
    expect(await estado()).toEqual([false, false])
  })

  it("registrar tira da agenda, guarda no histórico e marca o próximo; não registra duas vezes", async () => {
    const a = await marcar({ data: hojeISO(), hora: "12:00" })
    const feita = { ...visita(pessoa), tipo: "gabinete" as const, agendamentoId: a.id, data: hojeISO(), proximaVisita: daquiA(20) }
    const r = await createVisit(feita)
    expect(r).toMatchObject({ ok: true, data: { visita: { tipo: "gabinete" }, proximo: { data: daquiA(20), hora: "", tipo: "gabinete" } } })
    expect(await naAgenda(a.id)).toBe(0)
    const total = await db.visit.count({ where: { churchId: igreja.id } })
    expect((await createVisit(feita)).ok).toBe(false)
    expect(await db.visit.count({ where: { churchId: igreja.id } })).toBe(total)
  })

  it("não registra o agendamento de uma pessoa no histórico de outra", async () => {
    const a = await marcar({ hora: "13:00" })
    const outraPessoa = await db.member.findFirstOrThrow({ where: { churchId: igreja.id, id: { not: pessoa } } })
    expect((await createVisit({ ...visita(outraPessoa.id), agendamentoId: a.id })).ok).toBe(false)
    expect(await naAgenda(a.id)).toBe(1)
  })
})

describe("quem não pode", () => {
  it("tesouraria e líder não recebem a agenda nem marcam", async () => {
    for (const papel of ["tesouraria", "lider"] as const) {
      const user = await criarUsuario(igreja.id, papel)
      await logar(user)
      expect((await loadAppData({ church: igreja, user })).appointments).toHaveLength(0)
      expect(await saveAppointment(undefined, agendamento())).toEqual(NEGADO)
    }
  })

  it("outra igreja não vê, não altera, não cancela nem registra", async () => {
    await logar(secretaria)
    const a = await marcar({ hora: "14:00" })
    expect((await saveAppointment(undefined, agendamento({ membroId: pessoaDaOutra }))).ok).toBe(false)
    const intruso = await criarUsuario(outra.id, "admin")
    await logar(intruso)
    expect((await loadAppData({ church: outra, user: intruso })).appointments.some((x) => x.id === a.id)).toBe(false)
    expect((await saveAppointment(a.id, agendamento({ membroId: pessoaDaOutra }))).ok).toBe(false)
    expect((await deleteAppointment(a.id)).ok).toBe(false)
    expect((await setAvisado(a.id, true)).ok).toBe(false)
    expect((await setConfirmado(a.id, true)).ok).toBe(false)
    expect((await createVisit({ ...visita(pessoaDaOutra), agendamentoId: a.id })).ok).toBe(false)
    expect(await db.appointment.findUnique({ where: { id: a.id } })).toMatchObject({ memberId: pessoa, hora: "14:00" })
  })

  it("quem é de uma filial não vê nem altera a agenda da sede", async () => {
    await logar(secretaria)
    const a = await marcar({ hora: "16:00" })
    const leste = await filialPorNome(igreja.id, "Congregação Leste")
    const user = await criarUsuario(igreja.id, "pastor", { congregationId: leste.id })
    await logar(user)
    const daFilial = await db.member.findFirstOrThrow({ where: { churchId: igreja.id, congregationId: leste.id } })
    expect((await loadAppData({ church: igreja, user })).appointments.some((x) => x.id === a.id)).toBe(false)
    expect((await saveAppointment(a.id, agendamento({ membroId: daFilial.id }))).ok).toBe(false)
    expect((await deleteAppointment(a.id)).ok).toBe(false)
    expect((await setAvisado(a.id, true)).ok).toBe(false)
    expect((await setConfirmado(a.id, true)).ok).toBe(false)
    expect(await naAgenda(a.id)).toBe(1)
  })
})
