// Leitura da planilha no navegador: vira uma tabela de textos, com as datas em "aaaa-mm-dd".

export interface Planilha {
  /** Todas as linhas do arquivo, inclusive as vazias, para o número da linha bater com o do Excel. */
  linhas: string[][]
}

export class PlanilhaInvalida extends Error {}

const TAMANHO_MAXIMO = 5 * 1024 * 1024

type Valor = string | number | boolean | Date | null

function texto(v: Valor) {
  if (v === null || v === undefined) return ""
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? "" : v.toISOString().slice(0, 10)
  if (typeof v === "boolean") return v ? "Sim" : "Não"
  return String(v).trim()
}

/** O Excel em português salva CSV em Windows-1252; outros programas, em UTF-8 ou UTF-16. */
function decodificar(bytes: Uint8Array) {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes)
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes)
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes)
  } catch {
    return new TextDecoder("windows-1252").decode(bytes)
  }
}

export function lerCSV(conteudo: string) {
  const amostra = conteudo.split(/\r?\n/, 10).join("\n")
  const contar = (sep: string) => amostra.split(sep).length
  const sep = [";", ",", "\t"].reduce((a, b) => (contar(b) > contar(a) ? b : a))
  const linhas: string[][] = []
  let linha: string[] = []
  let celula = ""
  let aspas = false
  const fecharLinha = () => {
    linha.push(celula.trim())
    linhas.push(linha)
    linha = []
    celula = ""
  }
  for (let i = 0; i < conteudo.length; i++) {
    const c = conteudo[i]
    if (aspas) {
      if (c === '"' && conteudo[i + 1] === '"') { celula += '"'; i++ }
      else if (c === '"') aspas = false
      else celula += c
    } else if (c === '"' && celula.trim() === "") { aspas = true; celula = "" }
    else if (c === sep) { linha.push(celula.trim()); celula = "" }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && conteudo[i + 1] === "\n") i++
      fecharLinha()
    } else celula += c
  }
  if (celula || linha.length) fecharLinha()
  return linhas
}

/**
 * Abre .xlsx ou .csv. Num arquivo com várias abas, `escolher` diz qual serve (a primeira com a coluna do nome);
 * se nenhuma servir, fica a que tiver mais linhas.
 */
export async function lerPlanilha(arquivo: Blob, escolher: (linhas: string[][]) => boolean): Promise<Planilha> {
  if (arquivo.size > TAMANHO_MAXIMO) throw new PlanilhaInvalida("O arquivo passa de 5 MB. Tire as fotos e as abas que não são da lista de membros.")
  const buffer = await arquivo.arrayBuffer()
  const bytes = new Uint8Array(buffer)

  // Pelos primeiros bytes, e não pelo nome: é comum o arquivo ter a extensão trocada.
  if (bytes[0] === 0xd0 && bytes[1] === 0xcf)
    throw new PlanilhaInvalida("Esta planilha é do Excel antigo (.xls) ou tem senha. No Excel, use Salvar como › Pasta de Trabalho do Excel (.xlsx), sem senha.")
  if (bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46)
    throw new PlanilhaInvalida("Este arquivo é um PDF. Envie a planilha em Excel (.xlsx) ou CSV.")
  if (!(bytes[0] === 0x50 && bytes[1] === 0x4b)) return { linhas: lerCSV(decodificar(bytes)) }

  let abas: string[][][]
  try {
    // Só carrega o leitor de Excel quando alguém escolhe um arquivo .xlsx.
    const { default: readXlsxFile } = await import("read-excel-file/universal-single-thread")
    abas = (await readXlsxFile(buffer)).map((a) => a.data.map((l) => l.map(texto)))
  } catch {
    throw new PlanilhaInvalida("Não foi possível abrir este arquivo. Ele precisa ser uma planilha do Excel (.xlsx) ou CSV.")
  }
  const maior = abas.reduce<string[][]>((a, b) => (b.length > a.length ? b : a), [])
  return { linhas: abas.find(escolher) ?? maior }
}
