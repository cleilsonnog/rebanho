"use client"

import { ChurchLogo } from "@/components/app/church-logo"
import { fluxoMensal, porCategoria, somar } from "@/components/app/fluxo"
import { PrintArea } from "@/components/app/print-area"
import { MONTHS_LONG, formatBRL, formatDate, hojeISO } from "@/lib/format"
import { useApp } from "@/lib/store"
import type { Transaction } from "@/lib/types"

const celula = "border-b border-gray-300 py-1"
const numero = `${celula} text-right tabular-nums`

function Categorias({ titulo, itens, total }: { titulo: string; itens: ReturnType<typeof porCategoria>; total: number }) {
  return (
    <section className="break-inside-avoid">
      <h2 className="text-lg font-semibold">{titulo}</h2>
      <table className="mt-2 w-full text-sm">
        <tbody>
          {itens.map((c) => (
            <tr key={c.categoria}><td className={celula}>{c.categoria}</td><td className={numero}>{formatBRL(c.valor)}</td></tr>
          ))}
          {itens.length === 0 && <tr><td className={celula} colSpan={2}>Nenhum lançamento.</td></tr>}
          <tr className="font-semibold"><td className="py-1">Total</td><td className="py-1 text-right tabular-nums">{formatBRL(total)}</td></tr>
        </tbody>
      </table>
    </section>
  )
}

/**
 * Relatório para assembleia, do período escolhido na tela: preto no branco, só totais. Nome de dizimista não sai
 * de propósito, porque a folha circula entre os membros. `mes` é "ano" ou o número do mês (1 a 12).
 */
export function RelatorioFinanceiro({ periodo, ano, mes }: { periodo: Transaction[]; ano: number; mes: string }) {
  const igreja = useApp((s) => s.church.nome)
  const entradas = somar(periodo, "entrada")
  const saidas = somar(periodo, "saida")
  const meses = mes === "ano" ? fluxoMensal(periodo, ano, 12).map((m, i) => ({ ...m, mes: MONTHS_LONG[i] })).filter((m) => m.entradas || m.saidas) : []

  return (
    <PrintArea>
      <article className="bg-white p-8 font-sans text-black">
        <header className="flex items-center gap-4 border-b-2 border-black pb-3">
          <ChurchLogo className="h-14 w-auto max-w-32" />
          <div>
            <p className="text-sm">{igreja}</p>
            <h1 className="text-2xl font-bold">Relatório financeiro</h1>
            <p>{mes === "ano" ? `Ano de ${ano}` : `${MONTHS_LONG[Number(mes) - 1]} de ${ano}`}</p>
          </div>
          <p className="ml-auto self-end text-xs text-gray-600">Emitido em {formatDate(hojeISO())}</p>
        </header>

        <dl className="mt-6 grid grid-cols-3 gap-4">
          {[["Entradas", entradas], ["Saídas", saidas], ["Saldo do período", entradas - saidas]].map(([nome, valor]) => (
            <div key={nome} className="rounded-md border border-gray-400 p-3">
              <dt className="text-sm">{nome}</dt>
              <dd className="text-lg font-semibold tabular-nums">{formatBRL(Number(valor))}</dd>
            </div>
          ))}
        </dl>

        <div className="mt-6 grid grid-cols-2 gap-8">
          <Categorias titulo="Entradas por categoria" itens={porCategoria(periodo, "entrada")} total={entradas} />
          <Categorias titulo="Saídas por categoria" itens={porCategoria(periodo, "saida")} total={saidas} />
        </div>

        {meses.length > 0 && (
          <section className="mt-6 break-inside-avoid">
            <h2 className="text-lg font-semibold">Mês a mês</h2>
            <table className="mt-2 w-full text-sm">
              <thead>
                <tr><th className={`${celula} text-left`}>Mês</th><th className={numero}>Entradas</th><th className={numero}>Saídas</th><th className={numero}>Saldo</th></tr>
              </thead>
              <tbody>
                {meses.map((m) => (
                  <tr key={m.mes}><td className={celula}>{m.mes}</td><td className={numero}>{formatBRL(m.entradas)}</td><td className={numero}>{formatBRL(m.saidas)}</td><td className={numero}>{formatBRL(m.entradas - m.saidas)}</td></tr>
                ))}
              </tbody>
            </table>
          </section>
        )}
      </article>
    </PrintArea>
  )
}
