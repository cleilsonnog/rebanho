import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"

import { GET as entrada } from "@/app/i/[id]/route"
import { criarIgreja as cadastrar } from "@/lib/actions/igreja"
import { COOKIE_IGREJA } from "@/lib/church"
import { db } from "@/lib/db"
import type { Church } from "@/lib/generated/prisma/client"
import { COOKIE_MARCA, buscarMarca, marcaDoAparelho } from "@/lib/marca"

import { apagarIgrejasDeTeste, criarIgreja, PREFIXO } from "./helpers"

// Logo e nome da igreja antes do login (lib/marca.ts) e logo enviada já no cadastro da igreja.

const { pote, conta } = vi.hoisted(() => ({
  pote: new Map<string, string>(),
  conta: { userId: `clerk-marca-${Date.now()}`, nome: "Ana", emails: [`marca-${Date.now()}@equipe.teste`] },
}))
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (k: string) => (pote.has(k) ? { name: k, value: pote.get(k) } : undefined),
    set: (k: string, v: string) => void pote.set(k, v),
    delete: (k: string) => void pote.delete(k),
  }),
  headers: async () => new Headers(),
}))
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT ${url}`)
  },
}))
vi.mock("@/lib/login", () => ({ contaLogada: async () => conta }))

const abrir = (id: string, busca = "") => entrada(new Request(`http://localhost/i/${id}${busca}`), { params: Promise.resolve({ id }) })

let a: Church
beforeAll(async () => {
  await apagarIgrejasDeTeste()
  a = await criarIgreja("Marca A")
})
afterAll(apagarIgrejasDeTeste)
beforeEach(() => pote.clear())

describe("link de entrada da igreja (/i/[id])", () => {
  it("lembra a igreja no aparelho, sem escolher a igreja do painel", async () => {
    await expect(abrir(a.id)).rejects.toThrow(/^REDIRECT \/entrar$/)
    expect(await marcaDoAparelho()).toEqual({ nome: a.nome, logoUrl: undefined })
    expect(pote.has(COOKIE_IGREJA)).toBe(false)
  })

  it("só leva para destinos conhecidos", async () => {
    await expect(abrir(a.id, "?para=membro")).rejects.toThrow(/^REDIRECT \/membro$/)
    await expect(abrir(a.id, "?para=convite")).rejects.toThrow(/^REDIRECT \/entrar\?redirect_url=%2Figreja$/)
    await expect(abrir(a.id, "?para=https://golpe.com")).rejects.toThrow(/^REDIRECT \/entrar$/)
    await expect(abrir(a.id, "?para=constructor")).rejects.toThrow(/^REDIRECT \/entrar$/)
  })

  it("código que não existe esquece a igreja", async () => {
    pote.set(COOKIE_MARCA, a.id)
    await expect(abrir("nenhuma")).rejects.toThrow("REDIRECT")
    expect(await marcaDoAparelho()).toBeNull()
  })

  it("igreja bloqueada não aparece", async () => {
    const b = await criarIgreja("Marca bloqueada")
    await db.church.update({ where: { id: b.id }, data: { bloqueada: true } })
    expect(await buscarMarca(b.id)).toBeNull()
  })
})

describe("logo no cadastro da igreja", () => {
  const form = (nome: string, logo?: File) => {
    const f = new FormData()
    f.set("nome", PREFIXO + nome)
    if (logo) f.set("logo", logo)
    return f
  }

  it("guarda a logo e já lembra a igreja", async () => {
    const png = new File([new Uint8Array([137, 80, 78, 71])], "logo.png", { type: "image/png" })
    await expect(cadastrar(undefined, form("Marca com logo", png))).rejects.toThrow(/^REDIRECT \/app$/)
    const c = await db.church.findFirstOrThrow({ where: { nome: `${PREFIXO}Marca com logo` }, include: { logo: true } })
    expect(c.logo?.tipo).toBe("image/png")
    expect(await marcaDoAparelho()).toEqual({ nome: c.nome, logoUrl: expect.stringContaining(`/logo/${c.id}?v=`) })
  })

  it("imagem inválida é recusada sem criar a igreja", async () => {
    const svg = new File(["<svg/>"], "x.svg", { type: "image/svg+xml" })
    expect(await cadastrar(undefined, form("Marca svg", svg))).toEqual({ error: "Use uma imagem PNG, JPG ou WebP" })
    expect(await db.church.count({ where: { nome: `${PREFIXO}Marca svg` } })).toBe(0)
  })
})
