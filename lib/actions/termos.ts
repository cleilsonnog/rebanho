"use server"

import { redirect } from "next/navigation"

import { ActionError } from "../church"
import { contaLogada } from "../login"
import { limitar } from "../rate-limit"
import { guardarAceite } from "../termos"

/** Tela /aceite: guarda o aceite e volta para onde a pessoa ia. Para `useActionState`. */
export async function aceitarTermos(_: { error?: string } | undefined, form: FormData) {
  const conta = await contaLogada()
  if (!conta) redirect("/entrar")
  if (form.get("aceito") !== "on") return { error: "Marque a caixa para continuar." }
  try {
    await limitar("aceite", conta.userId)
    await guardarAceite(conta.userId, conta.emails[0] ?? "")
  } catch (e) {
    if (e instanceof ActionError) return { error: e.message }
    console.error("[aceitarTermos]", e)
    return { error: "Não foi possível salvar. Tente de novo." }
  }
  redirect(form.get("para") === "membro" ? "/membro" : "/app")
}
