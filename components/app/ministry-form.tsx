"use client"

import * as React from "react"
import { toast } from "sonner"

import { FormFooter } from "@/components/app/form-footer"
import { MembersMultiPicker } from "@/components/app/members-multi-picker"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { useFormAction } from "@/hooks/use-form-action"
import { useApp, useCongregacoesPermitidas } from "@/lib/store"
import type { Ministry } from "@/lib/types"
import { ministrySchema } from "@/lib/validations"

const TODA = "toda"

export function MinistryFormDialog({ open, onOpenChange, ministry, nome = "" }: {
  open: boolean
  onOpenChange: (open: boolean) => void
  ministry?: Ministry
  /** Nome já preenchido (das sugestões). */
  nome?: string
}) {
  const saveMinistry = useApp((s) => s.saveMinistry)
  const minhaFilial = useApp((s) => s.me.congregacao)
  const filiais = useCongregacoesPermitidas()
  const { errors, pending, submit, invalid } = useFormAction()
  const [d, setD] = React.useState({
    nome: ministry?.nome ?? nome,
    descricao: ministry?.descricao ?? "",
    congregacao: ministry?.congregacao ?? minhaFilial ?? "",
    funcoes: ministry?.funcoes.join(", ") ?? "",
    lideres: ministry?.pessoas.filter((p) => p.lider).map((p) => p.id) ?? [],
    voluntarios: ministry?.pessoas.filter((p) => !p.lider).map((p) => p.id) ?? [],
  })
  const set = <K extends keyof typeof d>(k: K, v: (typeof d)[K]) => setD((s) => ({ ...s, [k]: v }))

  function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    const dados = { ...d, funcoes: d.funcoes.split(/[,;\n]/) }
    submit(ministrySchema, dados, () => saveMinistry(ministry?.id, dados), (salvo) => {
      toast.success(ministry ? "Ministério atualizado" : `${salvo.nome} criado`)
      onOpenChange(false)
    })
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{ministry ? `Editar ${ministry.nome}` : "Novo ministério"}</DialogTitle>
          <DialogDescription>Quem lidera, quem serve e as funções que existem nele.</DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} noValidate>
          <FieldGroup>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="m-nome">Nome</FieldLabel>
                <Input {...invalid("nome")} id="m-nome" placeholder="Ex.: Louvor" value={d.nome} onChange={(e) => set("nome", e.target.value)} />
                <FieldError>{errors.nome}</FieldError>
              </Field>
              {!minhaFilial && filiais.length > 1 && (
                <Field>
                  <FieldLabel>Onde serve</FieldLabel>
                  <Select value={d.congregacao || TODA} onValueChange={(v) => set("congregacao", v === TODA ? "" : v)}>
                    <SelectTrigger className="w-full" aria-label="Onde serve"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value={TODA}>Igreja toda</SelectItem>
                      {filiais.map((f) => <SelectItem key={f} value={f}>Só {f}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </Field>
              )}
            </div>
            <Field>
              <FieldLabel htmlFor="m-desc">Descrição (opcional)</FieldLabel>
              <Textarea {...invalid("descricao")} id="m-desc" rows={2} value={d.descricao} onChange={(e) => set("descricao", e.target.value)} />
              <FieldError>{errors.descricao}</FieldError>
            </Field>
            <Field>
              <FieldLabel htmlFor="m-func">Funções (opcional)</FieldLabel>
              <Input {...invalid("funcoes")} id="m-func" placeholder="Ex.: Voz, Violão, Teclado, Bateria" value={d.funcoes} onChange={(e) => set("funcoes", e.target.value)} />
              <FieldDescription>Separe por vírgula.</FieldDescription>
              <FieldError>{Object.entries(errors).find(([k]) => k.startsWith("funcoes"))?.[1]}</FieldError>
            </Field>
            <Field>
              <FieldLabel>Líderes</FieldLabel>
              <FieldDescription>Se o líder tiver acesso ao sistema (ligado ao cadastro de membro dele), ele vê o nome e o telefone de quem serve aqui.</FieldDescription>
              <MembersMultiPicker value={d.lideres} onChange={(ids) => set("lideres", ids)} max={10} exclude={d.voluntarios} addLabel="Adicionar líder" />
              <FieldError>{errors.lideres}</FieldError>
            </Field>
            <Field>
              <FieldLabel>Voluntários ({d.voluntarios.length})</FieldLabel>
              <MembersMultiPicker value={d.voluntarios} onChange={(ids) => set("voluntarios", ids)} exclude={d.lideres} addLabel="Adicionar voluntário" />
              <FieldError>{errors.voluntarios}</FieldError>
            </Field>
          </FieldGroup>
          <FormFooter pending={pending} onCancel={() => onOpenChange(false)} label={ministry ? "Salvar alterações" : "Criar ministério"} />
        </form>
      </DialogContent>
    </Dialog>
  )
}
