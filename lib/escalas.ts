import { DIAS_SEMANA, formatDate, parseISO } from "./format"
import type { Assignment, AssignmentStatus, ChurchEvent, Ministry } from "./types"

export const STATUS_ESCALA_LABEL: Record<AssignmentStatus, string> = { pendente: "Sem resposta", confirmado: "Confirmou", recusado: "Não pode" }

const dia = (iso: string) => DIAS_SEMANA[parseISO(iso).getDay()]

/** Mensagem do WhatsApp para quem foi escalado. Com `link` (só para quem tem o portal), pede a resposta por lá. */
export function avisoEscala(a: Pick<Assignment, "nome" | "funcao" | "observacao">, evento: ChurchEvent, ministerio: string, igreja: string, link?: string) {
  const onde = `${evento.titulo}, dia ${formatDate(evento.data)} (${dia(evento.data).toLowerCase()}), às ${evento.hora}`
  return [
    `Olá, ${a.nome.split(" ")[0]}! Aqui é da ${igreja}. Você está na escala de ${ministerio}${a.funcao && ` (${a.funcao})`}: ${onde}.`,
    a.observacao && `Observação: ${a.observacao}.`,
    link ? `Responda se pode servir em ${link}` : "Você pode confirmar, por favor?",
  ].filter(Boolean).join(" ")
}

/** A escala na ordem das funções do ministério (sem função, ou com uma que não existe mais, no fim) e depois por nome. */
export function ordenarEscala(escala: Assignment[], ministerio: Ministry) {
  const ordem = (f: string) => ministerio.funcoes.indexOf(f) + 1 || 99
  return escala.toSorted((a, b) => ordem(a.funcao) - ordem(b.funcao) || a.funcao.localeCompare(b.funcao, "pt-BR") || a.nome.localeCompare(b.nome, "pt-BR"))
}

/** Pessoas de uma escala agrupadas pela função, na ordem das funções do ministério. Sem quem avisou que não pode. */
export function porFuncao(escala: Assignment[], ministerio: Ministry) {
  const grupos = new Map<string, string[]>()
  for (const a of ordenarEscala(escala, ministerio)) if (a.status !== "recusado") grupos.set(a.funcao, [...(grupos.get(a.funcao) ?? []), a.nome])
  return [...grupos].map(([funcao, nomes]) => ({ funcao, nomes }))
}

/** Eventos com a escala de cada ministério, só os que têm alguém. Base do texto copiado e da folha impressa. */
export const escalasDoMes = (eventos: ChurchEvent[], ministerios: Ministry[], escalas: Assignment[]) =>
  eventos
    .map((evento) => ({
      evento,
      ministerios: ministerios
        .map((m) => ({ nome: m.nome, funcoes: porFuncao(escalas.filter((a) => a.eventoId === evento.id && a.ministerioId === m.id), m) }))
        .filter((m) => m.funcoes.length > 0),
    }))
    .filter((e) => e.ministerios.length > 0)

/** A escala em texto, para colar no grupo do WhatsApp (asterisco = negrito). */
export const textoDaEscala = (titulo: string, dias: ReturnType<typeof escalasDoMes>) =>
  [
    `*${titulo}*`,
    ...dias.map(({ evento, ministerios }) =>
      [
        `*${dia(evento.data)}, ${formatDate(evento.data).slice(0, 5)} às ${evento.hora} · ${evento.titulo}*`,
        ...ministerios.flatMap((m) => [
          ...(ministerios.length > 1 ? [`_${m.nome}_`] : []),
          ...m.funcoes.map((f) => `${f.funcao ? `${f.funcao}: ` : ""}${f.nomes.join(", ")}`),
        ]),
      ].join("\n")
    ),
  ].join("\n\n")

/** Quantas vezes cada pessoa do ministério serve entre duas datas (um culto conta uma vez), de quem mais para quem menos. */
export function participacao(ministerio: Ministry, eventos: ChurchEvent[], escalas: Assignment[], de: string, ate: string) {
  const noPeriodo = new Set(eventos.filter((e) => e.data >= de && e.data <= ate).map((e) => e.id))
  const dele = escalas.filter((a) => a.ministerioId === ministerio.id && noPeriodo.has(a.eventoId))
  const conta = (id: string, recusou: boolean) => new Set(dele.filter((a) => a.membroId === id && (a.status === "recusado") === recusou).map((a) => a.eventoId)).size
  return ministerio.pessoas
    .map((p) => ({ id: p.id, nome: p.nome, vezes: conta(p.id, false), recusas: conta(p.id, true) }))
    .sort((a, b) => b.vezes - a.vezes || a.nome.localeCompare(b.nome, "pt-BR"))
}
