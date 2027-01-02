import { afterEach, describe, expect, it, vi } from "vitest"

import { fluxoMensal, porCategoria, somar } from "@/components/app/fluxo"
import { avisoAgendamento, diaDe, hojeISO, lerValor, linhaEndereco, mensagemPara, semAcento, whatsappLink } from "@/lib/format"
import { canRead } from "@/lib/permissions"
import type { Transaction } from "@/lib/types"
import { transactionSchema, visitSchema } from "@/lib/validations"

import { visita } from "./helpers"

afterEach(() => vi.useRealTimers())

describe("valor digitado em reais", () => {
  it.each([
    ["1.500", 1500],
    ["1.234.567", 1234567],
    ["1.234,56", 1234.56],
    ["1234,56", 1234.56],
    ["1234.56", 1234.56],
    ["1.5", 1.5],
    ["0.500", 0.5],
    ["R$ 50", 50],
    ["150", 150],
  ])("%s", (texto, valor) => expect(lerValor(texto)).toBe(valor))

  it("vazio ou texto não vira zero", () => {
    expect(lerValor("")).toBeNaN()
    expect(lerValor("dez")).toBeNaN()
  })

  it("menos de um centavo é recusado", () => {
    const t = { tipo: "entrada", categoria: "Oferta", data: "2026-10-01", descricao: "x", formaPagamento: "pix" } as const
    expect(transactionSchema.safeParse({ ...t, valor: 0.001 }).success).toBe(false)
    expect(transactionSchema.safeParse({ ...t, valor: 0.01 }).success).toBe(true)
  })
})

describe("dia no Brasil", () => {
  it("às 22h de Brasília ainda é hoje, embora em UTC já seja amanhã", () => {
    vi.useFakeTimers({ now: new Date("2027-01-02T01:00:00Z"), toFake: ["Date"] })
    expect(hojeISO()).toBe("2027-01-01")
    expect(diaDe("2027-01-02T01:00:00Z")).toBe("2027-01-01")
    expect(visitSchema.safeParse({ ...visita("m1"), data: "2027-01-01" }).success).toBe(true)
    expect(visitSchema.safeParse({ ...visita("m1"), data: "2027-01-02" }).success).toBe(false)
  })
})

describe("link do WhatsApp", () => {
  it.each([
    ["(62) 99999-8888", "5562999998888"],
    ["+55 62 99999-8888", "5562999998888"],
    ["5562 3333-4444", "556233334444"],
    ["(55) 99999-8888", "5555999998888"],
  ])("%s", (telefone, numero) => expect(whatsappLink(telefone)).toBe(`https://wa.me/${numero}`))
})

describe("aviso do agendamento", () => {
  const a = { tipo: "gabinete", data: "2027-01-04", hora: "15:00", responsavel: "Pr. Samuel", motivo: "Luto", observacao: "Ligar antes" } as const

  it("diz dia, hora e com quem, sem o motivo nem a observação", () => {
    const texto = avisoAgendamento(a, "Maria da Silva", "Igreja Teste")
    expect(texto).toBe("Olá, Maria! Aqui é da Igreja Teste. Seu atendimento no gabinete pastoral com Pr. Samuel está marcado para dia 04/01/2027 (segunda), às 15:00. Você pode confirmar, por favor?")
  })

  it("sem hora, pergunta o horário", () => {
    expect(avisoAgendamento({ ...a, tipo: "visita", hora: "" }, "Maria", "Igreja Teste")).toContain("Sua visita com Pr. Samuel está marcada para dia 04/01/2027 (segunda). Qual horário")
  })
})

describe("textos", () => {
  it("busca sem acento", () => expect(semAcento(" José da CONCEIÇÃO ")).toBe("jose da conceicao"))

  it("endereço pula o que falta", () => {
    const vazio = { rua: "", numero: "", bairro: "", cidade: "", uf: "", cep: "" }
    expect(linhaEndereco(vazio)).toBe("")
    expect(linhaEndereco({ ...vazio, bairro: "Centro", cidade: "Goiânia", uf: "GO" })).toBe("Centro · Goiânia/GO")
    expect(linhaEndereco({ rua: "Rua 1", numero: "10", bairro: "Centro", cidade: "Goiânia", uf: "GO", cep: "74000-000" })).toBe(
      "Rua 1, 10 · Centro · Goiânia/GO · CEP 74000-000"
    )
  })

  it("troca todas as vezes que o nome aparece na mensagem", () =>
    expect(mensagemPara("{nome}, parabéns! A {igreja} ama você, {nome}.", "Rebeca Lima", "Igreja $& Viva")).toBe(
      "Rebeca, parabéns! A Igreja $& Viva ama você, Rebeca."
    ))
})

it("WhatsApp e Configurações só abrem para o administrador", () => {
  for (const area of ["whatsapp", "configuracoes"] as const) {
    expect(canRead("admin", area)).toBe(true)
    for (const papel of ["secretaria", "pastor", "tesouraria", "lider"] as const) expect(canRead(papel, area)).toBe(false)
  }
})

describe("relatório financeiro", () => {
  const t = (data: string, tipo: "entrada" | "saida", categoria: string, valor: number) =>
    ({ id: data + categoria, data, tipo, categoria, valor, descricao: categoria, formaPagamento: "pix" }) as Transaction
  const lancamentos = [
    t("2026-08-02", "entrada", "Oferta", 50),
    t("2026-08-09", "entrada", "Dízimo", 100),
    t("2026-08-16", "entrada", "Oferta", 70),
    t("2026-08-20", "saida", "Água", 30),
    t("2027-01-01", "entrada", "Dízimo", 999),
  ]

  it("soma por categoria, da maior para a menor", () => {
    expect(porCategoria(lancamentos.slice(0, 4), "entrada")).toEqual([{ categoria: "Oferta", valor: 120 }, { categoria: "Dízimo", valor: 100 }])
  })

  it("mês a mês só com o ano escolhido", () => {
    const meses = fluxoMensal(lancamentos, 2026, 12)
    expect(meses[7]).toMatchObject({ entradas: 220, saidas: 30 })
    expect(somar(lancamentos, "entrada")).toBe(1219)
    expect(meses.reduce((a, m) => a + m.entradas, 0)).toBe(220)
  })
})
