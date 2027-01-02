"use client"

import * as React from "react"
import { Plus, X } from "lucide-react"
import { toast } from "sonner"

import { FormFooter } from "@/components/app/form-footer"
import { MemberPicker } from "@/components/app/member-picker"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { useFormAction } from "@/hooks/use-form-action"
import { ordenarEscala } from "@/lib/escalas"
import { formatDate } from "@/lib/format"
import { useApp } from "@/lib/store"
import type { Assignment, ChurchEvent, Ministry } from "@/lib/types"
import { escalaSchema } from "@/lib/validations"

type Linha = { chave: number; membroId?: string; funcao: string; observacao: string }

let chaves = 0
const linha = (x: Partial<Linha> = {}): Linha => ({ funcao: "", observacao: "", ...x, chave: chaves++ })

/** O Select não aceita valor vazio. */
const SEM_FUNCAO = "-"

/** Monta a escala de um ministério num evento. Nova, já abre uma linha para cada função do ministério. */
export function EscalaForm({ evento, ministerio, onClose }: { evento: ChurchEvent; ministerio: Ministry; onClose: () => void }) {
  const assignments = useApp((s) => s.assignments)
  const events = useApp((s) => s.events)
  const ministries = useApp((s) => s.ministries)
  const save = useApp((s) => s.saveEscala)
  const { pending, submit } = useFormAction()
  const daEscala = (eventoId: string) => ordenarEscala(assignments.filter((a) => a.eventoId === eventoId && a.ministerioId === ministerio.id), ministerio)
  const copiar = (as: Assignment[], comObs: boolean) => as.map((a) => linha({ membroId: a.membroId, funcao: a.funcao, observacao: comObs ? a.observacao : "" }))

  const [linhas, setLinhas] = React.useState<Linha[]>(() => {
    const atual = daEscala(evento.id)
    if (atual.length) return copiar(atual, true)
    return ministerio.funcoes.length ? ministerio.funcoes.map((funcao) => linha({ funcao })) : [linha()]
  })
  const mudar = (k: number, x: Partial<Linha>) => setLinhas((ls) => ls.map((l) => (l.chave === k ? { ...l, ...x } : l)))

  // Quem já estava na escala e saiu do ministério continua podendo ficar.
  const pessoas = React.useMemo(
    () => [...new Map([...assignments.filter((a) => a.eventoId === evento.id && a.ministerioId === ministerio.id).map((a) => ({ id: a.membroId, nome: a.nome })), ...ministerio.pessoas].map((p) => [p.id, p])).values()],
    [assignments, evento.id, ministerio]
  )
  const eventoDe = new Map(events.map((e) => [e.id, e]))
  const nomeDe = new Map(ministries.map((m) => [m.id, m.nome]))
  /** Outros lugares em que a pessoa já serve no mesmo dia (dos ministérios que o usuário vê; o servidor confere os outros). */
  const jaServe = (membroId?: string) =>
    assignments
      .filter((a) => a.membroId === membroId && a.status !== "recusado" && !(a.eventoId === evento.id && a.ministerioId === ministerio.id) && eventoDe.get(a.eventoId)?.data === evento.data)
      .map((a) => `${nomeDe.get(a.ministerioId)}, ${eventoDe.get(a.eventoId)!.hora}`)

  const anteriores = events.filter((e) => e.id !== evento.id && e.data <= evento.data && daEscala(e.id).length > 0).reverse().slice(0, 12)

  function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    const escala = {
      eventoId: evento.id,
      ministerioId: ministerio.id,
      pessoas: linhas.flatMap((l) => (l.membroId ? [{ membroId: l.membroId, funcao: l.funcao, observacao: l.observacao }] : [])),
    }
    submit(escalaSchema, escala, () => save(escala), ({ jaServem }) => {
      toast.success(escala.pessoas.length ? "Escala salva" : "Escala esvaziada")
      if (jaServem.length) toast.warning(`Já ${jaServem.length === 1 ? "serve" : "servem"} em outro ministério neste dia: ${jaServem.join(", ")}`, { duration: 10_000 })
      onClose()
    })
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Escala de {ministerio.nome}</DialogTitle>
          <DialogDescription>{evento.titulo} · {formatDate(evento.data)} às {evento.hora}. Linhas sem pessoa são ignoradas.</DialogDescription>
        </DialogHeader>
        {pessoas.length === 0 ? (
          <p className="text-sm text-muted-foreground">Ninguém serve neste ministério ainda. Inclua as pessoas em Ministérios e volte aqui.</p>
        ) : (
          <form onSubmit={onSubmit} noValidate className="space-y-4">
            {anteriores.length > 0 && (
              <Field>
                <FieldLabel htmlFor="copiar">Copiar de outro dia (opcional)</FieldLabel>
                <Select value="" onValueChange={(id) => setLinhas(copiar(daEscala(id).filter((a) => pessoas.some((p) => p.id === a.membroId)), false))}>
                  <SelectTrigger id="copiar" className="w-full"><SelectValue placeholder="Escolha um evento já escalado" /></SelectTrigger>
                  <SelectContent>
                    {anteriores.map((e) => <SelectItem key={e.id} value={e.id}>{formatDate(e.data)} · {e.titulo}</SelectItem>)}
                  </SelectContent>
                </Select>
              </Field>
            )}
            <ul className="space-y-3">
              {linhas.map((l) => {
                const outros = jaServe(l.membroId)
                return (
                  <li key={l.chave} className="space-y-2 rounded-lg border p-3">
                    <div className="flex items-start gap-2">
                      <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-2">
                        {ministerio.funcoes.length > 0 && (
                          <Select value={l.funcao || SEM_FUNCAO} onValueChange={(f) => mudar(l.chave, { funcao: f === SEM_FUNCAO ? "" : f })}>
                            <SelectTrigger className="w-full" aria-label="Função"><SelectValue /></SelectTrigger>
                            <SelectContent>
                              {[...new Set([...ministerio.funcoes, l.funcao].filter(Boolean))].map((f) => <SelectItem key={f} value={f}>{f}</SelectItem>)}
                              <SelectItem value={SEM_FUNCAO}>Sem função</SelectItem>
                            </SelectContent>
                          </Select>
                        )}
                        <MemberPicker pessoas={pessoas} value={l.membroId} onChange={(membroId) => mudar(l.chave, { membroId })} placeholder="Escolha a pessoa" />
                      </div>
                      <Button type="button" variant="ghost" size="icon-sm" aria-label="Tirar esta linha" onClick={() => setLinhas((ls) => ls.filter((x) => x.chave !== l.chave))}><X /></Button>
                    </div>
                    {l.membroId && (
                      <Input aria-label="Observação" maxLength={200} placeholder="Observação (opcional). Ex.: chegar às 18h" value={l.observacao} onChange={(e) => mudar(l.chave, { observacao: e.target.value })} />
                    )}
                    {outros.length > 0 && <p className="text-xs text-destructive">Já serve neste dia: {outros.join("; ")}</p>}
                  </li>
                )
              })}
            </ul>
            <Button type="button" variant="outline" size="sm" onClick={() => setLinhas((ls) => [...ls, linha()])}><Plus /> Mais uma pessoa</Button>
            <FormFooter pending={pending} onCancel={onClose} label="Salvar escala" />
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}
