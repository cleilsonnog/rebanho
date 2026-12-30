import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"

import { createMember, importMembers, updateMember } from "@/lib/actions/members"
import { definirPlano } from "@/lib/actions/plataforma"
import { loadAppData } from "@/lib/data"
import { db } from "@/lib/db"
import type { Church } from "@/lib/generated/prisma/client"
import { planoDaIgreja } from "@/lib/limite"
import { contaLogada } from "@/lib/login"
import { situacaoPlano } from "@/lib/planos"

import { apagarIgrejasDeTeste, criarUsuario, logar, membro, PREFIXO } from "./helpers"

// Limite de membros ativos: passar do limite dá 30 dias; depois, só não entram novos ativos. Quem libera plano
// pago é o dono da plataforma.

vi.mock("@/lib/login", () => ({ contaLogada: vi.fn() }))

const DONO = `dono-planos-${process.env.GITHUB_RUN_ID ?? "local"}@plataforma.teste`
const DIA = 86_400_000
const ha = (dias: number) => new Date(Date.now() - dias * DIA)
const RECUSA = { ok: false, error: expect.stringContaining("O plano Semente vai até 100 membros ativos") }

let church: Church
const recarregar = async () => (church = await db.church.findUniqueOrThrow({ where: { id: church.id } }))
const mudar = (data: Parameters<typeof db.church.update>[0]["data"]) => db.church.update({ where: { id: church.id }, data })

/** Deixa a igreja com exatamente `n` membros ativos. */
async function comAtivos(n: number) {
  await db.member.deleteMany({ where: { churchId: church.id } })
  await db.member.createMany({
    data: Array.from({ length: n }, (_, i) => ({
      churchId: church.id, nome: `Pessoa ${i}`, sexo: "M" as const, nascimento: new Date("1990-01-01"),
      estadoCivil: "solteiro" as const, status: "ativo" as const, membroDesde: new Date("2020-01-01"),
    })),
  })
}

beforeAll(async () => {
  await apagarIgrejasDeTeste()
  vi.stubEnv("PLATFORM_ADMIN_EMAILS", DONO)
  church = await db.church.create({ data: { nome: `${PREFIXO}Planos`, congregations: { create: { nome: "Sede" } } } })
})

beforeEach(async () => {
  await mudar({ plano: "semente", planoAte: null, limiteDesde: null })
})

/** A sessão carrega a igreja do banco: entrar de novo depois de mudar o plano. */
const entrar = async (papel: "admin" | "secretaria" | "tesouraria" | "lider" | "pastor") => logar(await criarUsuario(church.id, papel))

afterAll(async () => {
  await db.platformLog.deleteMany({ where: { churchId: church.id } })
  vi.unstubAllEnvs()
  await apagarIgrejasDeTeste()
})

describe("regra", () => {
  it("pago vencido vale como Semente; sem prazo continua valendo", () => {
    expect(situacaoPlano({ plano: "broto", ate: ha(1).toISOString(), ativos: 150 })).toMatchObject({ plano: { id: "semente" }, excedeu: true })
    expect(situacaoPlano({ plano: "broto", ativos: 150 })).toMatchObject({ plano: { id: "broto" }, excedeu: false })
    expect(situacaoPlano({ plano: "semente", ativos: 10 }).renovar).toBeNull()
    expect(situacaoPlano({ plano: "broto", ativos: 10 }).renovar).toBeNull()
    expect(situacaoPlano({ plano: "floresta", ativos: 50_000, limiteDesde: ha(90).toISOString() }).cabem(1000)).toBe(true)
  })
})

describe("aviso de vencimento", () => {
  const em = (dias: number) => situacaoPlano({ plano: "broto", ate: new Date(Date.UTC(2027, 0, 10) + dias * DIA).toISOString(), ativos: 10 }, new Date(Date.UTC(2027, 0, 10))).renovar

  it("começa 7 dias antes e continua depois de vencer", () => {
    expect(em(8)).toBeNull()
    expect(em(7)).toMatchObject({ dias: 7, vencido: false, plano: { id: "broto" } })
    expect(em(0.5)).toMatchObject({ dias: 1, vencido: false })
    expect(em(0)).toMatchObject({ vencido: true })
    expect(em(-40)).toMatchObject({ dias: -40, vencido: true, plano: { id: "broto" } })
  })
})

describe("limite no servidor", () => {
  it("dentro do limite e nos 30 dias, cadastra; o prazo começa quando passa de 100", async () => {
    await comAtivos(100)
    expect((await planoDaIgreja(await recarregar())).limiteDesde).toBeUndefined()
    await entrar("secretaria")
    expect((await createMember(membro())).ok).toBe(true)
    expect((await planoDaIgreja(await recarregar())).limiteDesde).toBeDefined()
    await mudar({ limiteDesde: ha(29) })
    await entrar("secretaria")
    expect((await createMember(membro())).ok).toBe(true)
  })

  it("depois dos 30 dias, recusa cadastrar, importar e reativar; o resto continua", async () => {
    await comAtivos(101)
    const afastado = await db.member.create({
      data: { churchId: church.id, nome: "Afastado", sexo: "M", nascimento: new Date("1990-01-01"), estadoCivil: "solteiro", status: "afastado", membroDesde: new Date("2020-01-01") },
    })
    await mudar({ limiteDesde: ha(31) })
    await entrar("secretaria")
    expect(await createMember(membro())).toEqual(RECUSA)
    expect(await importMembers([membro(), membro({ status: "visitante" })])).toEqual(RECUSA)
    expect(await updateMember(afastado.id, membro())).toEqual(RECUSA)
    expect(await db.member.count({ where: { churchId: church.id } })).toBe(102)

    expect((await createMember(membro({ status: "visitante" }))).ok).toBe(true)
    const ativo = await db.member.findFirstOrThrow({ where: { churchId: church.id, status: "ativo" } })
    expect((await updateMember(ativo.id, membro({ nome: "Nome Corrigido" }))).ok).toBe(true)
  })

  it("tirar uma pessoa e pôr outra não recomeça os 30 dias; com folga de verdade, zera", async () => {
    await comAtivos(100)
    await mudar({ limiteDesde: ha(31) })
    await entrar("secretaria")
    expect(await createMember(membro())).toEqual(RECUSA)
    await comAtivos(90)
    expect((await planoDaIgreja(await recarregar())).limiteDesde).toBeUndefined()
    expect((await recarregar()).limiteDesde).toBeNull()
  })
})

describe("liberar plano", () => {
  const dono = (email: string) => vi.mocked(contaLogada).mockResolvedValue({ userId: `clerk-${email}`, nome: "X", emails: [email] })

  it("só o dono; libera na hora, renova somando e fica registrado", async () => {
    await comAtivos(101)
    await mudar({ limiteDesde: ha(31) })
    dono("intruso@x.teste")
    expect(await definirPlano({ churchId: church.id, plano: "floresta", meses: 0 })).toEqual({ ok: false, error: "Só o dono da plataforma pode fazer isso." })
    expect((await recarregar()).plano).toBe("semente")

    dono(DONO)
    expect((await definirPlano({ churchId: church.id, plano: "broto", meses: 1 })).ok).toBe(true)
    const primeira = await recarregar()
    expect(primeira).toMatchObject({ plano: "broto", limiteDesde: null })
    await entrar("secretaria")
    expect((await createMember(membro())).ok).toBe(true)

    expect((await definirPlano({ churchId: church.id, plano: "broto", meses: 12 })).ok).toBe(true)
    const dias = ((await recarregar()).planoAte!.getTime() - primeira.planoAte!.getTime()) / DIA
    expect(dias).toBeGreaterThan(363)
    expect((await definirPlano({ churchId: church.id, plano: "floresta", meses: 0 })).ok).toBe(true)
    expect(await recarregar()).toMatchObject({ plano: "floresta", planoAte: null })
    const log = await db.platformLog.findMany({ where: { churchId: church.id }, orderBy: { createdAt: "asc" } })
    expect(log.map((l) => l.acao)).toEqual([expect.stringMatching(/^Plano Broto até \d/), expect.stringMatching(/^Plano Broto até \d/), "Plano Floresta sem prazo"])
  })
})

describe("o que cada função recebe", () => {
  it("plano para quem cadastra; Pix de apoio para admin, pastor e tesouraria, e só com a chave", async () => {
    const dados = async (papel: Parameters<typeof entrar>[0]) => loadAppData(await entrar(papel))
    expect((await dados("admin")).pixApoio).toBeUndefined()
    vi.stubEnv("PIX_APOIO", "chave-de-teste")
    for (const papel of ["admin", "pastor", "tesouraria"] as const) expect((await dados(papel)).pixApoio).toBe("chave-de-teste")
    for (const papel of ["secretaria", "lider"] as const) expect((await dados(papel)).pixApoio).toBeUndefined()
    expect((await dados("secretaria")).plano).toBeDefined()
    for (const papel of ["tesouraria", "lider"] as const) expect((await dados(papel)).plano).toBeUndefined()
  })
})
