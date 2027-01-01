import { afterAll, beforeAll, expect, it } from "vitest"

import { exportarDados } from "@/lib/actions/exportar"
import { db } from "@/lib/db"
import type { Church, ChurchUser } from "@/lib/generated/prisma/client"

import { PREFIXO, apagarIgrejasDeTeste, criarIgreja, criarUsuario, logar } from "./helpers"

// "Baixar dados" promete uma cópia completa: também o que o painel não carrega (reuniões e estudos antigos,
// correções resolvidas, histórico e logo). Só o admin baixa, e só os dados da própria igreja.

let igreja: Church
let admin: ChurchUser

beforeAll(async () => {
  await apagarIgrejasDeTeste()
  igreja = await criarIgreja("Exportar")
  admin = await criarUsuario(igreja.id, "admin")
  const churchId = igreja.id
  const outra = await db.church.create({ data: { nome: `${PREFIXO}Exportar outra` } })
  const celula = await db.cell.findFirstOrThrow({ where: { churchId } })
  const membro = await db.member.findFirstOrThrow({ where: { churchId } })
  const daOutra = await db.member.create({ data: { churchId: outra.id, nome: "Pessoa de outra igreja" } })
  await db.cellMeeting.create({
    data: { churchId, cellId: celula.id, data: new Date("2020-02-05"), observacoes: "Reunião antiga", visitantes: { create: { nome: "Visitante antigo" } } },
  })
  await db.cellStudy.create({ data: { churchId, semana: new Date("2020-02-03"), tema: "Estudo antigo", texto: "Texto" } })
  await db.memberCorrection.createMany({
    data: [
      { churchId, memberId: membro.id, telefone: "62999990000", status: "aprovado", resolvidoEm: new Date(), resolvidoPor: "Secretaria" },
      { churchId: outra.id, memberId: daOutra.id, observacao: "Correção de outra igreja" },
    ],
  })
  await db.auditLog.createMany({
    data: [
      { churchId, userNome: "Ana", papel: "admin", descricao: "Registro desta igreja" },
      { churchId: outra.id, userNome: "Beto", papel: "admin", descricao: "Registro de outra igreja" },
    ],
  })
  await db.churchLogo.create({ data: { churchId, dados: new Uint8Array([1, 2, 3]), tipo: "image/png" } })
})

afterAll(apagarIgrejasDeTeste)

it("traz tudo da igreja, inclusive o que o painel não carrega", async () => {
  await logar(admin)
  const r = await exportarDados()
  if (!r.ok) throw new Error(r.error)
  const d = r.data
  const churchId = igreja.id
  const [members, visits, transactions, cellMeetings, cellStudies, schoolLessons] = await Promise.all([
    db.member.count({ where: { churchId } }),
    db.visit.count({ where: { churchId } }),
    db.transaction.count({ where: { churchId } }),
    db.cellMeeting.count({ where: { churchId } }),
    db.cellStudy.count({ where: { churchId } }),
    db.schoolLesson.count({ where: { churchId } }),
  ])
  expect({
    members: d.members.length,
    visits: d.visits.length,
    transactions: d.transactions.length,
    cellMeetings: d.cellMeetings.length,
    cellStudies: d.cellStudies.length,
    schoolLessons: d.schoolLessons.length,
  }).toEqual({ members, visits, transactions, cellMeetings, cellStudies, schoolLessons })
  expect(d.cellMeetings.find((m) => m.data === "2020-02-05")?.visitantes[0].nome).toBe("Visitante antigo")
  expect(d.correcoes).toMatchObject([{ telefone: "62999990000", status: "aprovado", resolvidoPor: "Secretaria" }])
  expect(d.historico.map((h) => h.descricao)).toContain("Registro desta igreja")
  expect(d.logo).toBe("data:image/png;base64,AQID")
  expect(JSON.stringify(d)).not.toContain("outra igreja")
})

it("o download fica no histórico", async () => {
  expect(await db.auditLog.count({ where: { churchId: igreja.id, descricao: "Baixou uma cópia dos dados da igreja" } })).toBe(1)
})

it.each(["secretaria", "tesouraria", "pastor", "lider"] as const)("%s não baixa", async (papel) => {
  await logar(await criarUsuario(igreja.id, papel))
  expect(await exportarDados()).toEqual({ ok: false, error: "Sua função não permite fazer isso." })
})
