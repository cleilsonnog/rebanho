import { readFile } from "node:fs/promises"
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest"

import { importMembers, updateMember } from "@/lib/actions/members"
import { db } from "@/lib/db"
import { aniversariantesDaSemana, dataDeHoje, hojeISO } from "@/lib/format"
import type { Church } from "@/lib/generated/prisma/client"
import { acharCabecalho, contarFamilias, detectarColunas, emLotes, lerData, lerTelefones, marcarRepetidos, montarPessoas, type Contexto } from "@/lib/importacao"
import { PlanilhaInvalida, lerPlanilha } from "@/lib/planilha"
import { CARGOS, MINISTERIOS } from "@/lib/listas"

import { PREFIXO, apagarIgrejasDeTeste, criarUsuario, logar, membro } from "./helpers"

const ctx: Contexto = {
  congregacao: "Sede",
  permitidas: ["Sede", "Congregação Leste"],
  todas: ["Sede", "Congregação Leste", "Congregação Sul"],
  igreja: { cidade: "Goiânia", uf: "GO" },
  cargos: CARGOS,
  ministerios: MINISTERIOS,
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
    // Código da família e data de conversão são só para listas que já têm essas colunas.
    const { familiaCodigo, conversao, ...doModelo } = detectarColunas(linhas[0])
    expect([familiaCodigo, conversao]).toEqual([-1, -1])
    expect(Object.values(doModelo).every((c) => c >= 0)).toBe(true)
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

describe("família, ministério e célula", () => {
  const vinculos = (p: Awaited<ReturnType<typeof csv>>) => p.map((x) => x.dados.familia && [x.dados.familia.nome, x.dados.familia.parentesco])

  it("liga pelo código, mesmo com dois Silva, e deixa quem está só sem família", async () => {
    const p = await csv(
      "ID Membro;Nome Completo;ID Família;Núcleo Familiar;Vínculo Familiar\n1;João Silva;F1;Família Silva;Titular/Chefe\n2;Maria Silva;F1;Família Silva;Cônjuge\n" +
        "3;Caio Silva;F2;Silva;Pai\n4;Davi Silva;F2;Silva;Filho(a)\n5;Ana Reis;I1;Individual;Solteiro(a)\n"
    )
    expect(vinculos(p)).toEqual([["Família Silva", "responsavel"], ["Família Silva", "conjuge"], ["Família Silva", "responsavel"], ["Família Silva", "filho"], undefined])
    expect(p[0].dados.familia!.chave).not.toBe(p[2].dados.familia!.chave)
    expect(p.flatMap((x) => x.avisos)).toEqual([])
    expect(contarFamilias(p.map((x) => x.dados))).toBe(2)
    expect(contarFamilias([p[0].dados, p[2].dados])).toBe(0)
  })

  it("sem código, liga pelo nome; na dúvida entre duas famílias, avisa e não liga", async () => {
    expect(vinculos(await csv("Nome;Família;Parentesco\nAna;Família Reis;Mãe\nBia;reis;Filha\nCaio;Lima;\n"))).toEqual([["Família Reis", "responsavel"], ["Família Reis", "filho"], undefined])
    const p = await csv("Nome;Família;Parentesco\nAna;Silva;Responsável\nBia;Silva;Filha\nCaio;Silva;Responsável\n")
    expect(vinculos(p)).toEqual([undefined, undefined, undefined])
    expect(p.every((x) => /mais de uma Família Silva/.test(x.avisos[0]))).toBe(true)
  })

  it("parentesco que não dá para entender entra como outro parente, com aviso", async () => {
    const p = await csv("Nome;Família;Parentesco\nAna;Reis;Responsável\nBia;Reis;xyz\nCaio;Reis;Neto\n")
    expect(vinculos(p).map((v) => v![1])).toEqual(["responsavel", "outro", "outro"])
    expect(p.map((x) => x.avisos.length)).toEqual([0, 1, 0])
  })

  it("ministérios: separa a lista e só quebra a barra entre nomes conhecidos", async () => {
    const p = await csv('Nome;Ministério / Departamento;Pequeno Grupo / Célula\nAna;"louvor, Missões";Célula  Betel\nBia;Infantil/EBD;Nenhuma\nCaio;Mídia/Som;-\nDora;Não participa;\n')
    expect(p.map((x) => x.dados.ministerios)).toEqual([["Louvor", "Missões"], ["Infantil", "EBD"], ["Mídia/Som"], []])
    expect(p.map((x) => x.dados.celula)).toEqual(["Célula Betel", undefined, undefined, undefined])
  })

  it("conversão vai para as observações e nunca marca batismo", async () => {
    const [p] = await csv("Nome;Data de Conversão;Data de Batismo;Batizado nas Águas?;Observações\nRebeca;20/08/2023;;Não;Adolescentes\n")
    expect(p.dados).toMatchObject({ batizado: false, dataBatismo: undefined, observacoes: "Adolescentes\nData de conversão: 20/08/2023" })
  })

  it("a família não se divide entre dois lotes", () => {
    const familia = { chave: "c:1", nome: "Família Reis", parentesco: "outro" as const }
    const lotes = emLotes([{ ...membro(), familia }, ...Array.from({ length: 600 }, () => membro()), { ...membro(), familia }])
    expect(lotes.flat()).toHaveLength(602)
    expect(lotes.filter((l) => l.some((p) => p.familia))).toHaveLength(1)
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
    expect(r.data.membros).toHaveLength(4)
    const semData = await db.member.findFirstOrThrow({ where: { churchId: church.id, nome: "Sem Data" } })
    expect(semData).toMatchObject({ nascimento: null, sexo: null, estadoCivil: null, membroDesde: null })

    const maria = r.data.membros.find((m) => m.nome === "MARIA DA SILVA")!
    expect(maria.nascimento).toBe("1985-05-12")
    const editada = await updateMember(maria.id, { ...membro({ nome: "Maria da Silva" }), nascimento: "", sexo: undefined })
    expect(editada.ok && editada.data).toMatchObject({ nome: "Maria da Silva", nascimento: undefined, sexo: undefined })
  })

  const pessoa = (nome: string, extra: Record<string, unknown> = {}) => ({ ...membro({ nome, congregacao: "Sede" }), ...extra })

  it("cria famílias e células, e reaproveita a célula que já existe", async () => {
    const churchId = church.id
    await logar(await db.churchUser.findFirstOrThrow({ where: { churchId } }))
    const betel = await db.cell.create({ data: { churchId, nome: "Betel" } })
    const familia = (chave: string, parentesco: "responsavel" | "filho") => ({ chave, nome: "Família Reis", parentesco })
    const r = await importMembers([
      pessoa("Ana Reis", { familia: familia("1", "responsavel"), celula: "Célula Betel", ministerios: ["Mídia/Som"] }),
      pessoa("Bia Reis", { familia: familia("1", "filho"), celula: "Shalom" }),
      pessoa("Caio Reis", { familia: familia("2", "responsavel"), celula: "célula shalom" }),
      pessoa("Davi Reis", { familia: familia("2", "filho") }),
      pessoa("Eva Lima", { familia: { chave: "3", nome: "Família Lima", parentesco: "responsavel" } }),
    ])
    if (!r.ok) throw new Error(r.error)
    const por = Object.fromEntries(r.data.membros.map((m) => [m.nome.split(" ")[0], m]))
    expect(por.Ana.familiaId).toBe(por.Bia.familiaId)
    expect(por.Caio.familiaId).toBe(por.Davi.familiaId)
    expect(por.Ana.familiaId).not.toBe(por.Caio.familiaId)
    expect(por.Bia.parentesco).toBe("filho")
    expect([por.Eva.familiaId, por.Eva.parentesco]).toEqual([undefined, undefined])
    expect(por.Ana.ministerios).toEqual(["Mídia/Som"])
    expect(r.data.familias).toHaveLength(2)
    expect(await db.family.count({ where: { churchId } })).toBe(2)
    expect(r.data.celulas.find((c) => c.id === betel.id)!.membroIds).toEqual([por.Ana.id])
    expect(r.data.celulas.find((c) => c.nome === "Shalom")).toMatchObject({ congregacao: "Sede", lideres: [], membroIds: [por.Bia.id, por.Caio.id] })
    expect(await db.cell.count({ where: { churchId } })).toBe(2)
  })

  it("o pastor importa as pessoas, mas não mexe nas células", async () => {
    await logar(await criarUsuario(church.id, "pastor"))
    const antes = await db.cell.count({ where: { churchId: church.id } })
    const r = await importMembers([pessoa("Fábio Pastor", { celula: "Betel" }), pessoa("Gil Pastor", { celula: "Nova" })])
    expect(r.ok && r.data.membros).toHaveLength(2)
    expect(await db.cell.count({ where: { churchId: church.id } })).toBe(antes)
    expect(await db.member.count({ where: { churchId: church.id, nome: { endsWith: "Pastor" }, cellId: { not: null } } })).toBe(0)
  })

  it("quem é de uma filial não põe ninguém na célula de outra", async () => {
    const filial = await db.congregation.create({ data: { churchId: church.id, nome: "Filial Norte" } })
    const sede = await db.congregation.findFirstOrThrow({ where: { churchId: church.id, nome: "Sede" } })
    await db.cell.create({ data: { churchId: church.id, nome: "Da sede", congregationId: sede.id } })
    await logar(await criarUsuario(church.id, "secretaria", { congregationId: filial.id }))
    const r = await importMembers([pessoa("Hugo Norte", { congregacao: "", celula: "Da sede" }), pessoa("Iara Norte", { congregacao: "", celula: "Do norte" })])
    if (!r.ok) throw new Error(r.error)
    expect(r.data.semCelula).toBe(1)
    expect(r.data.celulas).toMatchObject([{ nome: "Do norte", congregacao: "Filial Norte" }])
  })

  it("se uma pessoa não pode entrar, nada do lote é criado", async () => {
    const churchId = church.id
    await logar(await criarUsuario(churchId, "secretaria"))
    const familia = { chave: "9", nome: "Família Erro", parentesco: "outro" as const }
    const r = await importMembers([pessoa("Um", { familia, celula: "Erro" }), pessoa("Dois", { familia, congregacao: "Não existe" })])
    expect(r.ok).toBe(false)
    expect(await db.family.count({ where: { churchId, nome: "Família Erro" } })).toBe(0)
    expect(await db.cell.count({ where: { churchId, nome: "Erro" } })).toBe(0)
  })
})
