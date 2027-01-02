"use client"

import * as React from "react"
import { toast } from "sonner"

import { FormFooter } from "@/components/app/form-footer"
import { MemberPicker } from "@/components/app/member-picker"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { useFormAction } from "@/hooks/use-form-action"
import { formatDate, hojeISO } from "@/lib/format"
import { MOTIVOS_VISITA } from "@/lib/listas"
import { useApp } from "@/lib/store"
import type { Appointment, TipoAtendimento } from "@/lib/types"
import { appointmentSchema, visitSchema } from "@/lib/validations"

/** Quem já aparece como responsável na agenda ou no histórico da igreja, em ordem. */
export function useResponsaveis() {
  const visits = useApp((s) => s.visits)
  const appointments = useApp((s) => s.appointments)
  return React.useMemo(
    () => [...new Set([...appointments, ...visits].map((v) => v.responsavel))].sort((a, b) => a.localeCompare(b, "pt-BR")),
    [visits, appointments]
  )
}

function TipoField({ value, onChange }: { value: TipoAtendimento; onChange: (t: TipoAtendimento) => void }) {
  return (
    <Field>
      <FieldLabel htmlFor="tipo">Tipo</FieldLabel>
      <Select value={value} onValueChange={(v) => onChange(v as TipoAtendimento)}>
        <SelectTrigger id="tipo" className="w-full"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="visita">Visita</SelectItem>
          <SelectItem value="gabinete">Gabinete pastoral</SelectItem>
        </SelectContent>
      </Select>
    </Field>
  )
}

function MotivoField({ value, onChange }: { value: string; onChange: (m: string) => void }) {
  return (
    <Field>
      <FieldLabel htmlFor="motivo">Motivo</FieldLabel>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id="motivo" className="w-full"><SelectValue /></SelectTrigger>
        <SelectContent>{MOTIVOS_VISITA.map((m) => <SelectItem key={m} value={m}>{m}</SelectItem>)}</SelectContent>
      </Select>
    </Field>
  )
}

/** Sugere quem está usando, o pastor da igreja e quem já atendeu. Dá para escrever qualquer nome. */
function ResponsavelField({ value, onChange, error }: { value: string; onChange: (r: string) => void; error?: string }) {
  const eu = useApp((s) => s.me.nome)
  const pastor = useApp((s) => s.church.pastor)
  const jaAtenderam = useResponsaveis()
  return (
    <Field>
      <FieldLabel htmlFor="responsavel">Responsável</FieldLabel>
      <Input
        aria-invalid={error ? true : undefined}
        id="responsavel"
        list="responsaveis"
        required
        placeholder="Quem visita ou atende"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      <datalist id="responsaveis">
        {[...new Set([eu, pastor, ...jaAtenderam].filter(Boolean))].map((r) => <option key={r} value={r} />)}
      </datalist>
      <FieldError>{error}</FieldError>
    </Field>
  )
}

/** Marca uma visita ou gabinete, ou altera um que está na agenda (`atual`). */
export function AgendarDialog({ atual, membroInicial, onClose }: { atual?: Appointment; membroInicial?: string; onClose: () => void }) {
  const save = useApp((s) => s.saveAppointment)
  const eu = useApp((s) => s.me.nome)
  const papel = useApp((s) => s.me.papel)
  const pastor = useApp((s) => s.church.pastor)
  const [membroId, setMembroId] = React.useState(atual?.membroId ?? membroInicial)
  const [tipo, setTipo] = React.useState<TipoAtendimento>(atual?.tipo ?? "visita")
  const [motivo, setMotivo] = React.useState<string>(atual?.motivo ?? MOTIVOS_VISITA[0])
  // A secretaria marca para o pastor; o pastor, para ele mesmo.
  const [responsavel, setResponsavel] = React.useState(atual?.responsavel ?? (papel === "pastor" ? eu : pastor || eu))
  const { errors, pending, submit, invalid } = useFormAction()

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!membroId) return toast.error("Escolha a pessoa")
    const f = new FormData(e.currentTarget)
    const agendamento = {
      membroId,
      tipo,
      motivo,
      responsavel,
      data: String(f.get("data")),
      hora: String(f.get("hora")),
      observacao: String(f.get("observacao")),
    }
    submit(appointmentSchema, agendamento, () => save(atual?.id, agendamento), (a) => {
      toast.success(`${atual ? "Agenda atualizada" : "Agendado"}: ${formatDate(a.data)}${a.hora && ` às ${a.hora}`}`)
      onClose()
    })
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{atual ? "Remarcar ou corrigir" : "Agendar visita ou gabinete"}</DialogTitle>
          <DialogDescription>Só o administrador, a secretaria e o pastor veem esta agenda.</DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} noValidate>
          <FieldGroup>
            <Field>
              <FieldLabel>Pessoa</FieldLabel>
              <MemberPicker value={membroId} onChange={setMembroId} />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <TipoField value={tipo} onChange={setTipo} />
              <MotivoField value={motivo} onChange={setMotivo} />
              <Field>
                <FieldLabel htmlFor="data">Data</FieldLabel>
                <Input {...invalid("data")} id="data" name="data" type="date" min={hojeISO()} defaultValue={atual?.data} required />
                <FieldError>{errors.data}</FieldError>
              </Field>
              <Field>
                <FieldLabel htmlFor="hora">Hora</FieldLabel>
                <Input {...invalid("hora")} id="hora" name="hora" type="time" defaultValue={atual?.hora} />
                <FieldDescription>Deixe vazia se ainda vai combinar.</FieldDescription>
                <FieldError>{errors.hora}</FieldError>
              </Field>
            </div>
            <ResponsavelField value={responsavel} onChange={setResponsavel} error={errors.responsavel} />
            <Field>
              <FieldLabel htmlFor="observacao">Observação (opcional)</FieldLabel>
              <Textarea {...invalid("observacao")} id="observacao" name="observacao" rows={2} defaultValue={atual?.observacao} placeholder="Ex.: vem com o cônjuge, ligar antes" />
              <FieldError>{errors.observacao}</FieldError>
            </Field>
          </FieldGroup>
          <FormFooter pending={pending} onCancel={onClose} label={atual ? "Salvar" : "Agendar"} />
        </form>
      </DialogContent>
    </Dialog>
  )
}

/** Registra o que já aconteceu. Com `agendamento`, vem preenchido e o tira da agenda ao salvar. */
export function RegistrarDialog({ agendamento, membroInicial, onClose }: { agendamento?: Appointment; membroInicial?: string; onClose: () => void }) {
  const addVisit = useApp((s) => s.addVisit)
  const eu = useApp((s) => s.me.nome)
  const nome = useApp((s) => s.members.find((m) => m.id === agendamento?.membroId)?.nome)
  const [membroId, setMembroId] = React.useState(agendamento?.membroId ?? membroInicial)
  const [tipo, setTipo] = React.useState<TipoAtendimento>(agendamento?.tipo ?? "visita")
  const [motivo, setMotivo] = React.useState<string>(agendamento?.motivo ?? MOTIVOS_VISITA[0])
  const [responsavel, setResponsavel] = React.useState(agendamento?.responsavel ?? eu)
  const { errors, pending, submit, invalid } = useFormAction()
  const hoje = hojeISO()

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!membroId) return toast.error("Escolha a pessoa")
    const f = new FormData(e.currentTarget)
    const visita = {
      membroId,
      tipo,
      agendamentoId: agendamento?.id,
      motivo,
      responsavel,
      data: String(f.get("data")),
      notas: String(f.get("notas")),
      proximaVisita: String(f.get("proxima")),
    }
    submit(visitSchema, visita, () => addVisit(visita), ({ proximo }) => {
      toast.success(proximo ? `Registrado. Próximo marcado para ${formatDate(proximo.data)}` : "Registrado no histórico")
      onClose()
    })
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Registrar visita ou gabinete</DialogTitle>
          <DialogDescription>Para o que já aconteceu. Entra no histórico da pessoa{agendamento && " e sai da agenda"}.</DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} noValidate>
          <FieldGroup>
            <Field>
              <FieldLabel>Pessoa</FieldLabel>
              {agendamento ? <p className="text-sm font-medium">{nome}</p> : <MemberPicker value={membroId} onChange={setMembroId} />}
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <TipoField value={tipo} onChange={setTipo} />
              <MotivoField value={motivo} onChange={setMotivo} />
            </div>
            <Field>
              <FieldLabel htmlFor="data">Data</FieldLabel>
              <Input
                {...invalid("data")}
                id="data"
                name="data"
                type="date"
                defaultValue={agendamento && agendamento.data < hoje ? agendamento.data : hoje}
                max={hoje}
                required
              />
              <FieldError>{errors.data}</FieldError>
            </Field>
            <ResponsavelField value={responsavel} onChange={setResponsavel} error={errors.responsavel} />
            <Field>
              <FieldLabel htmlFor="notas">Anotações</FieldLabel>
              <Textarea {...invalid("notas")} id="notas" name="notas" rows={4} required placeholder="O que foi conversado, pedidos de oração, combinados…" />
              <FieldError>{errors.notas}</FieldError>
            </Field>
            <Field>
              <FieldLabel htmlFor="proxima">Marcar o próximo para (opcional)</FieldLabel>
              <Input {...invalid("proximaVisita")} id="proxima" name="proxima" type="date" min={hoje} />
              <FieldDescription>Entra na agenda com a hora a combinar.</FieldDescription>
              <FieldError>{errors.proximaVisita}</FieldError>
            </Field>
          </FieldGroup>
          <FormFooter pending={pending} onCancel={onClose} label="Salvar no histórico" />
        </form>
      </DialogContent>
    </Dialog>
  )
}
