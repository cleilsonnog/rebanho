import "server-only"

import { db } from "./db"
import { VERSAO_TERMOS } from "./termos-versao"

// Aceite dos Termos e da Política de Privacidade (tela /aceite), pedido uma vez por conta e por versão, à equipe e a
// quem entra no portal. Não é ligado à igreja: continua guardado, como prova, mesmo que ela saia do sistema.

/** Quem já aceitou, para não consultar o banco a cada pedido. Só guarda o "sim", que não volta atrás. */
const aceitaram = new Set<string>()

export async function aceitouTermos(clerkUserId: string) {
  const chave = `${clerkUserId}:${VERSAO_TERMOS}`
  if (aceitaram.has(chave)) return true
  const aceite = await db.termsAcceptance.findUnique({ where: { clerkUserId_versao: { clerkUserId, versao: VERSAO_TERMOS } } })
  if (aceite) aceitaram.add(chave)
  return !!aceite
}

/** Guarda o aceite; repetir não muda a data do primeiro. */
export async function guardarAceite(clerkUserId: string, email: string) {
  await db.termsAcceptance.createMany({ data: { clerkUserId, versao: VERSAO_TERMOS, email: email.toLowerCase() }, skipDuplicates: true })
}
