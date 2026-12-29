import "server-only"

import { ActionError } from "./church"
import { db } from "./db"
import type { Church } from "./generated/prisma/client"
import { situacaoPlano, type PlanoDaIgreja } from "./planos"

/**
 * Plano e membros ativos da igreja. Marca quando ela passou do limite (começo dos 30 dias) e desmarca quando
 * volta a ter folga. A folga é de 10%: tirar uma pessoa e pôr outra não recomeça o prazo.
 */
export async function planoDaIgreja(church: Church): Promise<PlanoDaIgreja> {
  const ativos = await db.member.count({ where: { churchId: church.id, status: "ativo" } })
  const dados = { plano: church.plano, ate: church.planoAte?.toISOString(), ativos }
  const { excedeu, plano } = situacaoPlano(dados)

  let desde = church.limiteDesde
  if (excedeu && !desde) {
    desde = new Date()
    await db.church.updateMany({ where: { id: church.id, limiteDesde: null }, data: { limiteDesde: desde } })
  } else if (desde && (plano.limite === null || ativos <= plano.limite * 0.9)) {
    desde = null
    await db.church.updateMany({ where: { id: church.id }, data: { limiteDesde: null } })
  }
  return { ...dados, limiteDesde: desde?.toISOString() }
}

/** Impede novos membros ativos acima do limite, só depois dos 30 dias. Nada do que já existe é bloqueado. */
export async function exigirVaga(church: Church, novos: number) {
  if (novos === 0) return
  const s = situacaoPlano(await planoDaIgreja(church))
  if (s.cabem(novos)) return
  throw new ActionError(
    `O plano ${s.plano.nome} vai até ${s.plano.limite!.toLocaleString("pt-BR")} membros ativos e a igreja tem ${s.ativos.toLocaleString("pt-BR")}. ` +
      "Para cadastrar mais, o administrador escolhe um plano em Configurações › Plano."
  )
}
