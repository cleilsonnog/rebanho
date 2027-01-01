"use client"

import * as React from "react"
import { ArrowDownCircle, ArrowUpCircle, Plus, Printer, Target, Trash2, Wallet } from "lucide-react"
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, XAxis, YAxis } from "recharts"
import { toast } from "sonner"

import { AccessGuard } from "@/components/app/access-guard"
import { fluxoConfig, fluxoMensal, fluxoTooltip, somar } from "@/components/app/fluxo"
import { FormFooter } from "@/components/app/form-footer"
import { MemberPicker } from "@/components/app/member-picker"
import { PageHeader, StatCard } from "@/components/app/page-header"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Progress } from "@/components/ui/progress"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { notify, useFormAction } from "@/hooks/use-form-action"
import { FORMA_PAGAMENTO_LABEL, MONTHS_LONG, dataDeHoje, formatAxisBRL, formatBRL, formatDate, hojeISO, lerValor } from "@/lib/format"
import { canWrite } from "@/lib/permissions"
import { CATEGORIAS_ENTRADA, CATEGORIAS_SAIDA } from "@/lib/listas"
import { useApp } from "@/lib/store"
import type { Transaction, TransactionType } from "@/lib/types"
import { transactionSchema } from "@/lib/validations"

const PIE_COLORS = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)", "var(--chart-5)"]
const FORMAS = Object.keys(FORMA_PAGAMENTO_LABEL) as Transaction["formaPagamento"][]

function NovoLancamento({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const add = useApp((s) => s.addTransaction)
  const [tipo, setTipo] = React.useState<TransactionType>("entrada")
  const [categoria, setCategoria] = React.useState<string>("Dízimo")
  const [forma, setForma] = React.useState<Transaction["formaPagamento"]>("pix")
  const [membroId, setMembroId] = React.useState<string>()
  const { errors, pending, submit, invalid } = useFormAction()
  const categorias = tipo === "entrada" ? CATEGORIAS_ENTRADA : CATEGORIAS_SAIDA

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    const lancamento = {
      tipo,
      categoria,
      valor: lerValor(String(f.get("valor"))),
      data: String(f.get("data")),
      descricao: String(f.get("descricao")).trim() || categoria,
      formaPagamento: forma,
      membroId: tipo === "entrada" && categoria === "Dízimo" ? membroId : undefined,
    }
    submit(transactionSchema, lancamento, () => add(lancamento), () => {
      toast.success("Lançamento registrado")
      onOpenChange(false)
    })
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader><DialogTitle>Novo lançamento</DialogTitle></DialogHeader>
        <form onSubmit={onSubmit} noValidate>
          <FieldGroup>
            <Tabs
              value={tipo}
              onValueChange={(v) => {
                setTipo(v as TransactionType)
                setCategoria(v === "entrada" ? "Dízimo" : "Aluguel")
              }}
            >
              <TabsList className="w-full">
                <TabsTrigger value="entrada">Entrada</TabsTrigger>
                <TabsTrigger value="saida">Saída</TabsTrigger>
              </TabsList>
            </Tabs>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field>
                <FieldLabel>Categoria</FieldLabel>
                <Select value={categoria} onValueChange={setCategoria}>
                  <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>{categorias.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
                </Select>
              </Field>
              <Field>
                <FieldLabel htmlFor="valor">Valor (R$)</FieldLabel>
                <Input {...invalid("valor")} id="valor" name="valor" inputMode="decimal" placeholder="0,00" required />
                <FieldError>{errors.valor}</FieldError>
              </Field>
              <Field>
                <FieldLabel htmlFor="data">Data</FieldLabel>
                <Input {...invalid("data")} id="data" name="data" type="date" defaultValue={hojeISO()} required />
                <FieldError>{errors.data}</FieldError>
              </Field>
              <Field>
                <FieldLabel>Forma</FieldLabel>
                <Select value={forma} onValueChange={(v) => setForma(v as typeof forma)}>
                  <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>{FORMAS.map((f) => <SelectItem key={f} value={f}>{FORMA_PAGAMENTO_LABEL[f]}</SelectItem>)}</SelectContent>
                </Select>
              </Field>
            </div>
            {tipo === "entrada" && categoria === "Dízimo" && (
              <Field>
                <FieldLabel>Dizimista</FieldLabel>
                <MemberPicker value={membroId} onChange={setMembroId} />
              </Field>
            )}
            <Field>
              <FieldLabel htmlFor="descricao">Descrição</FieldLabel>
              <Input {...invalid("descricao")} id="descricao" name="descricao" placeholder="Ex.: Oferta do culto de domingo" />
              <FieldError>{errors.descricao}</FieldError>
            </Field>
          </FieldGroup>
          <FormFooter pending={pending} onCancel={() => onOpenChange(false)} />
        </form>
      </DialogContent>
    </Dialog>
  )
}

function FinanceiroContent() {
  const transactions = useApp((s) => s.transactions)
  const members = useApp((s) => s.members)
  const remove = useApp((s) => s.removeTransaction)
  const papel = useApp((s) => s.me.papel)
  const pode = canWrite(papel, "financeiro")
  const [open, setOpen] = React.useState(false)
  const anoAtual = dataDeHoje().getFullYear()
  const [ano, setAno] = React.useState(anoAtual)
  const [mes, setMes] = React.useState(String(dataDeHoje().getMonth() + 1))
  const [filtroTipo, setFiltroTipo] = React.useState<"todos" | TransactionType>("todos")
  const nomes = React.useMemo(() => new Map(members.map((m) => [m.id, m.nome])), [members])

  // Anos com lançamento, mais o atual. No ano atual, os meses vão só até o de hoje.
  const anos = [...new Set([anoAtual, ...transactions.map((t) => Number(t.data.slice(0, 4)))])].sort((a, b) => b - a)
  const meses = ano === anoAtual ? dataDeHoje().getMonth() + 1 : 12
  const prefixo = mes === "ano" ? `${ano}` : `${ano}-${mes.padStart(2, "0")}`
  const periodo = transactions.filter((t) => t.data.startsWith(prefixo))
  const entradas = somar(periodo, "entrada")
  const saidas = somar(periodo, "saida")
  const dizimistas = new Set(periodo.filter((t) => t.categoria === "Dízimo" && t.membroId).map((t) => t.membroId)).size

  const fluxo = fluxoMensal(transactions, ano, meses)

  const porCategoria = (tipo: TransactionType) => {
    const map = new Map<string, number>()
    for (const t of periodo.filter((t) => t.tipo === tipo)) map.set(t.categoria, (map.get(t.categoria) ?? 0) + t.valor)
    return [...map.entries()].map(([categoria, valor]) => ({ categoria, valor })).sort((a, b) => b.valor - a.valor)
  }
  const catEntrada = porCategoria("entrada")
  const catSaida = porCategoria("saida")
  const campanhas = transactions.filter((t) => t.tipo === "entrada" && t.categoria === "Campanha" && t.data.startsWith(`${ano}`))
  const lista = periodo.filter((t) => filtroTipo === "todos" || t.tipo === filtroTipo)

  return (
    <>
      <PageHeader title="Financeiro" description="Dízimos, ofertas, campanhas e despesas da igreja.">
        {anos.length > 1 && (
          <Select value={String(ano)} onValueChange={(v) => { setAno(Number(v)); setMes("ano") }}>
            <SelectTrigger className="w-24" aria-label="Ano"><SelectValue /></SelectTrigger>
            <SelectContent>{anos.map((a) => <SelectItem key={a} value={String(a)}>{a}</SelectItem>)}</SelectContent>
          </Select>
        )}
        <Select value={mes} onValueChange={setMes}>
          <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="ano">Ano de {ano}</SelectItem>
            {MONTHS_LONG.slice(0, meses).map((m, i) => <SelectItem key={m} value={String(i + 1)}>{m}</SelectItem>)}
          </SelectContent>
        </Select>
        <Button variant="outline" onClick={() => window.print()}><Printer /> Relatório</Button>
        <Button onClick={() => setOpen(true)}><Plus /> Lançamento</Button>
      </PageHeader>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Entradas" value={formatBRL(entradas)} icon={ArrowUpCircle} tone="success" />
        <StatCard label="Saídas" value={formatBRL(saidas)} icon={ArrowDownCircle} tone="destructive" />
        <StatCard label="Saldo" value={formatBRL(entradas - saidas)} icon={Wallet} hint={entradas >= saidas ? "Positivo no período" : "Atenção: negativo"} />
        <StatCard label="Dizimistas" value={dizimistas} hint="Pessoas com dízimo lançado" icon={Target} tone="highlight" />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Fluxo mensal</CardTitle>
            <CardDescription>Entradas e saídas em {ano}</CardDescription>
          </CardHeader>
          <CardContent>
            <ChartContainer config={fluxoConfig} className="h-72 w-full">
              <BarChart data={fluxo}>
                <CartesianGrid vertical={false} />
                <XAxis dataKey="mes" tickLine={false} axisLine={false} />
                <YAxis tickLine={false} axisLine={false} width={40} tickFormatter={formatAxisBRL} />
                {fluxoTooltip()}
                <ChartLegend content={<ChartLegendContent />} />
                <Bar dataKey="entradas" fill="var(--color-entradas)" radius={[6, 6, 0, 0]} />
                <Bar dataKey="saidas" fill="var(--color-saidas)" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ChartContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Entradas por categoria</CardTitle>
          </CardHeader>
          <CardContent>
            <ChartContainer config={{ valor: { label: "Valor" } }} className="mx-auto aspect-square h-44">
              <PieChart>
                <ChartTooltip content={<ChartTooltipContent nameKey="categoria" hideLabel formatter={(v, n) => `${n}: ${formatBRL(Number(v))}`} />} />
                <Pie data={catEntrada} dataKey="valor" nameKey="categoria" innerRadius={45} strokeWidth={3}>
                  {catEntrada.map((c, i) => <Cell key={c.categoria} fill={PIE_COLORS[i % PIE_COLORS.length]} />)}
                </Pie>
              </PieChart>
            </ChartContainer>
            <ul className="mt-4 space-y-2 text-sm">
              {catEntrada.map((c, i) => (
                <li key={c.categoria} className="flex items-center justify-between">
                  <span className="flex items-center gap-2"><span className="size-2.5 rounded-full" style={{ background: PIE_COLORS[i % PIE_COLORS.length] }} />{c.categoria}</span>
                  <span className="font-mono text-muted-foreground">{formatBRL(c.valor)}</span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>Campanhas</CardTitle>
            <CardDescription>Entradas da categoria Campanha em {ano}</CardDescription>
          </CardHeader>
          <CardContent>
            <p className="font-heading text-3xl font-semibold">{formatBRL(somar(campanhas, "entrada"))}</p>
            <p className="mt-2 text-sm text-muted-foreground">
              {campanhas.length === 0 ? "Nenhum lançamento neste ano." : `${campanhas.length} ${campanhas.length === 1 ? "lançamento" : "lançamentos"}`}
            </p>
          </CardContent>
        </Card>
        <Card className="lg:col-span-2">
          <CardHeader><CardTitle>Para onde foi o dinheiro</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            {catSaida.map((c) => (
              <div key={c.categoria}>
                <div className="flex justify-between text-sm"><span>{c.categoria}</span><span className="font-mono text-muted-foreground">{formatBRL(c.valor)}</span></div>
                <Progress value={(c.valor / Math.max(1, saidas)) * 100} className="mt-1 h-1.5" />
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      <Card className="mt-4 gap-0 p-0">
        <div className="flex items-center justify-between gap-2 border-b p-4">
          <p className="font-medium">Lançamentos ({lista.length})</p>
          <Tabs value={filtroTipo} onValueChange={(v) => setFiltroTipo(v as typeof filtroTipo)}>
            <TabsList>
              <TabsTrigger value="todos">Todos</TabsTrigger>
              <TabsTrigger value="entrada">Entradas</TabsTrigger>
              <TabsTrigger value="saida">Saídas</TabsTrigger>
            </TabsList>
          </Tabs>
        </div>
        <div className="max-h-[520px] overflow-y-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-4">Data</TableHead>
                <TableHead>Descrição</TableHead>
                <TableHead className="hidden md:table-cell">Categoria</TableHead>
                <TableHead className="hidden md:table-cell">Forma</TableHead>
                <TableHead className="text-right">Valor</TableHead>
                <TableHead className="w-10" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {lista.slice(0, 200).map((t) => (
                <TableRow key={t.id} className="group">
                  <TableCell className="pl-4">{formatDate(t.data)}</TableCell>
                  <TableCell>
                    <p className="font-medium">{t.descricao}</p>
                    {t.membroId && <p className="text-xs text-muted-foreground">{nomes.get(t.membroId)}</p>}
                  </TableCell>
                  <TableCell className="hidden md:table-cell"><Badge variant="secondary">{t.categoria}</Badge></TableCell>
                  <TableCell className="hidden md:table-cell">{FORMA_PAGAMENTO_LABEL[t.formaPagamento]}</TableCell>
                  <TableCell className={`text-right font-mono ${t.tipo === "entrada" ? "text-success" : "text-destructive"}`}>
                    {t.tipo === "entrada" ? "+" : "−"} {formatBRL(t.valor)}
                  </TableCell>
                  <TableCell>
                    <Button variant="ghost" size="icon-sm" className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100" aria-label="Excluir" hidden={!pode} onClick={() => confirm("Excluir lançamento?") && notify(remove(t.id), "Lançamento excluído")}>
                      <Trash2 />
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </Card>

      <NovoLancamento key={String(open)} open={open && pode} onOpenChange={setOpen} />
    </>
  )
}

export default function FinanceiroPage() {
  return (
    <AccessGuard area="financeiro" title="Financeiro">
      <FinanceiroContent />
    </AccessGuard>
  )
}
