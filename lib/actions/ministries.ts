"use server"

import type { z } from "zod"

import { secureAction } from "../action"
import { ActionError, type Session } from "../church"
import { db } from "../db"
import { assertMembers, filialDe, loadFiliais, membrosScope, ministryInclude, toMinistry } from "../data"
import { simplificar } from "../importacao"
import { idSchema, ministrySchema } from "../validations"

/** Ministério que o usuário pode alterar: quem é de uma filial, só os da filial (os da igreja toda são da sede). */
async function editavel({ church, user }: Session, id: string) {
  const filial = filialDe(user)
  const m = await db.ministry.findFirst({ where: { id, churchId: church.id, ...(filial && { congregationId: filial }) } })
  if (!m) throw new ActionError("Você só pode alterar os ministérios da sua filial.")
  return m
}

/** Filial do ministério pelo nome; vazio = igreja toda (ou a filial do usuário, se o acesso dele for só a ela). */
async function filialDoMinisterio({ church, user }: Session, nome: string) {
  const minha = filialDe(user)
  if (!nome) return minha
  const escolhida = (await loadFiliais(church)).find((f) => f.nome === nome)
  if (!escolhida) throw new ActionError(`A filial "${nome}" não existe.`)
  if (minha && escolhida.id !== minha) throw new ActionError("Você só pode cadastrar ministérios na sua filial.")
  return escolhida.id
}

/** Cria (sem id) ou edita o ministério, com quem lidera e quem serve. */
export async function saveMinistry(id: string | undefined, input: z.input<typeof ministrySchema>) {
  const schema = ministrySchema.extend({ id: idSchema.optional() })
  return secureAction("ministerios", schema, { ...input, id }, async ({ id, congregacao, lideres, voluntarios, ...campos }, session, registrar) => {
    const { church, user } = session
    const churchId = church.id
    if (id) await editavel(session, id)
    const congregationId = await filialDoMinisterio(session, congregacao)
    const todos = await db.ministry.findMany({ where: { churchId }, select: { id: true, nome: true } })
    if (todos.some((m) => m.id !== id && simplificar(m.nome) === simplificar(campos.nome)))
      throw new ActionError(`Já existe um ministério chamado ${campos.nome} nesta igreja.`)
    const pessoas = [...new Set([...lideres, ...voluntarios])]
    const escopo = membrosScope(user)
    await assertMembers(churchId, pessoas, escopo)

    const row = await db.$transaction(async (tx) => {
      const dados = { ...campos, congregationId }
      const m = id ? await tx.ministry.update({ where: { id, churchId }, data: dados }) : await tx.ministry.create({ data: { ...dados, churchId } })
      // Quem é de outra filial nem aparece para quem edita; por isso só a parte visível da lista é trocada.
      await tx.ministryMember.deleteMany({ where: { ministryId: m.id, member: escopo } })
      await tx.ministryMember.createMany({ data: pessoas.map((memberId) => ({ ministryId: m.id, memberId, lider: lideres.includes(memberId) })) })
      return tx.ministry.findUniqueOrThrow({ where: { id: m.id }, include: ministryInclude(user) })
    })
    registrar(`${id ? "Editou" : "Criou"} o ministério ${row.nome}`)
    return toMinistry(row)
  })
}

/** Exclui o ministério; as pessoas continuam cadastradas. */
export async function deleteMinistry(id: string) {
  return secureAction("ministerios", idSchema, id, async (id, session, registrar) => {
    await editavel(session, id)
    const m = await db.ministry.delete({ where: { id, churchId: session.church.id } })
    registrar(`Excluiu o ministério ${m.nome}`)
  })
}
