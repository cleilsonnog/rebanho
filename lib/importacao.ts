import { STATUS_LABEL, hojeISO } from "./format"
import type { Endereco, Member, MemberStatus } from "./types"
import { memberSchema, type MemberInput } from "./validations"

// Da planilha da igreja para o cadastro. Regra: nada é inventado. O que falta ou não dá para entender fica vazio,
// com aviso na tela; só fica de fora a linha sem nome ou com um dado que mudaria o sentido do cadastro.

/** Colunas reconhecidas pelo título, na ordem em que são procuradas (títulos sem acento, pontuação e maiúsculas). */
export const CAMPOS = [
  { key: "nome", label: "Nome", titulos: [/^(nome|nome completo|membros?|irmaos?|pessoa)$/, /^nome (d[oae]s? )?(membro|irmao|pessoa|completo)/, /^nome(?!.*(pai|mae|conjuge|espos|igreja|celula|responsavel))/] },
  { key: "email", label: "E-mail", titulos: [/e ?mail/] },
  { key: "telefone", label: "Telefone", titulos: [/whats|zap/, /celular|^cel$/, /telefone|^tel\b|fone|contato/] },
  { key: "nascimento", label: "Nascimento", titulos: [/^(?!.*(local|cidade|natural)).*(nasc|aniversario)/, /^dn$/] },
  { key: "sexo", label: "Sexo", titulos: [/^sexo|genero/] },
  { key: "estadoCivil", label: "Estado civil", titulos: [/est(ado)? civil/] },
  { key: "rua", label: "Endereço", titulos: [/^(rua|endereco|logradouro)/, /endereco/] },
  { key: "numero", label: "Número", titulos: [/^(n|no|num|numero)$/] },
  { key: "bairro", label: "Bairro", titulos: [/^bairro/, /^setor$/] },
  { key: "cidade", label: "Cidade", titulos: [/^(cidade|municipio)(?!.*nasc)/] },
  { key: "uf", label: "UF", titulos: [/^(uf|estado)$/] },
  { key: "cep", label: "CEP", titulos: [/^cep/] },
  { key: "dataBatismo", label: "Data do batismo", titulos: [/^(?!.*espirito).*(data|dt|dia).*bati/] },
  { key: "batizado", label: "Batizado(a)", titulos: [/^(?!.*espirito).*bati[sz]/] },
  { key: "membroDesde", label: "Membro desde", titulos: [/membro desde/, /(data|dt|ano).*(membresia|admissao|entrada|ingresso|filiacao|recebimento)/] },
  { key: "cargo", label: "Cargo", titulos: [/cargo|funcao/] },
  { key: "status", label: "Situação", titulos: [/situacao|status/] },
  { key: "congregacao", label: "Congregação", titulos: [/congregacao|filial/] },
  { key: "observacoes", label: "Observações", titulos: [/^obs|anotac/] },
] as const satisfies readonly { key: string; label: string; titulos: readonly RegExp[] }[]

export type CampoKey = (typeof CAMPOS)[number]["key"]
/** Número da coluna de cada campo; -1 = a planilha não tem. */
export type Mapa = Record<CampoKey, number>

/** Sem acento, maiúscula, pontuação nem espaço sobrando, para comparar textos. */
export const simplificar = (v: string) =>
  v.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()

export function detectarColunas(cabecalho: string[]): Mapa {
  const titulos = cabecalho.map(simplificar)
  const usadas = new Set<number>()
  const mapa = {} as Mapa
  for (const { key, titulos: padroes } of CAMPOS) {
    let achada = -1
    for (const p of padroes) {
      // "Nº" antes do endereço é a numeração da lista, não o número da casa.
      achada = titulos.findIndex((t, i) => t !== "" && !usadas.has(i) && p.test(t) && (key !== "numero" || (mapa.rua >= 0 && i > mapa.rua)))
      if (achada >= 0) break
    }
    mapa[key] = achada
    if (achada >= 0) usadas.add(achada)
  }
  return mapa
}

/** Muita lista começa com o nome da igreja ou uma linha vazia: o cabeçalho é a linha com mais títulos conhecidos. */
export function acharCabecalho(linhas: string[][]) {
  let melhor = { linha: 0, campos: 0 }
  linhas.slice(0, 15).forEach((l, i) => {
    const mapa = detectarColunas(l)
    const campos = Object.values(mapa).filter((c) => c >= 0).length
    if (mapa.nome >= 0 && campos > melhor.campos) melhor = { linha: i, campos }
  })
  return { linha: melhor.linha, reconhecido: melhor.campos > 0 }
}

const iso = (a: number, m: number, d: number) => {
  const data = new Date(Date.UTC(a, m - 1, d))
  return data.getUTCMonth() === m - 1 && data.getUTCDate() === d ? data.toISOString().slice(0, 10) : null
}

/** dd/mm/aaaa, dd-mm-aa, aaaa-mm-dd ou o número de dias que o Excel guarda. Só datas de 1900 até hoje. */
export function lerData(v: string): string | null {
  const s = v.trim().replace(/[ T]\d{1,2}:\d{2}.*$/, "")
  let r: string | null = null
  const br = s.match(/^(\d{1,2})\s*[/.-]\s*(\d{1,2})\s*[/.-]\s*(\d{4}|\d{2})$/)
  const internacional = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/)
  if (br) {
    let ano = Number(br[3])
    // Ano com dois dígitos: o mais recente que ainda não está no futuro.
    if (br[3].length === 2) ano += ano > Number(hojeISO().slice(2, 4)) ? 1900 : 2000
    r = iso(ano, Number(br[2]), Number(br[1]))
  } else if (internacional) r = iso(Number(internacional[1]), Number(internacional[2]), Number(internacional[3]))
  else if (/^\d{4,5}(\.\d+)?$/.test(s) && Number(s) > 2100) r = new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(s)) * 86_400_000).toISOString().slice(0, 10)
  return r && r >= "1900-01-01" && r <= hojeISO() ? r : null
}

/** Telefones da célula, só com DDD e número. Sem DDD (8 ou 9 dígitos), usa o informado na tela. */
export function lerTelefones(v: string, ddd: string) {
  return v
    .split(/[/;,|\n]| e | ou /i)
    .map((t) => t.replace(/\D/g, "").replace(/^0+/, ""))
    .map((t) => (t.length >= 12 && t.startsWith("55") ? t.slice(2) : t))
    .map((t) => (/^\d{8,9}$/.test(t) && /^\d{2}$/.test(ddd) ? ddd + t : t))
    .filter((t) => /^[1-9]\d{9,10}$/.test(t))
}

export const semDDD = (v: string) => /^\d{8,9}$/.test(v.split(/[/;,|\n]/)[0].replace(/\D/g, ""))

const formatarTelefone = (t: string) => `(${t.slice(0, 2)}) ${t.slice(2, -4)}-${t.slice(-4)}`

function lerSexo(v: string): Member["sexo"] | null {
  if (/^(f|fem|feminin[oa]|mulher)$/.test(v)) return "F"
  if (/^(m|masc|masculin[oa]|homem|h)$/.test(v)) return "M"
  return null
}

function lerEstadoCivil(v: string): Member["estadoCivil"] | null {
  if (/^solteir/.test(v)) return "solteiro"
  if (/^casad/.test(v)) return "casado"
  if (/^(divorciad|separad|desquitad)/.test(v)) return "divorciado"
  if (/^viuv/.test(v)) return "viuvo"
  return null
}

function lerSimNao(v: string): boolean | null {
  const s = simplificar(v)
  if (/^(sim|s|x|ok|batizad[oa]|1)$/.test(s)) return true
  return /^(nao|n|0|nao batizad[oa])$/.test(s) ? false : null
}

function lerSituacao(v: string): MemberStatus | null {
  if (/^(ativ[oa]|membro( ativ[oa])?|em comunhao)$/.test(v)) return "ativo"
  if (/^(afastad|inativ|desviad|ausente)/.test(v)) return "afastado"
  if (/^(visitante|congregad)/.test(v)) return "visitante"
  if (/^transferid/.test(v)) return "transferido"
  return null
}

export interface Contexto {
  /** Congregação de quem não tem essa informação na planilha. */
  congregacao: string
  /** Em quais a pessoa que importa pode cadastrar; e todas as da igreja. */
  permitidas: string[]
  todas: string[]
  igreja: Pick<Endereco, "cidade" | "uf">
  cargos: readonly string[]
  ddd: string
}

export interface Pessoa {
  /** Número da linha no arquivo, como aparece no Excel. */
  linha: number
  dados: MemberInput
  /** O que não deu para aproveitar e ficou vazio. */
  avisos: string[]
  /** Por que a linha não pode entrar. */
  erro?: string
  /** Onde o mesmo nome já aparece. */
  repetido?: string
}

function montarPessoa(celulas: string[], linha: number, mapa: Mapa, ctx: Contexto): Pessoa {
  const get = (k: CampoKey) => (mapa[k] >= 0 ? (celulas[mapa[k]] ?? "").trim() : "").replace(/^(-+|n\/a|#n\/d|null)$/i, "")
  const avisos: string[] = []
  let erro: string | undefined

  /** Lê um campo; se tem algo escrito e não dá para entender, avisa e deixa vazio. */
  function ler<T>(k: CampoKey, f: (v: string) => T | null): T | undefined {
    const v = get(k)
    if (!v) return undefined
    const r = f(v)
    if (r !== null) return r
    avisos.push(`${CAMPOS.find((c) => c.key === k)!.label} "${v}" não foi entendido`)
  }

  const telefones = lerTelefones(get("telefone"), ctx.ddd)
  if (get("telefone") && telefones.length === 0) avisos.push(`Telefone "${get("telefone")}" ${semDDD(get("telefone")) ? "está sem DDD" : "não foi entendido"}`)
  // Com mais de um número, prefere o celular.
  const telefone = telefones.find((t) => t.length === 11) ?? telefones[0]
  if (new Set(telefones).size > 1) avisos.push(`Mais de um telefone: ficou ${formatarTelefone(telefone)}`)

  let rua = get("rua")
  let numero = get("numero")
  const comNumero = numero ? null : rua.match(/^(.+?),\s*(?:n[º°o.]*\s*)?(\d+\s?[a-z]?)$/i)
  if (comNumero) [, rua, numero] = comNumero

  let cidade = get("cidade")
  let uf = get("uf").toUpperCase()
  const comUf = cidade.match(/^(.+?)\s*[-/,(]\s*([a-z]{2})\)?$/i)
  if (comUf) {
    cidade = comUf[1]
    uf ||= comUf[2].toUpperCase()
  }
  if (uf && !/^[A-Z]{2}$/.test(uf)) {
    avisos.push(`UF "${uf}" não foi entendida (use a sigla)`)
    uf = ""
  }
  const bairro = get("bairro")
  // Endereço sem cidade é o da cidade da igreja; sem endereço nenhum, a cidade também fica vazia.
  if (!cidade && (rua || bairro)) {
    cidade = ctx.igreja.cidade
    uf ||= ctx.igreja.uf
  }
  const cep = ler("cep", (v) => {
    // O Excel tira o zero da frente quando o CEP é guardado como número.
    const d = v.replace(/\D/g, "").padStart(8, "0")
    return d.length === 8 && !/^0{3}/.test(d) ? `${d.slice(0, 5)}-${d.slice(5)}` : null
  })

  const situacao = simplificar(get("status"))
  const status = situacao ? lerSituacao(situacao) : "ativo"
  if (/^(inativ|desviad|ausente|congregad)/.test(situacao)) avisos.push(`Situação "${get("status")}" entra como ${STATUS_LABEL[status!]}`)
  if (!status) erro = `Situação "${get("status")}" não existe aqui. Use Ativo, Afastado, Visitante ou Transferido`

  // Na coluna "Batizado" vem Sim/Não ou a própria data.
  const respostaNaData = lerSimNao(get("dataBatismo"))
  const batizadoEm = (respostaNaData === null ? ler("dataBatismo", lerData) : undefined) ?? lerData(get("batizado")) ?? undefined
  const batizado = batizadoEm ? true : get("dataBatismo") ? (respostaNaData ?? true) : ler("batizado", lerSimNao)

  let congregacao = ctx.congregacao
  const nomeCong = simplificar(get("congregacao"))
  if (nomeCong) {
    const igual = (c: string) => simplificar(c) === nomeCong || simplificar(c).replace(/^(congregacao|filial) /, "") === nomeCong.replace(/^(congregacao|filial) /, "")
    const minha = ctx.permitidas.find(igual)
    if (minha) congregacao = minha
    else if (ctx.todas.some(igual)) erro ??= `É da congregação ${get("congregacao")}, e você só cadastra na sua`
    else avisos.push(`Congregação "${get("congregacao")}" não está cadastrada: entra em ${ctx.congregacao}`)
  }

  const cargo = get("cargo")
  const dados: MemberInput = {
    nome: get("nome").replace(/\s+/g, " "),
    sexo: ler("sexo", (v) => lerSexo(simplificar(v))),
    nascimento: ler("nascimento", lerData),
    telefone: telefone ? formatarTelefone(telefone) : "",
    email: ler("email", (v) => (memberSchema.shape.email.safeParse(v.toLowerCase()).success ? v.toLowerCase() : null)) ?? "",
    estadoCivil: ler("estadoCivil", (v) => lerEstadoCivil(simplificar(v))),
    endereco: { rua, numero, bairro, cidade, uf, cep: cep ?? "" },
    lat: 0,
    lng: 0,
    congregacao,
    cargo: ctx.cargos.find((c) => simplificar(c) === simplificar(cargo)) ?? (cargo || "Membro"),
    ministerios: [],
    status: status ?? "ativo",
    batizado: batizado ?? false,
    dataBatismo: batizadoEm,
    membroDesde: ler("membroDesde", lerData),
    observacoes: get("observacoes") || undefined,
  }
  const valido = memberSchema.safeParse(dados)
  if (!valido.success) {
    const { path, message } = valido.error.issues[0]
    const campo = CAMPOS.find((c) => c.key === path.at(-1))?.label
    erro ??= campo && campo !== "Nome" ? `${campo}: ${message}` : message
  }
  return { linha, dados, avisos, erro }
}

/** Mesmo nome é a mesma pessoa, a não ser que as duas datas de nascimento existam e sejam diferentes. */
export function marcarRepetidos(pessoas: Pessoa[], members: Pick<Member, "nome" | "nascimento">[]) {
  const vistos = new Map<string, { nascimento?: string; onde: string }[]>()
  const anotar = (nome: string, nascimento: string | undefined, onde: string) => {
    const k = simplificar(nome)
    vistos.set(k, [...(vistos.get(k) ?? []), { nascimento, onde }])
  }
  for (const m of members) anotar(m.nome, m.nascimento, "Já está no cadastro")
  return pessoas.map((p): Pessoa => {
    if (p.erro) return p
    const { nome, nascimento } = p.dados
    const igual = vistos.get(simplificar(nome))?.find((v) => !v.nascimento || !nascimento || v.nascimento === nascimento)
    anotar(nome, nascimento || undefined, `Repete a linha ${p.linha}`)
    return igual ? { ...p, repetido: igual.onde } : p
  })
}

/** As pessoas da planilha, já conferidas. Linhas vazias não contam. */
export function montarPessoas(linhas: string[][], cabecalho: number, mapa: Mapa, ctx: Contexto) {
  return linhas.flatMap((l, i) => (i > cabecalho && l.some(Boolean) ? [montarPessoa(l, i + 1, mapa, ctx)] : []))
}

/** Lotes para o servidor: até 500 pessoas e menos de 1 MB, o limite de uma Server Action. */
export function emLotes(pessoas: MemberInput[]) {
  const lotes: MemberInput[][] = []
  let tamanho = Infinity
  for (const p of pessoas) {
    const t = new TextEncoder().encode(JSON.stringify(p)).length
    if (tamanho + t > 700_000 || lotes.at(-1)!.length >= 500) {
      lotes.push([])
      tamanho = 0
    }
    lotes.at(-1)!.push(p)
    tamanho += t
  }
  return lotes
}
