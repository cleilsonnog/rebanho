import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import { criarIgreja as cadastrar } from "@/lib/actions/igreja"
import { requestCorrection } from "@/lib/actions/portal-member"
import { aceitarTermos } from "@/lib/actions/termos"
import { db } from "@/lib/db"
import { contaLogada } from "@/lib/login"
import { aceitouTermos } from "@/lib/termos"
import { VERSAO_TERMOS } from "@/lib/termos-versao"

// Aceite dos Termos: sem ele, nem o painel (getSession), nem o portal, nem o cadastro de igreja funcionam.

vi.unmock("@/lib/termos")
vi.unmock("@/lib/church")
vi.mock("@/lib/login", () => ({ contaLogada: vi.fn() }))
const logado = vi.hoisted(() => ({ userId: "" }))
vi.mock("@clerk/nextjs/server", () => ({ auth: async () => logado }))
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined, set: () => {} }), headers: async () => new Headers() }))
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT ${url}`)
  },
}))

const marca = `termos-${process.env.GITHUB_RUN_ID ?? "local"}-${Date.now()}`
let n = 0
let conta: string
const form = (campos: Record<string, string>) => {
  const f = new FormData()
  for (const [k, v] of Object.entries(campos)) f.set(k, v)
  return f
}

beforeEach(() => {
  conta = `${marca}-${++n}`
  logado.userId = conta
  vi.mocked(contaLogada).mockResolvedValue({ userId: conta, nome: "Teste", emails: [`${conta}@Termos.teste`] })
})

afterAll(() => db.termsAcceptance.deleteMany({ where: { clerkUserId: { startsWith: marca } } }))

describe("aceite dos Termos", () => {
  it("sem marcar a caixa, não guarda nada", async () => {
    expect(await aceitarTermos(undefined, form({ para: "app" }))).toEqual({ error: "Marque a caixa para continuar." })
    expect(await aceitouTermos(conta)).toBe(false)
  })

  it("marcado, guarda versão, e-mail e data; repetir mantém a primeira data", async () => {
    await expect(aceitarTermos(undefined, form({ aceito: "on", para: "membro" }))).rejects.toThrow("REDIRECT /membro")
    expect(await aceitouTermos(conta)).toBe(true)
    const [aceite] = await db.termsAcceptance.findMany({ where: { clerkUserId: conta } })
    expect(aceite).toMatchObject({ versao: VERSAO_TERMOS, email: `${conta}@termos.teste` })
    await expect(aceitarTermos(undefined, form({ aceito: "on" }))).rejects.toThrow("REDIRECT /app")
    expect(await db.termsAcceptance.findMany({ where: { clerkUserId: conta } })).toEqual([aceite])
  })

  it("só volta para o painel ou o portal, nunca para um endereço de fora", async () => {
    await expect(aceitarTermos(undefined, form({ aceito: "on", para: "https://golpe.example" }))).rejects.toThrow(/REDIRECT \/app$/)
  })

  it("quem aceitou uma versão antiga precisa aceitar a atual", async () => {
    await db.termsAcceptance.create({ data: { clerkUserId: conta, versao: "2020-01-01", email: "" } })
    expect(await aceitouTermos(conta)).toBe(false)
  })

  it("sem o aceite, o servidor recusa o painel, o portal e o cadastro de igreja", async () => {
    const { SemAceite, getSession } = await import("@/lib/church")
    await expect(getSession()).rejects.toBeInstanceOf(SemAceite)
    const erro = expect.stringContaining("Falta aceitar os Termos")
    expect(await requestCorrection({ membroId: "x" } as never)).toMatchObject({ ok: false, error: erro })
    expect(await cadastrar(undefined, form({ nome: `TESTE ${marca}` }))).toMatchObject({ error: erro })
    expect(await db.church.count({ where: { nome: `TESTE ${marca}` } })).toBe(0)
  })

  it("com o aceite, a sessão segue (e pede a igreja, que esta conta não tem)", async () => {
    await db.termsAcceptance.create({ data: { clerkUserId: conta, versao: VERSAO_TERMOS, email: "" } })
    const { SemIgreja, getSession } = await import("@/lib/church")
    await expect(getSession()).rejects.toBeInstanceOf(SemIgreja)
  })
})
