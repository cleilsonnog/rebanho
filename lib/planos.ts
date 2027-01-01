// Planos do Cada Ovelha: todas as funções em todos, muda só o tamanho da igreja (membros ativos).
// Usado no servidor (vale: lib/limite.ts), no painel e no site. Mudou um preço, muda aqui.

export type PlanoId = "semente" | "broto" | "arvore" | "floresta"

export interface Plano {
  id: PlanoId
  nome: string
  /** Máximo de membros ativos; `null` = sem limite. */
  limite: number | null
  /** Preço em reais; 0 = grátis. */
  mes: number
  ano: number
}

export const PLANOS: Plano[] = [
  { id: "semente", nome: "Semente", limite: 100, mes: 0, ano: 0 },
  { id: "broto", nome: "Broto", limite: 300, mes: 39.9, ano: 399 },
  { id: "arvore", nome: "Árvore", limite: 1000, mes: 59.9, ano: 599 },
  { id: "floresta", nome: "Floresta", limite: null, mes: 79.9, ano: 799 },
]

/** Dias para escolher um plano depois de passar do limite; até lá, tudo continua igual. */
export const DIAS_TOLERANCIA = 30

/** Quantos dias antes do fim do plano pago começam os avisos. */
export const DIAS_AVISO = 7

export const planoPorId = (id: PlanoId) => PLANOS.find((p) => p.id === id)!

export const preco = (v: number) => (Number.isInteger(v) ? `R$ ${v}` : `R$ ${v.toFixed(2).replace(".", ",")}`)

export const tamanho = ({ limite }: Plano) =>
  limite === null ? "Sem limite de membros" : `Até ${limite.toLocaleString("pt-BR")} membros ativos`

/** O que o painel recebe do servidor sobre o plano da igreja (datas em ISO). */
export interface PlanoDaIgreja {
  plano: PlanoId
  /** Fim do plano pago; sem data = sem prazo. */
  ate?: string
  /** Quando passou do limite (começo dos 30 dias). */
  limiteDesde?: string
  ativos: number
}

/** Plano que vale hoje (pago vencido volta para o Semente) e como a igreja está em relação ao limite. */
export function situacaoPlano({ plano, ate, limiteDesde, ativos }: PlanoDaIgreja, agora = new Date()) {
  const contratado = planoPorId(plano)
  const dias = ate && plano !== "semente" ? Math.ceil((new Date(ate).getTime() - agora.getTime()) / 86_400_000) : null
  const vencido = dias !== null && dias <= 0
  const vigente = vencido ? planoPorId("semente") : contratado
  const { limite } = vigente
  const prazo = limiteDesde ? new Date(new Date(limiteDesde).getTime() + DIAS_TOLERANCIA * 86_400_000) : null
  const prazoVencido = prazo !== null && prazo <= agora
  return {
    plano: vigente,
    /** Plano pago que vence em até 7 dias ou já venceu; `dias` <= 0 = vencido. */
    renovar: dias !== null && dias <= DIAS_AVISO ? { plano: contratado, dias, vencido } : null,
    ativos,
    excedeu: limite !== null && ativos > limite,
    /** Até quando dá para cadastrar acima do limite. */
    prazo,
    prazoVencido,
    /** Cabem mais `n` membros ativos? Dentro dos 30 dias, sempre. */
    cabem: (n: number) => limite === null || ativos + n <= limite || !prazoVencido,
  }
}
