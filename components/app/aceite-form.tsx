"use client"

import * as React from "react"

import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { FieldError } from "@/components/ui/field"
import { aceitarTermos } from "@/lib/actions/termos"

/** A caixa começa desmarcada, e o botão só libera depois de marcada: o aceite tem de ser um gesto da pessoa. */
export function AceiteForm({ para }: { para: "app" | "membro" }) {
  const [estado, enviar, pendente] = React.useActionState(aceitarTermos, undefined)
  const [aceito, setAceito] = React.useState(false)
  return (
    <form action={enviar} className="space-y-4">
      <input type="hidden" name="para" value={para} />
      <div className="flex items-start gap-3 rounded-xl border p-4">
        <Checkbox id="aceito" name="aceito" className="mt-0.5" checked={aceito} onCheckedChange={(c) => setAceito(c === true)} />
        <label htmlFor="aceito" className="text-sm leading-relaxed">
          Li e aceito os{" "}
          <a href="/termos" target="_blank" className="text-primary underline">Termos de Serviço</a> e li a{" "}
          <a href="/privacidade" target="_blank" className="text-primary underline">Política de Privacidade</a>.
        </label>
      </div>
      <FieldError>{estado?.error}</FieldError>
      <Button type="submit" className="w-full" disabled={!aceito || pendente}>{pendente ? "Salvando…" : "Continuar"}</Button>
    </form>
  )
}
