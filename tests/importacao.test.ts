import { readFile } from "node:fs/promises"
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest"

import { importMembers, updateMember } from "@/lib/actions/members"
import { db } from "@/lib/db"
import { aniversariantesDaSemana, dataDeHoje, hojeISO } from "@/lib/format"
import type { Church } from "@/lib/generated/prisma/client"
import { acharCabecalho, detectarColunas, emLotes, lerData, lerTelefones, marcarRepetidos, montarPessoas, type Contexto } from "@/lib/importacao"
import { PlanilhaInvalida, lerPlanilha } from "@/lib/planilha"
import { CARGOS } from "@/lib/seed"

import { PREFIXO, apagarIgrejasDeTeste, criarUsuario, logar, membro } from "./helpers"

const ctx: Contexto = {
  congregacao: "Sede",
  permitidas: ["Sede", "Congregação Leste"],
  todas: ["Sede", "Congregação Leste", "Congregação Sul"],
  igreja: { cidade: "Goiânia", uf: "GO" },
  cargos: CARGOS,
  ddd: "62",
}
const reconhece = (l: string[][]) => acharCabecalho(l).reconhecido

async function abrir(arquivo: Blob, extra: Partial<Contexto> = {}, cadastro: Parameters<typeof marcarRepetidos>[1] = []) {
  const { linhas } = await lerPlanilha(arquivo, reconhece)
  const { linha } = acharCabecalho(linhas)
  return marcarRepetidos(montarPessoas(linhas, linha, detectarColunas(linhas[linha]), { ...ctx, ...extra }), cadastro)
}
const csv = (texto: string) => abrir(new Blob([texto]))
const arquivo = async (caminho: string) => new Blob([new Uint8Array(await readFile(caminho))])

afterEach(() => void vi.useRealTimers())

describe("planilha do Excel", () => {
  it("acha a aba e o cabeçalho, e lê a lista como ela costuma vir", async () => {
    const p = await abrir(await arquivo("tests/arquivos/lista.xlsx"))
    expect(p.map((x) => x.linha)).toEqual([3, 4, 6, 7, 8, 9, 10])
    expect(p[0]).toMatchObject({
      avisos: [],
      dados: {
        nome: "MARIA DA SILVA", nascimento: "1985-05-12", telefone: "(62) 99999-0000", sexo: "F", estadoCivil: "casado",
        endereco: { rua: "Rua T-30", numero: "120", bairro: "Setor Bueno", cidade: "Goiânia", uf: "GO", cep: "74230-100" },
        batizado: true, dataBatismo: "2004-08-20", status: "ativo",
      },
    })
    expect(p[1].dados).toMatchObject({ nome: "José Araújo", nascimento: "1958-07-03", telefone: "(62) 98888-0000", status: "afastado", batizado: true })
    expect(p[1].dados.endereco).toMatchObject({ rua: "Av. 85", numero: "12" })
  })

  it("não inventa o que falta e avisa o que não entendeu", async () => {
    const p = await abrir(await arquivo("tests/arquivos/lista.xlsx"))
    const semData = p[2].dados
    for (const k of ["nascimento", "sexo", "estadoCivil", "membroDesde", "dataBatismo"] as const) expect(semData[k]).toBeUndefined()
    expect(semData.endereco.cidade).toBe("")
    expect(semData.telefone).toBe("(62) 97777-0000")
    expect(p[3]).toMatchObject({ erro: undefined, dados: { telefone: "", sexo: undefined, nascimento: undefined } })
    expect(p[3].avisos).toHaveLength(3)
    expect(p[4].erro).toMatch(/Nome/)
    expect(p[5].erro).toMatch(/Falecido/)
    expect(p[6].repetido).toBe("Repete a linha 3")
  })

  it("a planilha modelo é toda reconhecida, e o exemplo dela não é importado", async () => {
    const { linhas } = await lerPlanilha(await arquivo("public/modelo-membros.xlsx"), reconhece)
    expect(Object.values(detectarColunas(linhas[0])).every((c) => c >= 0)).toBe(true)
    expect(linhas.slice(1).some((l) => l.some(Boolean))).toBe(false)
  })
})

describe("CSV", () => {
  it("lê acentos do Excel em português (Windows-1252) e de UTF-8", async () => {
    const texto = "Nome;Função\r\nJoão;Diácono\r\n"
    const latin = new Uint8Array([...texto].map((c) => c.charCodeAt(0)))
    for (const b of [new Blob([latin]), new Blob([texto]), new Blob(["\ufeff" + texto])]) {
      expect((await abrir(b))[0].dados).toMatchObject({ nome: "João", cargo: "Diácono" })
    }
  })

  it("aceita vírgula, aspas e texto com quebra de linha", async () => {
    const [p] = await csv('Nome,Endereço,Obs\n"Ana ""Nana"" Lima","Rua 1, 20","linha 1\nlinha 2"\n')
    expect(p.dados).toMatchObject({ nome: 'Ana "Nana" Lima', endereco: { rua: "Rua 1", numero: "20" }, observacoes: "linha 1\nlinha 2" })
  })

  it("congregação: usa a cadastrada, avisa a desconhecida e recusa a que a pessoa não cuida", async () => {
    const p = await csv("Nome;Congregação\nAna;leste\nBia;Norte\nCarla;Congregação Sul\nDora;\n")
    expect(p.map((x) => x.dados.congregacao)).toEqual(["Congregação Leste", "Sede", "Sede", "Sede"])
    expect(p[1].avisos[0]).toMatch(/Norte/)
    expect(p[2].erro).toMatch(/só cadastra na sua/)
  })

  it("recusa Excel antigo e PDF com explicação", async () => {
    await expect(abrir(new Blob([new Uint8Array([0xd0, 0xcf, 0x11, 0xe0])]))).rejects.toThrow(PlanilhaInvalida)
    await expect(abrir(new Blob(["%PDF-1.7"]))).rejects.toThrow(/PDF/)
    await expect(abrir(new Blob([new Uint8Array([0x50, 0x4b, 3, 4, 0, 0])]))).rejects.toThrow(PlanilhaInvalida)
  })
})

describe("valores", () => {
  it("datas", () => {
    vi.useFakeTimers({ now: new Date("2026-12-30T15:00:00Z"), toFake: ["Date"] })
    expect(["12/05/1985", "1-2-90", "05.03.26", "1985-05-12 00:00:00", "31179"].map(lerData)).toEqual(["1985-05-12", "1990-02-01", "2026-03-05", "1985-05-12", "1985-05-12"])
    expect(["31/02/1990", "12/05", "1985", "10/10/2085", "13/13/1990", "abc"].map(lerData)).toEqual(Array(6).fill(null))
  })

  it("telefones", () => {
    expect(lerTelefones("+55 (62) 99999-0000", "")).toEqual(["62999990000"])
    expect(lerTelefones("062 3333-4455", "")).toEqual(["6233334455"])
    expect(lerTelefones("99999-0000", "")).toEqual([])
    expect(lerTelefones("99999-0000", "11")).toEqual(["11999990000"])
  })

  it("o mesmo nome com nascimentos diferentes são duas pessoas", async () => {
    const texto = "Nome;Nascimento\nJosé Souza;01/01/1950\nJOSE SOUZA;02/02/1990\n"
    expect((await csv(texto)).map((p) => p.repetido)).toEqual([undefined, undefined])
    expect((await abrir(new Blob([texto]), {}, [{ nome: "José Souza" }]))[0].repetido).toBe("Já está no cadastro")
  })

  it("lotes de até 500 pessoas, sem perder ninguém", () => {
    expect(emLotes([])).toEqual([])
    expect(emLotes(Array.from({ length: 1201 }, () => membro())).map((l) => l.length)).toEqual([500, 500, 201])
    const longos = emLotes(Array.from({ length: 500 }, () => membro({ observacoes: "á".repeat(2000) })))
    expect(longos.length).toBeGreaterThan(1)
    expect(longos.flat()).toHaveLength(500)
  })
})

describe("hoje", () => {
  it("é o dia no Brasil, e muda com o passar dos dias", () => {
    vi.useFakeTimers({ now: new Date("2027-01-01T01:30:00Z"), toFake: ["Date"] })
    expect(hojeISO()).toBe("2026-12-31")
    vi.setSystemTime(new Date("2027-01-01T03:30:00Z"))
    expect(hojeISO()).toBe("2027-01-01")
    expect(dataDeHoje().getFullYear()).toBe(2027)
  })

  it("quem não tem data de nascimento não entra nos aniversários", () => {
    vi.useFakeTimers({ now: new Date("2026-12-30T15:00:00Z"), toFake: ["Date"] })
    const pessoa = (nome: string, nascimento?: string) => ({ ...membro({ nome }), nascimento, id: nome }) as never
    expect(aniversariantesDaSemana([pessoa("a"), pessoa("b", "1990-01-02"), pessoa("c", "1990-12-30"), pessoa("d", "1990-10-24")]).map((x) => [x.m.nome, x.dias])).toEqual([["c", 0], ["b", 3]])
  })
})

describe("no servidor", () => {
  let church: Church
  beforeAll(async () => {
    church = await db.church.create({ data: { nome: `${PREFIXO}Importação`, congregations: { create: { nome: "Sede" } } } })
    await logar(await criarUsuario(church.id, "secretaria"))
  })
  afterAll(apagarIgrejasDeTeste)

  it("grava a lista com os vazios, e a ficha pode ser editada e esvaziada", async () => {
    await logar(await db.churchUser.findFirstOrThrow({ where: { churchId: church.id } }))
    const pessoas = await abrir(await arquivo("tests/arquivos/lista.xlsx"))
    const r = await importMembers(pessoas.filter((p) => !p.erro && !p.repetido).map((p) => ({ ...p.dados, endereco: { ...p.dados.endereco, bairro: "" } })))
    if (!r.ok) throw new Error(r.error)
    expect(r.data).toHaveLength(4)
    const semData = await db.member.findFirstOrThrow({ where: { churchId: church.id, nome: "Sem Data" } })
    expect(semData).toMatchObject({ nascimento: null, sexo: null, estadoCivil: null, membroDesde: null })

    const maria = r.data.find((m) => m.nome === "MARIA DA SILVA")!
    expect(maria.nascimento).toBe("1985-05-12")
    const editada = await updateMember(maria.id, { ...membro({ nome: "Maria da Silva" }), nascimento: "", sexo: undefined })
    expect(editada.ok && editada.data).toMatchObject({ nome: "Maria da Silva", nascimento: undefined, sexo: undefined })
  })
})
