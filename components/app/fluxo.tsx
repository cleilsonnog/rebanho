import { ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart"
import { MONTHS, formatBRL } from "@/lib/format"
import type { Transaction, TransactionType } from "@/lib/types"

// Entradas e saídas por mês, usadas no gráfico do Painel e no do Financeiro.

export const fluxoConfig = {
  entradas: { label: "Entradas", color: "var(--chart-1)" },
  saidas: { label: "Saídas", color: "var(--chart-2)" },
} satisfies ChartConfig

export const somar = (ts: Transaction[], tipo: TransactionType) => ts.filter((t) => t.tipo === tipo).reduce((a, t) => a + t.valor, 0)

/** Total de cada categoria, da maior para a menor. */
export function porCategoria(ts: Transaction[], tipo: TransactionType) {
  const map = new Map<string, number>()
  for (const t of ts.filter((t) => t.tipo === tipo)) map.set(t.categoria, (map.get(t.categoria) ?? 0) + t.valor)
  return [...map.entries()].map(([categoria, valor]) => ({ categoria, valor })).sort((a, b) => b.valor - a.valor)
}

/** Totais de janeiro até o mês `meses` (1 a 12) do ano. */
export const fluxoMensal = (transactions: Transaction[], ano: number, meses: number) =>
  MONTHS.slice(0, meses).map((mes, i) => {
    const doMes = transactions.filter((t) => t.data.startsWith(`${ano}-${String(i + 1).padStart(2, "0")}`))
    return { mes, entradas: somar(doMes, "entrada"), saidas: somar(doMes, "saida") }
  })

/** Função, e não componente: o Recharts só reconhece o próprio Tooltip dentro do gráfico. */
export const fluxoTooltip = () => (
  <ChartTooltip content={<ChartTooltipContent formatter={(v, n) => (
    <div className="flex w-full justify-between gap-4"><span className="text-muted-foreground">{fluxoConfig[n as keyof typeof fluxoConfig].label}</span><span className="font-mono">{formatBRL(Number(v))}</span></div>
  )} />} />
)
