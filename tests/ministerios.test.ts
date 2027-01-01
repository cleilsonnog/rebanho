import { readFileSync } from "node:fs"

import { afterAll, beforeAll, describe, expect, it } from "vitest"

import { createMember, importMembers, updateMember } from "@/lib/actions/members"
import { deleteMinistry, saveMinistry } from "@/lib/actions/ministries"
import { loadAppData } from "@/lib/data"
import { db } from "@/lib/db"
import type { Church, ChurchUser } from "@/lib/generated/prisma/client"

import { PREFIXO, apagarIgrejasDeTeste, criarIgreja, criarUsuario, filialPorNome, logar, membro } from "./helpers"

// Ministérios: a secretaria monta; o líder vê só nome e telefone de quem serve no dele; a filial cuida dos dela.

const NEGADO = { ok: false, error: "Sua função não permite fazer isso." }

let igreja: Church
let outra: Church
let secretaria: ChurchUser
let louvor: { id: string; lider: string; pessoas: string[] }

const dados = (extra: Record<string, unknown> = {}) => ({ nome: "Novo", descricao: "", congregacao: "", funcoes: [], lideres: [], voluntarios: [], ...extra })
const servem = async (ministryId: string) => (await db.ministryMember.findMany({ where: { ministryId } })).map((m) => m.memberId)
const daFilial = (congregationId: string, take: number) => db.member.findMany({ where: { churchId: igreja.id, congregationId }, take, orderBy: { id: "asc" } })

beforeAll(async () => {
  await apagarIgrejasDeTeste()
  ;[igreja, outra] = await Promise.all([criarIgreja("Ministérios"), criarIgreja("Ministérios outra")])
  secretaria = await criarUsuario(igreja.id, "secretaria")
  const m = await db.ministry.findFirstOrThrow({ where: { churchId: igreja.id, nome: "Louvor" }, include: { members: true } })
  louvor = { id: m.id, lider: m.members.find((x) => x.lider)!.memberId, pessoas: m.members.map((x) => x.memberId) }
})

afterAll(apagarIgrejasDeTeste)

describe("secretaria", () => {
  beforeAll(() => logar(secretaria))

  it("cria com funções, líderes e voluntários, e a ficha mostra o ministério", async () => {
    const [a, b] = louvor.pessoas
    const r = await saveMinistry(undefined, dados({ nome: "Som e Luz", funcoes: ["Som", " som ", "", "Luz"], lideres: [a], voluntarios: [b] }))
    if (!r.ok) throw new Error(r.error)
    expect(r.data.funcoes).toHaveLength(2)
    expect(r.data.pessoas.map((p) => [p.id, p.lider])).toEqual([[a, true], [b, false]])
    const d = await loadAppData({ church: igreja, user: secretaria })
    expect(d.members.find((m) => m.id === b)!.ministerios).toContain("Som e Luz")
    expect(await db.auditLog.count({ where: { churchId: igreja.id, area: "ministerios" } })).toBe(1)
  })

  it("não repete nome, mesmo mudando acento ou maiúscula", async () => {
    expect((await saveMinistry(undefined, dados({ nome: "LOUVÔR" }))).ok).toBe(false)
  })

  it("editar a ficha acrescenta e tira ministério sem tirar a liderança dos outros", async () => {
    const atual = await db.member.findUniqueOrThrow({ where: { id: louvor.lider }, include: { ministries: { include: { ministry: true } } } })
    const nomes = atual.ministries.map((m) => m.ministry.nome)
    const novo = await db.ministry.findFirstOrThrow({ where: { churchId: igreja.id, members: { none: { memberId: louvor.lider } } } })
    const r = await updateMember(louvor.lider, membro({ nome: atual.nome, ministerios: [...nomes, novo.nome] }))
    expect(r.ok && r.data.ministerios.toSorted()).toEqual([...nomes, novo.nome].toSorted())
    const chave = { ministryId_memberId: { ministryId: louvor.id, memberId: louvor.lider } }
    expect((await db.ministryMember.findUniqueOrThrow({ where: chave })).lider).toBe(true)
    const volta = await updateMember(louvor.lider, membro({ nome: atual.nome, ministerios: nomes }))
    expect(volta.ok && volta.data.ministerios).not.toContain(novo.nome)
  })

  it("cadastra pessoa já no ministério e recusa ministério que não existe", async () => {
    const r = await createMember(membro({ ministerios: ["louvor"] }))
    expect(r.ok && r.data.ministerios).toEqual(["Louvor"])
    expect((await createMember(membro({ ministerios: ["Inexistente"] }))).ok).toBe(false)
  })

  it("a importação cria os que faltam e usa os que já existem", async () => {
    const r = await importMembers([membro({ nome: "Ana Importada", ministerios: ["LOUVOR", "Coral"] }), membro({ nome: "Beto Importado", ministerios: ["coral"] })])
    if (!r.ok) throw new Error(r.error)
    expect(r.data.membros.find((m) => m.nome === "Ana Importada")!.ministerios.toSorted()).toEqual(["Coral", "Louvor"])
    expect(r.data.ministerios.find((m) => m.nome === "Coral")!.pessoas).toHaveLength(2)
    expect(await db.ministry.count({ where: { churchId: igreja.id, nome: { in: ["Coral", "coral", "LOUVOR"] } } })).toBe(1)
  })

  it("excluir o ministério mantém as pessoas", async () => {
    const m = await db.ministry.findFirstOrThrow({ where: { churchId: igreja.id, nome: "Coral" } })
    const pessoas = await servem(m.id)
    expect((await deleteMinistry(m.id)).ok).toBe(true)
    expect(await db.member.count({ where: { id: { in: pessoas } } })).toBe(2)
  })
})

describe("líder de ministério", () => {
  it("vê só o ministério dele, com nome e telefone, e nenhum cadastro", async () => {
    const lider = await criarUsuario(igreja.id, "lider", { memberId: louvor.lider })
    // Fora de qualquer célula, para provar que o ministério não abre as fichas.
    await db.cellLeader.deleteMany({ where: { memberId: louvor.lider } })
    const d = await loadAppData({ church: igreja, user: lider })
    const lidera = await db.ministryMember.findMany({ where: { memberId: louvor.lider, lider: true } })
    expect(d.ministries.map((m) => m.id).toSorted()).toEqual(lidera.map((m) => m.ministryId).toSorted())
    const dele = d.ministries.find((m) => m.id === louvor.id)!
    expect(dele.pessoas.map((p) => p.id).toSorted()).toEqual((await servem(louvor.id)).toSorted())
    expect(Object.keys(dele.pessoas[0]).toSorted()).toEqual(["id", "lider", "nome", "telefone"])
    expect(d.members).toEqual([])
  })

  it("voluntário comum, tesouraria e líder sem cadastro ligado não veem nenhum", async () => {
    const voluntario = await db.member.findFirstOrThrow({ where: { churchId: igreja.id, ministries: { some: {}, none: { lider: true } } } })
    const usuarios = [
      await criarUsuario(igreja.id, "lider", { memberId: voluntario.id }),
      await criarUsuario(igreja.id, "tesouraria"),
      await criarUsuario(igreja.id, "lider"),
    ]
    for (const user of usuarios) expect((await loadAppData({ church: igreja, user })).ministries).toEqual([])
  })

  it.each(["lider", "pastor", "tesouraria"] as const)("%s não cria nem exclui", async (papel) => {
    await logar(await criarUsuario(igreja.id, papel))
    expect(await saveMinistry(undefined, dados())).toEqual(NEGADO)
    expect(await deleteMinistry(louvor.id)).toEqual(NEGADO)
  })
})

describe("secretaria de filial", () => {
  let leste: string
  let daLeste: ChurchUser

  beforeAll(async () => {
    leste = (await filialPorNome(igreja.id, "Congregação Leste")).id
    daLeste = await criarUsuario(igreja.id, "secretaria", { congregationId: leste })
    await logar(daLeste)
  })

  it("cria na filial dela, mas não altera os da igreja toda nem põe gente de fora", async () => {
    const r = await saveMinistry(undefined, dados({ nome: "Louvor Leste" }))
    expect(r.ok && r.data.congregacao).toBe("Congregação Leste")
    expect((await saveMinistry(louvor.id, dados({ nome: "Louvor" }))).ok).toBe(false)
    expect((await deleteMinistry(louvor.id)).ok).toBe(false)
    expect((await saveMinistry(undefined, dados({ nome: "Da sede", congregacao: "Congregação Sul" }))).ok).toBe(false)
    const [deFora] = await daFilial((await filialPorNome(igreja.id, "Congregação Sul")).id, 1)
    expect((await saveMinistry(undefined, dados({ nome: "Com gente de fora", voluntarios: [deFora.id] }))).ok).toBe(false)
  })

  it("não vê quem é de outra filial, e salvar não tira essas pessoas", async () => {
    const m = await db.ministry.findFirstOrThrow({ where: { churchId: igreja.id, nome: "Louvor Leste" } })
    const [deFora] = await daFilial((await filialPorNome(igreja.id, "Congregação Sul")).id, 1)
    const [daqui] = await daFilial(leste, 1)
    await db.ministryMember.create({ data: { ministryId: m.id, memberId: deFora.id, lider: true } })
    const visto = (await loadAppData({ church: igreja, user: daLeste })).ministries.find((x) => x.id === m.id)!
    expect(visto.pessoas).toEqual([])
    const r = await saveMinistry(m.id, dados({ nome: "Louvor Leste", voluntarios: [daqui.id] }))
    expect(r.ok && r.data.pessoas.map((p) => p.id)).toEqual([daqui.id])
    expect((await servem(m.id)).toSorted()).toEqual([deFora.id, daqui.id].toSorted())
  })

  it("não recebe os ministérios de outra filial", async () => {
    const sul = await filialPorNome(igreja.id, "Congregação Sul")
    await db.ministry.create({ data: { churchId: igreja.id, nome: "Louvor Sul", congregationId: sul.id } })
    const nomes = (await loadAppData({ church: igreja, user: daLeste })).ministries.map((m) => m.nome)
    expect(nomes).toContain("Louvor")
    expect(nomes).not.toContain("Louvor Sul")
  })
})

it("outra igreja não vê, não altera e não usa pessoas desta", async () => {
  const intrusa = await criarUsuario(outra.id, "secretaria")
  expect((await loadAppData({ church: outra, user: intrusa })).ministries.some((m) => m.id === louvor.id)).toBe(false)
  await logar(intrusa)
  expect((await saveMinistry(louvor.id, dados({ nome: "Roubo" }))).ok).toBe(false)
  expect((await deleteMinistry(louvor.id)).ok).toBe(false)
  expect((await saveMinistry(undefined, dados({ voluntarios: [louvor.lider] }))).ok).toBe(false)
})

it("a migração transforma as marcações antigas das fichas em ministérios, sem perder ninguém", async () => {
  const church = await db.church.create({ data: { nome: `${PREFIXO}Marcações antigas` } })
  const ficha = (nome: string, ministerios: string[]) => db.member.create({ data: { churchId: church.id, nome, ministerios } })
  await Promise.all([ficha("Ana", ["Louvor", "Mídia/Som"]), ficha("Beto", ["louvor ", "Louvor"]), ficha("Caio", ["Recepção", ""]), ficha("Duda", [])])
  const sql = readFileSync("prisma/migrations/20270102120000_ministerios/migration.sql", "utf8")
  const inserts = sql.match(/INSERT INTO[\s\S]*?;/g)!
  expect(inserts).toHaveLength(2)
  // Só nesta igreja: os outros testes rodam ao mesmo tempo no mesmo banco.
  for (const i of inserts) await db.$executeRawUnsafe(i.replaceAll('FROM "Member" m', `FROM (SELECT * FROM "Member" WHERE "churchId" = '${church.id}') m`))
  const ms = await db.ministry.findMany({ where: { churchId: church.id }, include: { members: { include: { member: true } } } })
  const quem = Object.fromEntries(ms.map((m) => [m.nome.toLowerCase(), m.members.map((x) => x.member.nome).toSorted()]))
  expect(quem).toEqual({ louvor: ["Ana", "Beto"], "mídia/som": ["Ana"], recepção: ["Caio"] })
})
