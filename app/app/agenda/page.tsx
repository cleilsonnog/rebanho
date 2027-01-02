"use client"

import * as React from "react"
import { ChevronLeft, ChevronRight, Clock, MapPin, Pencil, Plus, Repeat, Trash2 } from "lucide-react"
import { toast } from "sonner"

import { FormFooter } from "@/components/app/form-footer"
import { PageHeader } from "@/components/app/page-header"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { notify, useFormAction } from "@/hooks/use-form-action"
import { DIAS_SEMANA, MONTHS_LONG, dataDeHoje, formatDate, formatDateLong, parseISO } from "@/lib/format"
import { contarEscalados } from "@/lib/actions/events"
import { canWrite } from "@/lib/permissions"
import { useApp } from "@/lib/store"
import type { ChurchEvent } from "@/lib/types"
import { datasDoEvento, eventSchema, newEventSchema, type Escopo } from "@/lib/validations"
import { cn } from "@/lib/utils"

const TIPO: Record<ChurchEvent["tipo"], { label: string; className: string }> = {
  culto: { label: "Culto", className: "bg-primary/12 text-primary" },
  reuniao: { label: "Reunião", className: "bg-chart-3/15 text-chart-3" },
  evento: { label: "Evento", className: "bg-highlight/25 text-highlight-foreground dark:text-highlight" },
  ensaio: { label: "Ensaio", className: "bg-chart-4/15 text-chart-4" },
  curso: { label: "Curso", className: "bg-success/15 text-success" },
}
const WEEK = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"]
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`

const ESCOPOS: { value: Escopo; label: string }[] = [
  { value: "este", label: "Só esta data" },
  { value: "proximos", label: "Esta e as próximas" },
]

/** Cria ou edita um evento. Novo, pode se repetir toda semana; num que se repete, a mudança vale só para a data ou também para as próximas. */
function EventoForm({ open, onOpenChange, data, evento: atual }: { open: boolean; onOpenChange: (o: boolean) => void; data: string; evento?: ChurchEvent }) {
  const addEvent = useApp((s) => s.addEvent)
  const updateEvent = useApp((s) => s.updateEvent)
  const [tipo, setTipo] = React.useState<ChurchEvent["tipo"]>(atual?.tipo ?? "culto")
  const [dia, setDia] = React.useState(atual?.data ?? data)
  const [repete, setRepete] = React.useState(false)
  const [ate, setAte] = React.useState("")
  const [escopo, setEscopo] = React.useState<Escopo>("este")
  // Ano de 6 dígitos ou data pela metade não entram na conta (e não travam a tela).
  const datas = repete && newEventSchema.shape.data.safeParse(dia).success && ate > dia && ate < `${Number(dia.slice(0, 4)) + 2}` ? datasDoEvento({ data: dia, repetirAte: ate }).length : 0
  const { errors, pending, submit, invalid } = useFormAction()

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    const evento = {
      titulo: String(f.get("titulo")),
      data: String(f.get("data")),
      hora: String(f.get("hora")),
      local: String(f.get("local")),
      descricao: String(f.get("descricao")),
      tipo,
    }
    if (atual)
      return submit(eventSchema, evento, () => updateEvent(atual.id, evento, escopo), (evs) => {
        toast.success(evs.length > 1 ? `${evs.length} datas alteradas` : "Evento alterado")
        onOpenChange(false)
      })
    if (repete && !ate) return void toast.error("Escolha até quando o evento se repete.")
    const novo = { ...evento, repetirAte: repete ? ate : undefined }
    submit(newEventSchema, novo, () => addEvent(novo), (evs) => {
      toast.success(evs.length > 1 ? `${evs.length} datas adicionadas à agenda` : "Evento adicionado à agenda")
      onOpenChange(false)
    })
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader><DialogTitle>{atual ? "Editar evento" : "Novo evento"}</DialogTitle></DialogHeader>
        <form onSubmit={onSubmit} noValidate>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="titulo">Título</FieldLabel>
              <Input {...invalid("titulo")} id="titulo" name="titulo" defaultValue={atual?.titulo} required placeholder="Ex.: Culto de Santa Ceia" />
              <FieldError>{errors.titulo}</FieldError>
            </Field>
            <div className="grid gap-4 sm:grid-cols-[1.5fr_1.1fr_1.1fr]">
              <Field>
                <FieldLabel htmlFor="data">Data</FieldLabel>
                <Input {...invalid("data")} id="data" name="data" type="date" value={dia} onChange={(e) => setDia(e.target.value)} required />
                <FieldError>{errors.data}</FieldError>
              </Field>
              <Field>
                <FieldLabel htmlFor="hora">Hora</FieldLabel>
                <Input {...invalid("hora")} id="hora" name="hora" type="time" defaultValue={atual?.hora ?? "19:00"} required />
                <FieldError>{errors.hora}</FieldError>
              </Field>
              <Field>
                <FieldLabel>Tipo</FieldLabel>
                <Select value={tipo} onValueChange={(v) => setTipo(v as ChurchEvent["tipo"])}>
                  <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>{Object.entries(TIPO).map(([k, v]) => <SelectItem key={k} value={k}>{v.label}</SelectItem>)}</SelectContent>
                </Select>
              </Field>
            </div>
            <Field>
              <FieldLabel htmlFor="local">Local</FieldLabel>
              <Input {...invalid("local")} id="local" name="local" defaultValue={atual?.local ?? "Sede"} required />
              <FieldError>{errors.local}</FieldError>
            </Field>
            <Field>
              <FieldLabel htmlFor="descricao">Descrição</FieldLabel>
              <Textarea {...invalid("descricao")} id="descricao" name="descricao" rows={3} defaultValue={atual?.descricao} />
              <FieldError>{errors.descricao}</FieldError>
            </Field>
            {!atual && (
              <div className="space-y-3 rounded-lg border p-3">
                <label className="flex items-center gap-2 text-sm font-medium">
                  <Checkbox checked={repete} onCheckedChange={(c) => setRepete(c === true)} /> Repetir toda semana
                </label>
                {repete && (
                  <Field>
                    <FieldLabel htmlFor="ate">Até quando</FieldLabel>
                    <Input {...invalid("repetirAte")} id="ate" type="date" min={dia} value={ate} onChange={(e) => setAte(e.target.value)} />
                    {datas > 1 && <FieldDescription>{DIAS_SEMANA[parseISO(dia).getDay()]}, toda semana: {datas} datas.</FieldDescription>}
                    <FieldError>{errors.repetirAte}</FieldError>
                  </Field>
                )}
              </div>
            )}
            {atual?.serieId && (
              <Field>
                <FieldLabel>Este evento se repete toda semana. Mudar:</FieldLabel>
                <RadioGroup value={escopo} onValueChange={(v) => setEscopo(v as Escopo)} className="flex flex-wrap gap-4">
                  {ESCOPOS.map((x) => (
                    <label key={x.value} className="flex items-center gap-2 text-sm"><RadioGroupItem value={x.value} /> {x.label}</label>
                  ))}
                </RadioGroup>
              </Field>
            )}
          </FieldGroup>
          <FormFooter pending={pending} onCancel={() => onOpenChange(false)} />
        </form>
      </DialogContent>
    </Dialog>
  )
}

/** Confere no servidor se há gente escalada (o líder não vê todas as escalas) e pede para confirmar. */
async function confirmarEscalados(id: string, escopo: Escopo) {
  const r = await contarEscalados(id, escopo).catch(() => ({ ok: false as const, error: "Sem conexão com o servidor. Tente de novo." }))
  if (!r.ok) {
    toast.error(r.error)
    return false
  }
  return r.data === 0 || confirm(`${r.data === 1 ? "1 pessoa está escalada" : `${r.data} pessoas estão escaladas`}. Excluir apaga também a escala. Continuar?`)
}

/** Excluir um evento que se repete: só a data escolhida ou também as próximas. */
function ExcluirSerie({ evento, onClose }: { evento?: ChurchEvent; onClose: () => void }) {
  const removeEvent = useApp((s) => s.removeEvent)
  const excluir = async (escopo: Escopo) => {
    onClose()
    if (!(await confirmarEscalados(evento!.id, escopo))) return
    void notify(removeEvent(evento!.id, escopo), escopo === "este" ? "Evento excluído" : "Datas excluídas")
  }
  return (
    <Dialog open={!!evento} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Excluir {evento?.titulo}</DialogTitle>
          <DialogDescription>Este evento se repete toda semana. O que você quer excluir?</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => excluir("este")}>Só {evento && formatDate(evento.data)}</Button>
          <Button variant="destructive" onClick={() => excluir("proximos")}>Esta e as próximas</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export default function AgendaPage() {
  const events = useApp((s) => s.events)
  const removeEvent = useApp((s) => s.removeEvent)
  const pode = useApp((s) => canWrite(s.me.papel, "agenda"))
  const [cursor, setCursor] = React.useState(new Date(dataDeHoje().getFullYear(), dataDeHoje().getMonth(), 1))
  const [selected, setSelected] = React.useState(iso(dataDeHoje()))
  const [form, setForm] = React.useState<{ open: boolean; evento?: ChurchEvent }>({ open: false })
  const [excluindo, setExcluindo] = React.useState<ChurchEvent>()
  const novo = () => setForm({ open: true })

  const porDia = React.useMemo(() => {
    const map = new Map<string, ChurchEvent[]>()
    for (const e of events) map.set(e.data, [...(map.get(e.data) ?? []), e])
    return map
  }, [events])

  const first = new Date(cursor)
  first.setDate(1 - first.getDay())
  const days = Array.from({ length: 42 }, (_, i) => new Date(first.getFullYear(), first.getMonth(), first.getDate() + i))
  const doDia = porDia.get(selected) ?? []
  const move = (n: number) => setCursor((c) => new Date(c.getFullYear(), c.getMonth() + n, 1))

  return (
    <>
      <PageHeader title="Agenda" description="Cultos, reuniões, ensaios e eventos da igreja.">
        {pode && <Button onClick={novo}><Plus /> Novo evento</Button>}
      </PageHeader>

      <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>{MONTHS_LONG[cursor.getMonth()]} {cursor.getFullYear()}</CardTitle>
            <div className="flex gap-1">
              <Button variant="outline" size="icon-sm" onClick={() => move(-1)} aria-label="Mês anterior"><ChevronLeft /></Button>
              <Button variant="outline" size="sm" onClick={() => { setCursor(new Date(dataDeHoje().getFullYear(), dataDeHoje().getMonth(), 1)); setSelected(iso(dataDeHoje())) }}>Hoje</Button>
              <Button variant="outline" size="icon-sm" onClick={() => move(1)} aria-label="Próximo mês"><ChevronRight /></Button>
            </div>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-7 text-center text-xs font-medium text-muted-foreground">
              {WEEK.map((w) => <div key={w} className="py-2">{w}</div>)}
            </div>
            <div className="grid grid-cols-7 overflow-hidden rounded-lg border">
              {days.map((d) => {
                const key = iso(d)
                const evs = porDia.get(key) ?? []
                const outside = d.getMonth() !== cursor.getMonth()
                return (
                  <button
                    key={key}
                    onClick={() => setSelected(key)}
                    className={cn(
                      "flex min-h-16 flex-col gap-1 border-r border-b p-1.5 text-left text-xs transition hover:bg-muted sm:min-h-24 [&:nth-child(7n)]:border-r-0",
                      outside && "bg-muted/40 text-muted-foreground",
                      key === selected && "bg-primary/8 ring-2 ring-primary ring-inset"
                    )}
                  >
                    <span className={cn("flex size-6 items-center justify-center rounded-full", key === iso(dataDeHoje()) && "bg-primary font-semibold text-primary-foreground")}>
                      {d.getDate()}
                    </span>
                    <div className="hidden space-y-0.5 sm:block">
                      {evs.slice(0, 2).map((e) => (
                        <p key={e.id} className={cn("truncate rounded px-1 py-0.5", TIPO[e.tipo].className)}>{e.hora} {e.titulo}</p>
                      ))}
                      {evs.length > 2 && <p className="px-1 text-muted-foreground">+{evs.length - 2}</p>}
                    </div>
                    <div className="flex gap-0.5 sm:hidden">
                      {evs.map((e) => <span key={e.id} className="size-1.5 rounded-full bg-primary" />)}
                    </div>
                  </button>
                )
              })}
            </div>
          </CardContent>
        </Card>

        <Card className="self-start">
          <CardHeader>
            <CardTitle className="text-base first-letter:uppercase">{formatDateLong(selected)}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {doDia.length === 0 && <p className="text-sm text-muted-foreground">Nenhum evento neste dia.</p>}
            {doDia.map((e) => (
              <div key={e.id} className="group rounded-xl border p-3">
                <div className="flex items-start justify-between gap-2">
                  <p className="font-medium">{e.titulo}</p>
                  <Badge className={TIPO[e.tipo].className}>{TIPO[e.tipo].label}</Badge>
                </div>
                <p className="mt-1 flex items-center gap-3 text-xs text-muted-foreground">
                  <span className="flex items-center gap-1"><Clock className="size-3.5" />{e.hora}</span>
                  <span className="flex items-center gap-1"><MapPin className="size-3.5" />{e.local}</span>
                  {e.serieId && <span className="flex items-center gap-1"><Repeat className="size-3.5" />Toda semana</span>}
                </p>
                {e.descricao && <p className="mt-2 text-sm text-muted-foreground">{e.descricao}</p>}
                {pode && (
                  <div className="mt-2 flex gap-1 opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 pointer-coarse:opacity-100">
                    <Button variant="ghost" size="xs" onClick={() => setForm({ open: true, evento: e })}><Pencil /> Editar</Button>
                    <Button
                      variant="ghost"
                      size="xs"
                      className="text-destructive"
                      onClick={async () => {
                        if (e.serieId) return setExcluindo(e)
                        if (confirm("Excluir este evento?") && (await confirmarEscalados(e.id, "este"))) void notify(removeEvent(e.id, "este"), "Evento excluído")
                      }}
                    >
                      <Trash2 /> Remover
                    </Button>
                  </div>
                )}
              </div>
            ))}
            {pode && <Button variant="outline" className="w-full" onClick={novo}><Plus /> Adicionar neste dia</Button>}
          </CardContent>
        </Card>
      </div>

      <EventoForm key={`${form.open}${form.evento?.id}${selected}`} open={form.open && pode} onOpenChange={(open) => setForm({ open })} data={selected} evento={form.evento} />
      <ExcluirSerie evento={excluindo} onClose={() => setExcluindo(undefined)} />
    </>
  )
}
