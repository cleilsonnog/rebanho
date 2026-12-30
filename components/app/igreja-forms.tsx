"use client"

import * as React from "react"
import { ChevronRight, Church, ImageUp } from "lucide-react"
import { toast } from "sonner"

import { LogoImg } from "@/components/app/church-logo"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { criarIgreja, escolherIgreja } from "@/lib/actions/igreja"
import { reduzirLogo } from "@/lib/imagem"

/** Botão que abre uma das igrejas da conta no painel. */
export function AbrirIgreja({ id, nome, logoUrl, detalhe, desativado }: { id: string; nome: string; logoUrl?: string; detalhe: string; desativado?: boolean }) {
  const [pendente, iniciar] = React.useTransition()
  return (
    <button
      type="button"
      disabled={pendente}
      onClick={() =>
        iniciar(async () => {
          const r = await escolherIgreja(id)
          if (r?.error) toast.error(r.error)
        })
      }
      className="flex w-full items-center gap-3 rounded-lg border bg-background p-3 text-left hover:border-primary/50 disabled:opacity-60"
    >
      <LogoImg church={{ nome, logoUrl }} className="size-9 shrink-0" fallback={<Church className="size-5 shrink-0 text-primary" />} />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{nome}</span>
        <span className="block text-xs text-muted-foreground">{desativado ? "Acesso desativado pelo administrador" : detalhe}</span>
      </span>
      <ChevronRight className="size-4 text-muted-foreground" />
    </button>
  )
}

/** Cadastro de igreja nova, já com o WhatsApp e a logo (opcionais): quem cadastra vira o administrador. */
export function CriarIgreja() {
  const [estado, enviar, pendente] = React.useActionState(criarIgreja, undefined)
  const [nome, setNome] = React.useState("")
  const [telefone, setTelefone] = React.useState("")
  const erroNome = estado?.campo ? undefined : estado?.error
  const erroTelefone = estado?.campo ? estado.error : undefined
  const [logo, setLogo] = React.useState<{ arquivo: File; previa: string }>()
  const input = React.useRef<HTMLInputElement>(null)

  async function escolher(file?: File) {
    if (!file) return
    try {
      const arquivo = await reduzirLogo(file)
      if (logo) URL.revokeObjectURL(logo.previa)
      setLogo({ arquivo, previa: URL.createObjectURL(arquivo) })
    } catch {
      toast.error("Não foi possível ler essa imagem. Tente outra.")
    }
  }

  return (
    <form
      action={(form) => {
        if (logo) form.set("logo", logo.arquivo)
        enviar(form)
      }}
      className="space-y-3"
    >
      <Field>
        <FieldLabel htmlFor="nova-igreja">Nome da igreja</FieldLabel>
        <Input id="nova-igreja" name="nome" value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: Igreja Batista Esperança" aria-invalid={erroNome ? true : undefined} required />
        <FieldError>{erroNome}</FieldError>
      </Field>
      <Field>
        <FieldLabel htmlFor="nova-igreja-tel">WhatsApp da igreja <span className="font-normal text-muted-foreground">(opcional)</span></FieldLabel>
        <Input id="nova-igreja-tel" name="telefone" type="tel" value={telefone} onChange={(e) => setTelefone(e.target.value)} placeholder="(62) 99999-9999" aria-invalid={erroTelefone ? true : undefined} />
        <FieldError>{erroTelefone}</FieldError>
        <FieldDescription>Para ajudarmos vocês a começar. Sai também nas carteirinhas; dá para mudar em Configurações.</FieldDescription>
      </Field>
      <div className="flex items-center gap-3">
        <div className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border bg-muted/40">
          <LogoImg church={{ nome: "sua igreja", logoUrl: logo?.previa }} className="size-full p-1" fallback={<ImageUp className="size-5 text-muted-foreground" />} />
        </div>
        <div className="space-y-1">
          {/* Sem `name`: vai no envio só a imagem já reduzida. */}
          <input
            ref={input}
            type="file"
            aria-label="Logo da igreja"
            accept="image/png,image/jpeg,image/webp"
            className="sr-only"
            tabIndex={-1}
            onChange={(e) => escolher(e.target.files?.[0])}
          />
          <Button type="button" variant="outline" size="sm" onClick={() => input.current?.click()}>
            <ImageUp /> {logo ? "Trocar logo" : "Enviar logo"}
          </Button>
          <p className="text-xs text-muted-foreground">Opcional. Aparece na tela de entrada e no sistema.</p>
        </div>
      </div>
      <Button type="submit" className="w-full" disabled={pendente}>{pendente ? "Cadastrando…" : "Cadastrar e começar"}</Button>
    </form>
  )
}
