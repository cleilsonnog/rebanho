"use client"

import * as React from "react"
import Link from "next/link"
import { ChevronLeft, ChevronRight, Copy, MessageCircle, Pencil, Printer } from "lucide-react"
import { toast } from "sonner"

import { EscalaForm } from "@/components/app/escala-form"
import { PageHeader } from "@/components/app/page-header"
import { PrintArea } from "@/components/app/print-area"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { notify } from "@/hooks/use-form-action"
import { STATUS_ESCALA_LABEL, avisoEscala, escalasDoMes, ordenarEscala, participacao, textoDaEscala } from "@/lib/escalas"
import { DIAS_SEMANA, MONTHS_LONG, dataDeHoje, formatDate, hojeISO, parseISO, whatsappLink } from "@/lib/format"
import { linkDaIgreja } from "@/lib/links"
import { canWrite } from "@/lib/permissions"
import { useApp } from "@/lib/store"
import type { Assignment, AssignmentStatus, ChurchEvent, Ministry } from "@/lib/types"
import { cn } from "@/lib/utils"

const COR: Record<AssignmentStatus, string> = {
  pendente: "text-muted-foreground",
  confirmado: "text-success",
  recusado: "text-destructive",
}

/** Uma pessoa escalada: a resposta dela, que dá para anotar por quem não usa o portal, e o aviso pelo WhatsApp. */
function Escalado({ a, evento, ministerio, pode }: { a: Assignment; evento: ChurchEvent; ministerio: Ministry; pode: boolean }) {
  const church = useApp((s) => s.church)
  const update = useApp((s) => s.updateEscalado)
  const futuro = evento.data >= hojeISO()
  const aviso = () => whatsappLink(a.telefone, avisoEscala(a, evento, ministerio.nome, church.nome, a.portal ? linkDaIgreja(church, "membro") : undefined))
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
      <div className="min-w-0 flex-1 basis-48">
        <p className={cn("truncate", a.status === "recusado" && "line-through opacity-70")}>
          {a.funcao && <span className="text-muted-foreground">{a.funcao}: </span>}<span className="font-medium">{a.nome}</span>
        </p>
        {(a.observacao || a.motivo) && <p className="text-xs text-muted-foreground">{[a.observacao, a.motivo && `Motivo: ${a.motivo}`].filter(Boolean).join(" · ")}</p>}
      </div>
      {pode ? (
        <Select value={a.status} onValueChange={(s) => notify(update({ id: a.id, status: s as AssignmentStatus }))}>
          <SelectTrigger size="sm" className={cn("w-36", COR[a.status])} aria-label={`Resposta de ${a.nome}`}><SelectValue /></SelectTrigger>
          <SelectContent>
            {(Object.keys(STATUS_ESCALA_LABEL) as AssignmentStatus[]).map((s) => <SelectItem key={s} value={s}>{STATUS_ESCALA_LABEL[s]}</SelectItem>)}
          </SelectContent>
        </Select>
      ) : (
        <span className={cn("text-xs font-medium", COR[a.status])}>{STATUS_ESCALA_LABEL[a.status]}</span>
      )}
      {pode && futuro && a.status !== "recusado" && (
        a.telefone ? (
          <Button size="sm" variant={a.avisadoEm || a.status === "confirmado" ? "ghost" : "outline"} asChild>
            {/* O endereço do portal só existe no navegador: o link é montado no toque. */}
            <a
              href={whatsappLink(a.telefone)}
              target="_blank"
              rel="noreferrer"
              title={a.avisadoEm && `Avisado em ${formatDate(a.avisadoEm)}`}
              onClick={(e) => {
                e.currentTarget.href = aviso()
                void notify(update({ id: a.id, avisado: true }))
              }}
            >
              <MessageCircle /> {a.avisadoEm ? `Avisado ${formatDate(a.avisadoEm).slice(0, 5)}` : "Avisar"}
            </a>
          </Button>
        ) : (
          <span className="text-xs text-muted-foreground">sem telefone</span>
        )
      )}
    </li>
  )
}

export default function EscalasPage() {
  const events = useApp((s) => s.events)
  const ministries = useApp((s) => s.ministries)
  const assignments = useApp((s) => s.assignments)
  const me = useApp((s) => s.me)
  const igreja = useApp((s) => s.church.nome)
  const [cursor, setCursor] = React.useState(() => hojeISO().slice(0, 7))
  const [escolhido, setEscolhido] = React.useState(ministries.length === 1 ? ministries[0].id : "todos")
  const [passados, setPassados] = React.useState(false)
  const [form, setForm] = React.useState<{ evento: ChurchEvent; ministerio: Ministry }>()

  // Quem é de uma filial só escala nos ministérios dela; os da igreja toda são da sede.
  const podeEm = (m: Ministry) => canWrite(me.papel, "escalas") && (!me.congregacao || m.congregacao === me.congregacao)
  const unico = ministries.find((m) => m.id === escolhido)
  const visiveis = unico ? [unico] : ministries
  const [ano, mes] = cursor.split("-").map(Number)
  const mudarMes = (n: number) => {
    const d = new Date(ano, mes - 1 + n, 1)
    setCursor(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`)
  }
  const hoje = hojeISO()
  const doMes = events.filter((e) => e.data.startsWith(cursor))
  const jaForam = doMes.filter((e) => e.data < hoje).length
  const naTela = passados || cursor !== hoje.slice(0, 7) ? doMes : doMes.filter((e) => e.data >= hoje)
  const resumo = escalasDoMes(doMes, visiveis, assignments)
  const titulo = `${unico ? `Escala de ${unico.nome}` : "Escalas"}, ${MONTHS_LONG[mes - 1].toLowerCase()} de ${ano}`

  // Três meses terminando no mês aberto.
  const inicio = new Date(ano, mes - 3, 1)
  const de = `${inicio.getFullYear()}-${String(inicio.getMonth() + 1).padStart(2, "0")}-01`

  if (ministries.length === 0)
    return (
      <>
        <PageHeader title="Escalas" />
        <Card>
          <CardContent className="py-12 text-center text-muted-foreground">
            {canWrite(me.papel, "ministerios") ? (
              <>As escalas são montadas por ministério. <Link href="/app/ministerios" className="text-primary hover:underline">Cadastre o primeiro</Link>.</>
            ) : (
              "Você não é líder de nenhum ministério. Peça à secretaria para colocar você como líder."
            )}
          </CardContent>
        </Card>
      </>
    )

  return (
    <>
      <PageHeader title="Escalas" description="Quem serve em cada culto e evento, e quem já confirmou.">
        <Button
          variant="outline"
          disabled={resumo.length === 0}
          onClick={() => navigator.clipboard.writeText(textoDaEscala(titulo, resumo)).then(() => toast.success("Escala copiada. Cole no grupo do WhatsApp."), () => toast.error("Não foi possível copiar."))}
        >
          <Copy /> Copiar o mês
        </Button>
        <Button variant="outline" disabled={resumo.length === 0} onClick={() => window.print()}><Printer /> Imprimir</Button>
      </PageHeader>

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-1">
          <Button variant="outline" size="icon-sm" onClick={() => mudarMes(-1)} aria-label="Mês anterior"><ChevronLeft /></Button>
          <span className="min-w-36 text-center font-medium">{MONTHS_LONG[mes - 1]} {ano}</span>
          <Button variant="outline" size="icon-sm" onClick={() => mudarMes(1)} aria-label="Próximo mês"><ChevronRight /></Button>
        </div>
        {ministries.length > 1 && (
          <Select value={unico ? escolhido : "todos"} onValueChange={setEscolhido}>
            <SelectTrigger className="w-56" aria-label="Ministério"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Todos os ministérios</SelectItem>
              {ministries.map((m) => <SelectItem key={m.id} value={m.id}>{m.nome}</SelectItem>)}
            </SelectContent>
          </Select>
        )}
        {jaForam > 0 && cursor === hoje.slice(0, 7) && (
          <Button variant="ghost" size="sm" onClick={() => setPassados((p) => !p)}>{passados ? "Esconder os que já foram" : `Mostrar os que já foram (${jaForam})`}</Button>
        )}
      </div>

      <div className="space-y-4">
        {naTela.length === 0 && (
          <Card>
            <CardContent className="py-10 text-center text-muted-foreground">
              Nenhum evento {doMes.length ? "daqui até o fim do mês" : "neste mês"}. Crie os cultos na <Link href="/app/agenda" className="text-primary hover:underline">Agenda</Link>; dá para repetir toda semana.
            </CardContent>
          </Card>
        )}
        {naTela.map((e) => {
          const doEvento = assignments.filter((a) => a.eventoId === e.id)
          const comGente = visiveis.filter((m) => doEvento.some((a) => a.ministerioId === m.id))
          const faltam = visiveis.filter((m) => podeEm(m) && !comGente.includes(m))
          return (
            <Card key={e.id}>
              <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle>{e.titulo}</CardTitle>
                  <CardDescription>{DIAS_SEMANA[parseISO(e.data).getDay()]}, {formatDate(e.data)} às {e.hora} · {e.local}</CardDescription>
                </div>
                {faltam.length === 1 && (
                  <Button size="sm" onClick={() => setForm({ evento: e, ministerio: faltam[0] })}><Pencil /> Escalar {faltam[0].nome}</Button>
                )}
                {faltam.length > 1 && (
                  <Select value="" onValueChange={(id) => setForm({ evento: e, ministerio: faltam.find((m) => m.id === id)! })}>
                    <SelectTrigger size="sm" className="w-48" aria-label={`Escalar ministério em ${e.titulo}`}><SelectValue placeholder="Escalar ministério…" /></SelectTrigger>
                    <SelectContent>{faltam.map((m) => <SelectItem key={m.id} value={m.id}>{m.nome}</SelectItem>)}</SelectContent>
                  </Select>
                )}
              </CardHeader>
              <CardContent className="space-y-4">
                {comGente.length === 0 && <p className="text-sm text-muted-foreground">Ninguém escalado ainda.</p>}
                {comGente.map((m) => {
                  const escala = ordenarEscala(doEvento.filter((a) => a.ministerioId === m.id), m)
                  const conf = escala.filter((a) => a.status === "confirmado").length
                  const nao = escala.filter((a) => a.status === "recusado").length
                  return (
                    <section key={m.id} className="rounded-xl border p-4">
                      <div className="mb-3 flex flex-wrap items-center gap-2">
                        <h3 className="font-semibold">{m.nome}</h3>
                        <Badge variant="secondary">{conf} de {escala.length} {escala.length === 1 ? "confirmou" : "confirmaram"}</Badge>
                        {nao > 0 && <Badge variant="destructive">{nao} {nao === 1 ? "não pode" : "não podem"}</Badge>}
                        {podeEm(m) && <Button size="sm" variant="ghost" className="ml-auto" onClick={() => setForm({ evento: e, ministerio: m })}><Pencil /> Editar</Button>}
                      </div>
                      <ul className="space-y-3">{escala.map((a) => <Escalado key={a.id} a={a} evento={e} ministerio={m} pode={podeEm(m)} />)}</ul>
                    </section>
                  )
                })}
              </CardContent>
            </Card>
          )
        })}
      </div>

      {unico && unico.pessoas.length > 0 && (
        <Card className="mt-4">
          <CardHeader>
            <CardTitle>Quem mais e quem menos serve</CardTitle>
            <CardDescription>{unico.nome}, de {MONTHS_LONG[inicio.getMonth()].toLowerCase()} a {MONTHS_LONG[mes - 1].toLowerCase()}. Conta os eventos em que a pessoa foi escalada.</CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader><TableRow><TableHead>Pessoa</TableHead><TableHead className="text-right">Escalas</TableHead><TableHead className="text-right">Não pôde</TableHead></TableRow></TableHeader>
              <TableBody>
                {participacao(unico, events, assignments, de, `${cursor}-31`).map((p) => (
                  <TableRow key={p.id}>
                    <TableCell>{p.nome}</TableCell>
                    <TableCell className="text-right tabular-nums">{p.vezes}</TableCell>
                    <TableCell className="text-right tabular-nums">{p.recusas}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      <PrintArea>
        <div className="p-8 text-black">
          <h1 className="text-xl font-bold">{titulo}</h1>
          <p className="text-sm">{igreja} · impresso em {dataDeHoje().toLocaleDateString("pt-BR")}</p>
          {resumo.map(({ evento, ministerios }) => (
            <section key={evento.id} className="mt-5 break-inside-avoid border-t border-black/30 pt-2">
              <h2 className="font-semibold">{DIAS_SEMANA[parseISO(evento.data).getDay()]}, {formatDate(evento.data)} às {evento.hora} · {evento.titulo}</h2>
              {ministerios.map((m) => (
                <div key={m.nome} className="mt-1 text-sm">
                  {!unico && <p className="font-medium">{m.nome}</p>}
                  {m.funcoes.map((f) => <p key={f.funcao}>{f.funcao && `${f.funcao}: `}{f.nomes.join(", ")}</p>)}
                </div>
              ))}
            </section>
          ))}
        </div>
      </PrintArea>

      {form && <EscalaForm evento={form.evento} ministerio={form.ministerio} onClose={() => setForm(undefined)} />}
    </>
  )
}
