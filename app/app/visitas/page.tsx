"use client"

import * as React from "react"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { CalendarCheck, CalendarClock, CalendarPlus, Check, MessageCircle, Pencil, Trash2, UserMinus, X } from "lucide-react"

import { AccessGuard } from "@/components/app/access-guard"
import { AgendarDialog, RegistrarDialog, useResponsaveis } from "@/components/app/atendimento-dialogs"
import { MemberAvatar } from "@/components/app/member-avatar"
import { PageHeader, StatCard } from "@/components/app/page-header"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { notify } from "@/hooks/use-form-action"
import { MONTHS_LONG, TIPO_ATENDIMENTO_LABEL, avisoAgendamento, dataDeHoje, formatDate, hojeISO, parseISO, quando, whatsappLink } from "@/lib/format"
import { canWrite } from "@/lib/permissions"
import { useApp } from "@/lib/store"
import type { Appointment } from "@/lib/types"

type Janela = { tipo: "agendar" | "registrar"; agendamento?: Appointment; membro?: string }

function VisitasContent() {
  const params = useSearchParams()
  const [janela, setJanela] = React.useState<Janela | null>(() => {
    const membro = params.get("membro") ?? undefined
    if (params.get("agendar") === "1") return { tipo: "agendar", membro }
    return params.get("nova") === "1" ? { tipo: "registrar", membro } : null
  })
  const [resp, setResp] = React.useState("todos")
  const responsaveis = useResponsaveis()
  const visits = useApp((s) => s.visits)
  const appointments = useApp((s) => s.appointments)
  const members = useApp((s) => s.members)
  const igreja = useApp((s) => s.church.nome)
  const removeVisit = useApp((s) => s.removeVisit)
  const setAvisado = useApp((s) => s.setAvisado)
  const setConfirmado = useApp((s) => s.setConfirmado)
  const removeAppointment = useApp((s) => s.removeAppointment)
  const pode = useApp((s) => canWrite(s.me.papel, "visitas"))
  const byId = React.useMemo(() => new Map(members.map((m) => [m.id, m])), [members])

  const hoje = hojeISO()
  const doMes = visits.filter((v) => v.data.startsWith(hoje.slice(0, 7))).length
  const visitados = new Set(visits.filter((v) => (dataDeHoje().getTime() - parseISO(v.data).getTime()) / 86_400_000 <= 60).map((v) => v.membroId))
  const afastadosSemVisita = members.filter((m) => m.status === "afastado" && !visitados.has(m.id)).length
  const doResponsavel = (v: { responsavel: string }) => resp === "todos" || v.responsavel === resp
  const agenda = appointments.filter(doResponsavel)
  const lista = visits.filter(doResponsavel)
  const proximos = agenda.filter((a) => a.data >= hoje)
  const faltaAvisar = proximos.filter((a) => !a.avisado).length
  const semResposta = proximos.filter((a) => a.avisado && !a.confirmadoEm).length
  const pendencias = [faltaAvisar && `${faltaAvisar} sem aviso`, semResposta && `${semResposta} sem confirmação`].filter(Boolean).join(" · ")
  const fechar = () => setJanela(null)

  return (
    <>
      <PageHeader title="Visitas e gabinete" description="Marque os próximos atendimentos e guarde o histórico dos que já aconteceram.">
        {pode && <Button variant="outline" onClick={() => setJanela({ tipo: "registrar" })}><Check /> Registrar feita</Button>}
        {pode && <Button onClick={() => setJanela({ tipo: "agendar" })}><CalendarPlus /> Agendar</Button>}
      </PageHeader>

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label={`Atendimentos em ${MONTHS_LONG[dataDeHoje().getMonth()].toLowerCase()}`} value={doMes} icon={CalendarCheck} />
        <StatCard label="Agendados" value={appointments.filter((a) => a.data >= hoje).length} icon={CalendarClock} tone="highlight" />
        <StatCard label="Afastados sem visita (60 dias)" value={afastadosSemVisita} icon={UserMinus} tone="destructive" />
      </div>

      <Card className="mt-4">
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <div>
            <CardTitle>Agenda</CardTitle>
            {pendencias && <p className="mt-1 text-sm text-muted-foreground">{pendencias}</p>}
          </div>
          <Select value={resp} onValueChange={setResp}>
            <SelectTrigger className="w-48" aria-label="Responsável"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Todos responsáveis</SelectItem>
              {responsaveis.map((r) => <SelectItem key={r} value={r}>{r}</SelectItem>)}
            </SelectContent>
          </Select>
        </CardHeader>
        <CardContent className="space-y-3">
          {agenda.length === 0 && <p className="text-sm text-muted-foreground">Nada agendado.</p>}
          {agenda.map((a) => {
            const m = byId.get(a.membroId)
            if (!m) return null
            return (
              <div key={a.id} className="flex flex-col gap-3 rounded-xl border p-4 sm:flex-row sm:items-center">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-primary">{quando(a)}</span>
                    {!a.hora && <span className="text-xs text-muted-foreground">hora a combinar</span>}
                    {a.data < hoje && <Badge variant="destructive">Já passou: registre ou remarque</Badge>}
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-2">
                    <Link href={`/app/membros/${m.id}`} className="font-medium hover:underline">{m.nome}</Link>
                    <Badge variant="outline">{TIPO_ATENDIMENTO_LABEL[a.tipo]}</Badge>
                    <Badge variant="secondary">{a.motivo}</Badge>
                  </div>
                  <p className="text-xs text-muted-foreground">{[a.responsavel, a.tipo === "visita" && m.endereco.bairro, m.telefone || "sem telefone"].filter(Boolean).join(" · ")}</p>
                  {a.observacao && <p className="mt-1 text-sm">{a.observacao}</p>}
                  {a.data >= hoje && (
                    <div className="mt-2 flex flex-wrap gap-x-5 gap-y-2 text-sm">
                      <label className="flex items-center gap-2">
                        <Checkbox checked={!!a.avisado} disabled={!pode} onCheckedChange={(c) => notify(setAvisado(a.id, c === true))} />
                        {a.avisado ? `Avisado em ${formatDate(a.avisado.em)} por ${a.avisado.por}` : "Falta avisar"}
                      </label>
                      <label className="flex items-center gap-2">
                        <Checkbox checked={!!a.confirmadoEm} disabled={!pode} onCheckedChange={(c) => notify(setConfirmado(a.id, c === true))} />
                        {a.confirmadoEm ? `Confirmou em ${formatDate(a.confirmadoEm)}` : "Falta confirmar"}
                      </label>
                    </div>
                  )}
                </div>
                {pode && (
                  <div className="flex shrink-0 flex-wrap gap-1">
                    {a.data >= hoje && m.telefone && (
                      <Button size="sm" variant={a.avisado ? "ghost" : "outline"} asChild>
                        <a onClick={() => notify(setAvisado(a.id, true), "Marcado como avisado. Se não enviou, desmarque.")} href={whatsappLink(m.telefone, avisoAgendamento(a, m.nome, igreja))} target="_blank" rel="noreferrer" aria-label={`Avisar ${m.nome} pelo WhatsApp`}>
                          <MessageCircle /> {a.avisado ? "Avisar de novo" : "Avisar"}
                        </a>
                      </Button>
                    )}
                    {a.data <= hoje && (
                      <Button size="sm" variant="outline" onClick={() => setJanela({ tipo: "registrar", agendamento: a })}><Check /> Registrar</Button>
                    )}
                    <Button size="sm" variant="ghost" onClick={() => setJanela({ tipo: "agendar", agendamento: a })}><Pencil /> Remarcar</Button>
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      aria-label={`Cancelar o agendamento de ${m.nome}`}
                      title="Cancelar"
                      onClick={() => confirm(`Cancelar o agendamento de ${m.nome}?`) && notify(removeAppointment(a.id), "Agendamento cancelado")}
                    >
                      <X />
                    </Button>
                  </div>
                )}
              </div>
            )
          })}
        </CardContent>
      </Card>

      <Card className="mt-4">
        <CardHeader><CardTitle>Histórico</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {lista.length === 0 && <p className="text-sm text-muted-foreground">Nada registrado.</p>}
          {lista.map((v) => {
            const m = byId.get(v.membroId)
            if (!m) return null
            return (
              <div key={v.id} className="group rounded-xl border p-4">
                <div className="flex items-start gap-3">
                  <MemberAvatar nome={m.nome} className="size-9" />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link href={`/app/membros/${m.id}`} className="font-medium hover:underline">{m.nome}</Link>
                      {v.tipo === "gabinete" && <Badge variant="outline">Gabinete</Badge>}
                      <Badge variant="secondary">{v.motivo}</Badge>
                    </div>
                    <p className="text-xs text-muted-foreground">{[formatDate(v.data), v.responsavel, m.endereco.bairro].filter(Boolean).join(" · ")}</p>
                    <p className="mt-2 text-sm">{v.notas}</p>
                    {v.proximaVisita && (
                      <p className="mt-2 flex items-center gap-1 text-xs text-primary"><CalendarClock className="size-3.5" /> Combinado voltar em {formatDate(v.proximaVisita)}</p>
                    )}
                  </div>
                  {pode && (
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100"
                      aria-label="Excluir do histórico"
                      onClick={() => confirm("Excluir este registro do histórico?") && notify(removeVisit(v.id), "Registro excluído")}
                    >
                      <Trash2 />
                    </Button>
                  )}
                </div>
              </div>
            )
          })}
        </CardContent>
      </Card>

      {pode && janela?.tipo === "agendar" && <AgendarDialog atual={janela.agendamento} membroInicial={janela.membro} onClose={fechar} />}
      {pode && janela?.tipo === "registrar" && <RegistrarDialog agendamento={janela.agendamento} membroInicial={janela.membro} onClose={fechar} />}
    </>
  )
}

export default function VisitasPage() {
  return (
    <AccessGuard area="visitas" title="Visitas e gabinete">
      <React.Suspense>
        <VisitasContent />
      </React.Suspense>
    </AccessGuard>
  )
}
