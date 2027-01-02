import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"

import { saveEscala, updateEscalado } from "@/lib/actions/escalas"
import { contarEscalados, deleteEvent, updateEvent } from "@/lib/actions/events"
import { responderEscala } from "@/lib/actions/portal-member"
import { loadAppData } from "@/lib/data"
import { db } from "@/lib/db"
import { avisoEscala, escalasDoMes, participacao, textoDaEscala } from "@/lib/escalas"
import { hojeISO } from "@/lib/format"
import type { Church, ChurchUser } from "@/lib/generated/prisma/client"
import { contaLogada } from "@/lib/login"
import { carregarPortal } from "@/lib/portal"
import type { Assignment, ChurchEvent, Ministry } from "@/lib/types"

import { apagarIgrejasDeTeste, criarIgreja, criarUsuario, filialPorNome, logar } from "./helpers"

// Escalas: quem monta, quem vê, a resposta pelo portal e o que acontece quando o evento muda.

vi.mock("@/lib/login", () => ({ contaLogada: vi.fn() }))
const marca = `${process.env.GITHUB_RUN_ID ?? "local"}-${Date.now()}`
const email = (nome: string) => `${nome}-${marca}@escala.teste`
const entrarComo = (mail: string) => vi.mocked(contaLogada).mockResolvedValue({ userId: `user-${mail}`, nome: "Membro", emails: [mail] })

const NEGADO = { ok: false, error: "Sua função não permite fazer isso." }
const dia = (n: number) => new Date(Date.parse(`${hojeISO()}T00:00:00Z`) + n * 86_400_000)

let igreja: Church
let outra: Church
let secretaria: ChurchUser
let lider: ChurchUser
let louvor: { id: string; pessoas: string[] }
let recepcao: { id: string; pessoas: string[] }
let evento: string

const criarEvento = async (dias = 10, hora = "19:00", churchId = igreja.id) =>
  (await db.event.create({ data: { churchId, titulo: "Culto", data: dia(dias), hora, local: "Sede", tipo: "culto" } })).id
const p = (membroId: string, funcao = "Voz", observacao = "") => ({ membroId, funcao, observacao })
const escalar = async (pessoas: ReturnType<typeof p>[], eventoId = evento, ministerioId = louvor.id) => {
  const r = await saveEscala({ eventoId, ministerioId, pessoas })
  if (!r.ok) throw new Error(r.error)
  return r.data
}
const ministerio = async (nome: string) => {
  const m = await db.ministry.findFirstOrThrow({ where: { churchId: igreja.id, nome }, include: { members: { orderBy: { memberId: "asc" } } } })
  return { id: m.id, pessoas: m.members.map((x) => x.memberId), lider: m.members.find((x) => x.lider)!.memberId }
}

beforeAll(async () => {
  await apagarIgrejasDeTeste()
  ;[igreja, outra] = await Promise.all([criarIgreja("Escalas"), criarIgreja("Escalas outra")])
  secretaria = await criarUsuario(igreja.id, "secretaria")
  const l = await ministerio("Louvor")
  louvor = l
  recepcao = await ministerio("Recepção")
  lider = await criarUsuario(igreja.id, "lider", { memberId: l.lider })
  // Quem lidera o Louvor não lidera a Recepção neste teste.
  await db.ministryMember.updateMany({ where: { ministryId: recepcao.id, memberId: l.lider }, data: { lider: false } })
})

beforeEach(async () => {
  evento = await criarEvento()
  await logar(secretaria)
})

afterAll(apagarIgrejasDeTeste)

describe("montar a escala", () => {
  it("salva e troca; quem continua mantém a resposta", async () => {
    const [a, b, c] = louvor.pessoas
    const { escala } = await escalar([p(a), p(a), p(b, "Violão")])
    expect(escala).toHaveLength(2)
    await updateEscalado({ id: escala.find((x) => x.membroId === a)!.id, status: "confirmado", avisado: true })
    const nova = (await escalar([p(a, "Voz", "Chegar às 18h"), p(c, "Violão")])).escala
    expect(nova.find((x) => x.membroId === a)).toMatchObject({ status: "confirmado", avisadoEm: hojeISO(), observacao: "Chegar às 18h" })
    expect(nova.find((x) => x.membroId === c)).toMatchObject({ status: "pendente", avisadoEm: undefined })
    expect(nova.some((x) => x.membroId === b)).toBe(false)
  })

  it("só entra quem serve no ministério", async () => {
    const deFora = await db.member.findFirstOrThrow({ where: { churchId: igreja.id, ministries: { none: { ministryId: louvor.id } } } })
    const deOutra = await db.member.findFirstOrThrow({ where: { churchId: outra.id } })
    for (const id of [deFora.id, deOutra.id]) expect((await saveEscala({ eventoId: evento, ministerioId: louvor.id, pessoas: [p(id)] })).ok).toBe(false)
    expect(await db.assignment.count({ where: { eventId: evento } })).toBe(0)
  })

  it("avisa, sem impedir, quem já serve em outro ministério no mesmo dia", async () => {
    const a = louvor.pessoas[0]
    await db.ministryMember.upsert({ where: { ministryId_memberId: { ministryId: recepcao.id, memberId: a } }, create: { ministryId: recepcao.id, memberId: a }, update: {} })
    const longe = await criarEvento(40)
    await escalar([p(a, "Porta")], longe, recepcao.id)
    const outroDia = await criarEvento(41)
    expect((await escalar([p(a)], outroDia)).jaServem).toEqual([])
    const mesmoDia = await criarEvento(40, "09:00")
    expect((await escalar([p(a)], mesmoDia)).jaServem).toHaveLength(1)
  })
})

describe("quem pode", () => {
  it("o líder só escala e vê o ministério dele", async () => {
    const { escala } = await escalar([p(recepcao.pessoas[0], "Porta")], evento, recepcao.id)
    await logar(lider)
    expect((await escalar([p(louvor.pessoas[1])])).escala).toHaveLength(1)
    expect((await saveEscala({ eventoId: evento, ministerioId: recepcao.id, pessoas: [] })).ok).toBe(false)
    expect((await updateEscalado({ id: escala[0].id, status: "recusado" })).ok).toBe(false)
    const d = await loadAppData({ church: igreja, user: lider })
    expect(d.assignments.length).toBeGreaterThan(0)
    expect(d.assignments.every((a) => a.ministerioId === louvor.id)).toBe(true)
  })

  it("o pastor acompanha mas não altera; tesouraria sem ministério não vê", async () => {
    await escalar([p(louvor.pessoas[0])])
    const pastor = await criarUsuario(igreja.id, "pastor")
    await logar(pastor)
    expect((await loadAppData({ church: igreja, user: pastor })).assignments.some((a) => a.eventoId === evento)).toBe(true)
    expect(await saveEscala({ eventoId: evento, ministerioId: louvor.id, pessoas: [] })).toEqual(NEGADO)
    const tesouraria = await criarUsuario(igreja.id, "tesouraria")
    await logar(tesouraria)
    expect((await loadAppData({ church: igreja, user: tesouraria })).assignments).toEqual([])
    expect((await saveEscala({ eventoId: evento, ministerioId: louvor.id, pessoas: [] })).ok).toBe(false)
    expect(await db.assignment.count({ where: { eventId: evento } })).toBe(1)
  })

  it("outra igreja não vê nem altera, e não usa evento daqui", async () => {
    const { escala } = await escalar([p(louvor.pessoas[0])])
    const intruso = await criarUsuario(outra.id, "admin")
    await logar(intruso)
    expect((await loadAppData({ church: outra, user: intruso })).assignments.some((a) => a.id === escala[0].id)).toBe(false)
    expect((await updateEscalado({ id: escala[0].id, status: "recusado" })).ok).toBe(false)
    expect((await saveEscala({ eventoId: evento, ministerioId: louvor.id, pessoas: [] })).ok).toBe(false)
    const delaMesma = await db.ministry.findFirstOrThrow({ where: { churchId: outra.id } })
    expect((await saveEscala({ eventoId: evento, ministerioId: delaMesma.id, pessoas: [] })).ok).toBe(false)
    expect(await db.assignment.findUnique({ where: { id: escala[0].id } })).toMatchObject({ status: "pendente" })
  })

  it("a secretaria de uma filial só escala nos ministérios dela e vê só as pessoas dela", async () => {
    await escalar(louvor.pessoas.map((x) => p(x)))
    const leste = await filialPorNome(igreja.id, "Congregação Leste")
    const daLeste = await criarUsuario(igreja.id, "secretaria", { congregationId: leste.id })
    await logar(daLeste)
    expect((await saveEscala({ eventoId: evento, ministerioId: louvor.id, pessoas: [] })).ok).toBe(false)
    const vistos = (await loadAppData({ church: igreja, user: daLeste })).assignments
    const deFora = await db.member.count({ where: { id: { in: vistos.map((a) => a.membroId) }, congregationId: { not: leste.id } } })
    expect(deFora).toBe(0)
    const m = await db.ministry.create({ data: { churchId: igreja.id, nome: "Som Leste", congregationId: leste.id } })
    const daqui = await db.member.findFirstOrThrow({ where: { churchId: igreja.id, congregationId: leste.id } })
    await db.ministryMember.create({ data: { ministryId: m.id, memberId: daqui.id } })
    expect((await escalar([p(daqui.id, "")], evento, m.id)).escala).toHaveLength(1)
  })
})

describe("portal", () => {
  const resposta = (membroId: string, escalaId: string, status: "confirmado" | "recusado", motivo = "") => responderEscala({ membroId, escalaId, status, motivo })

  it("a pessoa vê a escala e quem serve com ela, só nome e função, e responde", async () => {
    const [a, b, c] = louvor.pessoas
    const { escala } = await escalar([p(a), p(b, "Violão"), p(c, "")])
    const minha = escala.find((x) => x.membroId === a)!
    await updateEscalado({ id: escala.find((x) => x.membroId === c)!.id, status: "recusado" })
    await db.member.update({ where: { id: a }, data: { email: email("a"), portal: true, familyId: null } })
    entrarComo(email("a"))

    const vista = (await carregarPortal(igreja.id, a)).escalas.find((x) => x.id === minha.id)!
    expect(vista).toMatchObject({ ministerio: "Louvor", funcao: "Voz", status: "pendente" })
    expect(vista.equipe).toEqual([{ nome: expect.any(String), funcao: "Violão" }])

    expect((await resposta(a, minha.id, "recusado", "Viagem")).ok).toBe(true)
    expect(await db.assignment.findUnique({ where: { id: minha.id } })).toMatchObject({ status: "recusado", motivo: "Viagem" })
    expect((await resposta(a, minha.id, "confirmado", "sobra")).ok).toBe(true)
    expect(await db.assignment.findUnique({ where: { id: minha.id } })).toMatchObject({ status: "confirmado", motivo: "" })
  })

  it("não responde a escala de outra pessoa, nem a que já passou", async () => {
    const [a, b] = louvor.pessoas
    await db.member.update({ where: { id: a }, data: { email: email("a"), portal: true, familyId: null } })
    entrarComo(email("a"))
    const { escala } = await escalar([p(b)])
    expect((await resposta(a, escala[0].id, "recusado")).ok).toBe(false)
    expect((await resposta(b, escala[0].id, "recusado")).ok).toBe(false)
    const passado = await criarEvento(-1)
    const velha = (await escalar([p(a)], passado)).escala[0]
    expect((await resposta(a, velha.id, "recusado")).ok).toBe(false)
    expect(await db.assignment.count({ where: { id: { in: [escala[0].id, velha.id] }, status: "pendente" } })).toBe(2)
  })
})

describe("quando o evento muda", () => {
  it("mudar o dia ou a hora pede nova resposta; mudar só o nome, não", async () => {
    const { escala } = await escalar([p(louvor.pessoas[0])])
    const { id } = escala[0]
    await updateEscalado({ id, status: "confirmado", avisado: true })
    const campos = { titulo: "Santa Ceia", data: dia(10).toISOString().slice(0, 10), hora: "19:00", local: "Sede", tipo: "culto" as const, descricao: "" }
    expect((await updateEvent(evento, campos)).ok).toBe(true)
    expect(await db.assignment.findUnique({ where: { id } })).toMatchObject({ status: "confirmado" })
    expect((await updateEvent(evento, { ...campos, hora: "18:00" })).ok).toBe(true)
    expect(await db.assignment.findUnique({ where: { id } })).toMatchObject({ status: "pendente", avisadoEm: null })
  })

  it("conta quantas pessoas estão escaladas antes de excluir, mesmo para o líder que não vê todas", async () => {
    const [a, b] = louvor.pessoas
    await escalar([p(a), p(a, "Violão"), p(b)])
    await escalar([p(recepcao.pessoas.find((x) => x !== a && x !== b)!, "Porta")], evento, recepcao.id)
    await logar(lider)
    expect(await contarEscalados(evento)).toEqual({ ok: true, data: 3 })
    expect((await deleteEvent(evento)).ok).toBe(true)
    expect(await db.assignment.count({ where: { eventId: evento } })).toBe(0)
  })
})

describe("textos e relatório", () => {
  const ev = { id: "e1", titulo: "Culto", data: "2027-01-10", hora: "19:00", local: "Sede", tipo: "culto" } as ChurchEvent
  const pessoa = (id: string, nome: string) => ({ id, nome, telefone: "", lider: false })
  const m: Ministry = { id: "m1", nome: "Louvor", descricao: "", funcoes: ["Voz", "Violão"], congregacao: "", pessoas: [pessoa("1", "Ana Lima"), pessoa("2", "Beto"), pessoa("3", "Caio")] }
  const a = (membroId: string, nome: string, funcao: string, status: Assignment["status"] = "pendente") =>
    ({ id: membroId + funcao, eventoId: "e1", ministerioId: "m1", membroId, nome, telefone: "", portal: false, funcao, observacao: "", status, motivo: "" }) as Assignment
  const lista = [a("2", "Beto", "Violão"), a("1", "Ana Lima", "Voz"), a("1", "Ana Lima", "Violão"), a("3", "Caio", "Voz", "recusado")]

  it("mensagem do WhatsApp, com e sem o link do portal", () => {
    const base = "Olá, Ana! Aqui é da Igreja Teste. Você está na escala de Louvor (Voz): Culto, dia 10/01/2027 (domingo), às 19:00."
    expect(avisoEscala(lista[1], ev, "Louvor", "Igreja Teste")).toBe(`${base} Você pode confirmar, por favor?`)
    expect(avisoEscala(lista[1], ev, "Louvor", "Igreja Teste", "https://x/i/1")).toBe(`${base} Responda se pode servir em https://x/i/1`)
  })

  it("o texto do mês segue a ordem das funções e deixa de fora quem não pode", () => {
    expect(textoDaEscala("Escala", escalasDoMes([ev], [m], lista))).toBe("*Escala*\n\n*Domingo, 10/01 às 19:00 · Culto*\nVoz: Ana Lima\nViolão: Ana Lima, Beto")
  })

  it("o relatório conta o evento uma vez por pessoa e inclui quem não serviu", () => {
    expect(participacao(m, [ev], lista, "2027-01-01", "2027-01-31").map((x) => [x.nome, x.vezes, x.recusas])).toEqual([["Ana Lima", 1, 0], ["Beto", 1, 0], ["Caio", 0, 1]])
    expect(participacao(m, [ev], lista, "2027-02-01", "2027-02-28").every((x) => x.vezes === 0)).toBe(true)
  })
})
