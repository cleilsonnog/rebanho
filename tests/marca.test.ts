import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"

import { GET as manifestPainel } from "@/app/app/manifest.webmanifest/route"
import { GET as entrada } from "@/app/i/[id]/route"
import { GET as icone } from "@/app/membro/icone/[tamanho]/route"
import { GET as manifest } from "@/app/membro/manifest.webmanifest/route"
import { criarIgreja as cadastrar } from "@/lib/actions/igreja"
import { COOKIE_IGREJA } from "@/lib/church"
import { db } from "@/lib/db"
import type { Church } from "@/lib/generated/prisma/client"
import { gravarLogo } from "@/lib/logo"
import { COOKIE_MARCA, buscarMarca, marcaDoAparelho, metadadosDoApp } from "@/lib/marca"

import nextConfig from "../next.config"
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
const { avisarDono } = vi.hoisted(() => ({ avisarDono: vi.fn() }))
vi.mock("@/lib/telegram", () => ({ avisarDono }))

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

  it("a miniatura do WhatsApp leva o nome e a logo da igreja; pessoas continuam indo para o login", async () => {
    const c = await criarIgreja('Marca "zap" <b>')
    await db.church.update({ where: { id: c.id }, data: { logoUrl: `/logo/${c.id}?v=123` } })
    const pedir = (agente: string) =>
      entrada(
        new Request(`http://localhost/i/${c.id}?para=membro`, {
          headers: { "user-agent": agente, host: "igreja.teste", "x-forwarded-proto": "https" },
        }),
        { params: Promise.resolve({ id: c.id }) }
      )
    const html = await (await pedir("WhatsApp/2.24.1 A")).text()
    expect(html).toContain("&#34;zap&#34; &#60;b&#62;")
    expect(html).not.toContain("<b>")
    expect(html).toContain(`content="https://igreja.teste/membro/icone/512?igreja=${c.id}&amp;v=123"`)
    await expect(pedir("Mozilla/5.0 (Linux; Android 14) Chrome/143.0 Mobile")).rejects.toThrow(/^REDIRECT \/membro$/)
    // Igreja bloqueada: nem para a miniatura.
    await db.church.update({ where: { id: c.id }, data: { bloqueada: true } })
    await expect(pedir("WhatsApp/2.24.1 A")).rejects.toThrow(/^REDIRECT/)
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
    expect(avisarDono).toHaveBeenCalledExactlyOnceWith(expect.stringContaining(c.nome))
    expect(await marcaDoAparelho()).toEqual({ nome: c.nome, logoUrl: expect.stringContaining(`/logo/${c.id}?v=`) })
  })

  it("o WhatsApp é opcional: guarda se vier, recusa se estiver errado", async () => {
    const comTelefone = (nome: string, telefone: string) => {
      const f = form(nome)
      f.set("telefone", telefone)
      return f
    }
    expect(await cadastrar(undefined, comTelefone("Marca zap ruim", "123"))).toEqual({ error: "Telefone inválido. Use DDD + número", campo: "telefone" })
    expect(await db.church.count({ where: { nome: `${PREFIXO}Marca zap ruim` } })).toBe(0)
    await expect(cadastrar(undefined, comTelefone("Marca zap", "(62) 99999-0000"))).rejects.toThrow(/^REDIRECT \/app$/)
    expect(await db.church.findFirstOrThrow({ where: { nome: `${PREFIXO}Marca zap` } })).toMatchObject({ telefone: "(62) 99999-0000" })
  })

  it("imagem inválida é recusada sem criar a igreja", async () => {
    const svg = new File(["<svg/>"], "x.svg", { type: "image/svg+xml" })
    expect(await cadastrar(undefined, form("Marca svg", svg))).toEqual({ error: "Use uma imagem PNG, JPG ou WebP" })
    expect(avisarDono).not.toHaveBeenCalled()
    expect(await db.church.count({ where: { nome: `${PREFIXO}Marca svg` } })).toBe(0)
  })
})

describe("portal instalado no celular", () => {
  // PNG de 1x1 válido.
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64")
  const lerManifest = async (igreja = "") => (await manifest(new Request(`http://localhost/membro/manifest.webmanifest${igreja && `?igreja=${igreja}`}`))).json()
  const lerIcone = async (caminho: string) => {
    const url = new URL(caminho, "http://localhost")
    const r = await icone(new Request(url), { params: Promise.resolve({ tamanho: url.pathname.split("/").pop()! }) })
    return { status: r.status, bytes: Buffer.from(await r.arrayBuffer()) }
  }

  it("usa o nome e a logo da igreja; sem logo, bloqueada ou desconhecida, a marca do Cada Ovelha", async () => {
    const c = await criarIgreja("Marca celular")
    const padrao = await lerIcone("/membro/icone/192")
    expect((await lerManifest(c.id)).name).toBe(c.nome)
    expect((await lerManifest(c.id)).icons[0].src).toBe("/membro/icone/192")

    await gravarLogo(c.id, new File([png], "logo.png", { type: "image/png" }))
    const m = await lerManifest(c.id)
    expect(m).toMatchObject({ id: "/membro", start_url: "/membro", name: c.nome })
    const comLogo = await lerIcone(m.icons[0].src)
    expect(comLogo.status).toBe(200)
    expect(comLogo.bytes.equals(padrao.bytes)).toBe(false)

    await db.church.update({ where: { id: c.id }, data: { bloqueada: true } })
    expect((await lerManifest(c.id)).name).toBe("Portal do membro · Cada Ovelha")
    expect((await lerIcone(m.icons[0].src)).bytes.equals(padrao.bytes)).toBe(true)
    expect((await lerManifest()).name).toBe("Portal do membro · Cada Ovelha")
  })

  it("o painel da equipe também instala com o nome e a logo da igreja", async () => {
    const c = await criarIgreja("Marca painel")
    await gravarLogo(c.id, new File([png], "logo.png", { type: "image/png" }))
    const { metadata } = await metadadosDoApp("app", c.id)
    expect(metadata.appleWebApp.title).toBe(c.nome)
    expect(metadata.icons.apple.url).toContain(`igreja=${c.id}`)
    const m = await (await manifestPainel(new Request(`http://localhost${metadata.manifest}`))).json()
    expect(m).toMatchObject({ id: "/app", start_url: "/app", scope: "/app", name: c.nome })
    expect(m.icons[0].src).toContain(`igreja=${c.id}`)

    // Antes do login vale a igreja lembrada no aparelho; sem ela, a marca do Cada Ovelha.
    expect((await metadadosDoApp("app")).metadata.appleWebApp.title).toBe("Cada Ovelha")
    pote.set(COOKIE_MARCA, c.id)
    expect((await metadadosDoApp("app")).metadata).toEqual(metadata)
  })

  it("o manifest sai no <head> para os celulares (sem metadados no <body>)", () => {
    expect("Mozilla/5.0 (Linux; Android 14) Chrome/143.0 Mobile Safari/537.36").toMatch(nextConfig.htmlLimitedBots!)
  })

  it("logo ilegível não quebra o ícone", async () => {
    const c = await criarIgreja("Marca ilegivel")
    await gravarLogo(c.id, new File([new Uint8Array([1, 2, 3])], "logo.png", { type: "image/png" }))
    expect((await lerIcone(`/membro/icone/512?igreja=${c.id}`)).status).toBe(200)
    expect((await lerIcone("/membro/icone/999")).status).toBe(404)
  })
})
