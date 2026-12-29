// Troca do Clerk de teste para o de produção: as contas ganham outro id. Este script solta o id antigo da equipe, e
// no próximo login cada pessoa é ligada de novo à igreja pelo e-mail (lib/church.ts › vincularConvites). Função,
// filial e cadastro de membro não mudam. Rodar logo DEPOIS de publicar com as chaves novas.
//
//   npx tsx --conditions=react-server scripts/trocar-login.ts               só mostra o que faria
//   npx tsx --conditions=react-server scripts/trocar-login.ts --confirmar   solta os ids (guarda os antigos em ARQUIVO)
//   npx tsx --conditions=react-server scripts/trocar-login.ts --desfazer    devolve os ids antigos
import "dotenv/config"

import { existsSync, readFileSync, writeFileSync } from "node:fs"

// ".env*" fica fora do Git.
const ARQUIVO = ".env.trocar-login.json"

async function main() {
  const { db } = await import("../lib/db")
  const modo = process.argv[2]
  if (modo === "--desfazer") {
    const antigos = JSON.parse(readFileSync(ARQUIVO, "utf8")) as { id: string; clerkUserId: string }[]
    await db.$transaction(antigos.map((a) => db.churchUser.updateMany({ where: { id: a.id }, data: { clerkUserId: a.clerkUserId } })))
    return console.log(`✓ ${antigos.length} contas voltaram ao id antigo.`)
  }

  const equipe = await db.churchUser.findMany({ select: { id: true, clerkUserId: true, email: true, papel: true, church: { select: { nome: true } } } })
  const ligados = equipe.flatMap((u) => (u.clerkUserId ? [{ ...u, clerkUserId: u.clerkUserId }] : []))
  // O login compara em minúsculas: um e-mail gravado de outro jeito não seria reconhecido.
  const problema = ligados.filter((u) => u.email !== u.email.trim().toLowerCase() || !u.email.includes("@"))
  console.log(`Equipe: ${equipe.length}, com conta ligada: ${ligados.length}, com e-mail que não seria reconhecido: ${problema.length}`)
  for (const u of ligados) console.log(`  ${u.church.nome} · ${u.papel} · ${u.email.replace(/^(.{2}).*@/, "$1***@")}`)
  if (modo !== "--confirmar") return console.log("Nada foi alterado. Para trocar: --confirmar")

  if (problema.length) throw new Error("Corrija antes os e-mails que não seriam reconhecidos.")
  if (existsSync(ARQUIVO)) throw new Error(`A troca já foi feita (${ARQUIVO} existe).`)
  writeFileSync(ARQUIVO, JSON.stringify(ligados.map(({ id, clerkUserId }) => ({ id, clerkUserId }))), { mode: 0o600 })
  const { count } = await db.churchUser.updateMany({ where: { id: { in: ligados.map((u) => u.id) } }, data: { clerkUserId: null } })
  console.log(`✓ ${count} contas soltas. Cada pessoa volta à igreja ao entrar com o mesmo e-mail.`)
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error("✗", e instanceof Error ? e.message : e)
    process.exit(1)
  })
