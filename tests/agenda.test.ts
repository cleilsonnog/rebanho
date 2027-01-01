import { afterAll, beforeAll, describe, expect, it } from "vitest"

import { createEvent, deleteEvent, updateEvent } from "@/lib/actions/events"
import { db } from "@/lib/db"
import type { Church } from "@/lib/generated/prisma/client"
import type { ChurchEvent } from "@/lib/types"

import { PREFIXO, apagarIgrejasDeTeste, criarUsuario, logar } from "./helpers"

// Agenda: culto que se repete toda semana, edição e exclusão de uma data ou dela em diante.

let igreja: Church
const culto = (extra: Record<string, unknown> = {}) => ({ titulo: "Culto", data: "2027-01-03", hora: "19:00", local: "Sede", tipo: "culto" as const, descricao: "", ...extra })

async function serie() {
  const r = await createEvent(culto({ repetirAte: "2027-01-31" }))
  if (!r.ok) throw new Error(r.error)
  return r.data
}
const noBanco = async (evs: ChurchEvent[]) =>
  (await db.event.findMany({ where: { id: { in: evs.map((e) => e.id) } }, orderBy: { data: "asc" } })).map((e) => `${e.data.toISOString().slice(5, 10)} ${e.hora} ${e.titulo}`)

beforeAll(async () => {
  await apagarIgrejasDeTeste()
  igreja = await db.church.create({ data: { nome: `${PREFIXO}Agenda` } })
  await logar(await criarUsuario(igreja.id, "secretaria"))
})

afterAll(apagarIgrejasDeTeste)

describe("culto que se repete", () => {
  it("cria um por semana até a data, e avulso não vira série", async () => {
    const evs = await serie()
    expect(evs.map((e) => e.data)).toEqual(["2027-01-03", "2027-01-10", "2027-01-17", "2027-01-24", "2027-01-31"])
    expect(new Set(evs.map((e) => e.serieId)).size).toBe(1)
    const avulso = await createEvent(culto())
    expect(avulso.ok && avulso.data).toMatchObject([{ data: "2027-01-03" }])
    expect(avulso.ok && avulso.data[0].serieId).toBeUndefined()
  })

  it.each(["2027-01-05", "2026-12-01", "2029-01-01"])("recusa repetir até %s", async (repetirAte) => {
    expect((await createEvent(culto({ repetirAte }))).ok).toBe(false)
  })

  it("muda só uma data", async () => {
    const evs = await serie()
    expect((await updateEvent(evs[1].id, culto({ data: "2027-01-10", titulo: "Santa Ceia" }))).ok).toBe(true)
    expect(await noBanco(evs)).toEqual(["01-03 19:00 Culto", "01-10 19:00 Santa Ceia", "01-17 19:00 Culto", "01-24 19:00 Culto", "01-31 19:00 Culto"])
  })

  it("muda a hora e o dia desta em diante, sem apagar o nome próprio de uma data", async () => {
    const evs = await serie()
    await updateEvent(evs[3].id, culto({ data: "2027-01-24", titulo: "Santa Ceia" }))
    const r = await updateEvent(evs[2].id, culto({ data: "2027-01-16", hora: "18:00" }), "proximos")
    expect(r.ok && r.data).toHaveLength(3)
    expect(await noBanco(evs)).toEqual(["01-03 19:00 Culto", "01-10 19:00 Culto", "01-16 18:00 Culto", "01-23 18:00 Santa Ceia", "01-30 18:00 Culto"])
  })

  it("exclui só uma data, ou dela em diante, sem tocar em outra série", async () => {
    const [evs, vizinha] = [await serie(), await serie()]
    expect(await deleteEvent(evs[0].id)).toEqual({ ok: true, data: [evs[0].id] })
    const r = await deleteEvent(evs[3].id, "proximos")
    expect(r.ok && r.data).toHaveLength(2)
    expect(await noBanco(evs)).toEqual(["01-10 19:00 Culto", "01-17 19:00 Culto"])
    expect(await noBanco(vizinha)).toHaveLength(5)
  })
})

it("outra igreja e a tesouraria não editam nem excluem", async () => {
  const evs = await serie()
  const outra = await db.church.create({ data: { nome: `${PREFIXO}Agenda outra` } })
  for (const user of [await criarUsuario(outra.id, "admin"), await criarUsuario(igreja.id, "tesouraria")]) {
    await logar(user)
    expect((await updateEvent(evs[0].id, culto({ titulo: "Roubo" }), "proximos")).ok).toBe(false)
    expect((await deleteEvent(evs[0].id, "proximos")).ok).toBe(false)
  }
  expect(await noBanco(evs)).toHaveLength(5)
})
