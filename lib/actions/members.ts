"use server"

import { z } from "zod"

import { secureAction } from "../action"
import { ActionError } from "../church"
import { db } from "../db"
import { cellInclude, filialDe, memberInclude, membrosScope, toCell, toDate, toFamily, toMember } from "../data"
import type { ChurchUser } from "../generated/prisma/client"
import { aproximar, bairrosGuardados, chaveBairro, consultarBairro, espera, posicaoDoMembro, type Ponto } from "../geocode"
import { chaveCelula } from "../importacao"
import { exigirVaga } from "../limite"
import { canWrite } from "../permissions"
import { limitar } from "../rate-limit"
import { idSchema, importMembersSchema, memberSchema, type ImportInput, type MemberInput } from "../validations"

type MemberData = z.output<typeof memberSchema>

async function congregacoes(churchId: string) {
  const cs = await db.congregation.findMany({ where: { churchId }, select: { id: true, nome: true } })
  return new Map(cs.map((c) => [c.nome.toLowerCase(), c]))
}

/** Id da sede/filial pelo nome. Quem é de uma filial só cadastra nela (sem filial informada, vai para a dela). */
function congregationId(mapa: Awaited<ReturnType<typeof congregacoes>>, nome: string, user: ChurchUser) {
  const minha = filialDe(user)
  if (!nome) return minha
  const c = mapa.get(nome.toLowerCase())
  if (!c) throw new ActionError(`A congregação "${nome}" não existe nesta igreja.`)
  if (minha && c.id !== minha) throw new ActionError("Você só pode cadastrar membros na sua filial.")
  return c.id
}

function toRow({ endereco, congregacao: _c, nascimento, dataBatismo, membroDesde, observacoes, lat: _lat, lng: _lng, ...m }: MemberData) {
  return {
    ...m,
    ...endereco,
    sexo: m.sexo ?? null,
    estadoCivil: m.estadoCivil ?? null,
    nascimento: nascimento ? toDate(nascimento) : null,
    dataBatismo: m.batizado && dataBatismo ? toDate(dataBatismo) : null,
    membroDesde: membroDesde ? toDate(membroDesde) : null,
    observacoes: observacoes ?? null,
  }
}

export async function createMember(input: MemberInput) {
  return secureAction("membros", memberSchema, input, async (m, { church, user }, registrar) => {
    await exigirVaga(church, m.status === "ativo" ? 1 : 0)
    const congs = await congregacoes(church.id)
    const row = await db.member.create({
      data: { ...toRow(m), ...(await posicaoDoMembro(m.endereco)), churchId: church.id, congregationId: congregationId(congs, m.congregacao, user) },
      include: memberInclude,
    })
    registrar(`Cadastrou o membro ${row.nome}`)
    return toMember(row)
  })
}

export async function updateMember(id: string, input: MemberInput) {
  const schema = z.object({ id: idSchema, member: memberSchema })
  return secureAction("membros", schema, { id, member: input }, async ({ id, member: m }, { church, user }, registrar) => {
    const congs = await congregacoes(church.id)
    const atual = await db.member.findFirstOrThrow({ where: { id, churchId: church.id, ...membrosScope(user) } })
    await exigirVaga(church, m.status === "ativo" && atual.status !== "ativo" ? 1 : 0)
    const row = await db.member.update({
      where: { id, churchId: church.id },
      data: { ...toRow(m), ...(await posicaoDoMembro(m.endereco, atual)), congregationId: congregationId(congs, m.congregacao, user) },
      include: memberInclude,
    })
    registrar(`Editou o cadastro de ${row.nome}`)
    return toMember(row)
  })
}

export async function deleteMember(id: string) {
  return secureAction("membros", idSchema, id, async (id, { church, user }, registrar) => {
    const row = await db.member.delete({ where: { id, churchId: church.id, ...membrosScope(user) } })
    // A família de quem era a última pessoa dela some junto.
    if (row.familyId) await db.family.deleteMany({ where: { id: row.familyId, members: { none: {} } } })
    registrar(`Excluiu o membro ${row.nome}`)
  })
}

/**
 * Grava um lote da planilha. Cria as famílias com duas pessoas ou mais (sempre novas: nome igual ao de uma família do
 * cadastro não prova que é a mesma) e põe cada um na célula de mesmo nome, criando a que não existe só com o nome.
 * Tudo ou nada: se algo falhar, o lote inteiro não entra.
 */
export async function importMembers(input: ImportInput[]) {
  return secureAction("membros", importMembersSchema, input, async (ms, { church, user }, registrar) => {
    await limitar("importacao", user.id)
    await exigirVaga(church, ms.filter((m) => m.status === "ativo").length)
    const churchId = church.id
    const congs = await congregacoes(churchId)
    const nomes = new Map([...congs.values()].map((c) => [c.id, c.nome]))
    // Só bairros já guardados; os novos são localizados aos poucos pela tela do mapa (localizarMembros).
    const guardados = await bairrosGuardados(ms.map((m) => chaveBairro(m.endereco)))

    const tamanho = new Map<string, number>()
    for (const { familia } of ms) if (familia) tamanho.set(familia.chave, (tamanho.get(familia.chave) ?? 0) + 1)
    const novasFamilias = new Map<string, string>()
    for (const { familia } of ms) if (familia && tamanho.get(familia.chave)! > 1) novasFamilias.set(familia.chave, familia.nome)

    // Montar célula é da secretaria (lib/permissions.ts); quem é de uma filial só mexe nas células dela.
    const minha = filialDe(user)
    const comCelula = canWrite(user.papel, "celulas") ? ms.filter((m) => m.celula) : []

    const r = await db.$transaction(
      async (tx) => {
        const familias = novasFamilias.size
          ? await tx.family.createManyAndReturn({ data: [...novasFamilias.values()].map((nome) => ({ churchId, nome })) })
          : []
        // As famílias acabaram de nascer vazias: entre duas de mesmo nome, tanto faz qual id fica com qual chave.
        const livres = [...familias]
        const familiaId = new Map([...novasFamilias].map(([chave, nome]) => [chave, livres.splice(livres.findIndex((f) => f.nome === nome), 1)[0].id]))

        const existentes = comCelula.length ? await tx.cell.findMany({ where: { churchId }, select: { id: true, nome: true, congregationId: true } }) : []
        const celulas = new Map(existentes.map((c) => [chaveCelula(c.nome), c]))
        const criar = new Map<string, { churchId: string; nome: string; congregationId: string | null }>()
        for (const m of comCelula) {
          const k = chaveCelula(m.celula!)
          if (!celulas.has(k) && !criar.has(k)) criar.set(k, { churchId, nome: m.celula!, congregationId: congregationId(congs, m.congregacao, user) })
        }
        const criadas = criar.size ? await tx.cell.createManyAndReturn({ data: [...criar.values()], select: { id: true, nome: true, congregationId: true } }) : []
        for (const c of criadas) celulas.set(chaveCelula(c.nome), c)
        const celulaDe = (m: (typeof ms)[number]) => {
          const c = comCelula.includes(m) ? celulas.get(chaveCelula(m.celula!)) : undefined
          return c && (!minha || c.congregationId === minha) ? c.id : null
        }

        const rows = await tx.member.createManyAndReturn({
          data: ms.map(({ familia, celula: _c, ...m }, i) => {
            const centro = guardados.get(chaveBairro(m.endereco))
            const familyId = familia ? (familiaId.get(familia.chave) ?? null) : null
            return {
              ...toRow(m),
              ...(centro ? aproximar(centro) : { lat: null, lng: null }),
              churchId,
              congregationId: congregationId(congs, m.congregacao, user),
              familyId,
              parentesco: familyId ? familia!.parentesco : null,
              cellId: celulaDe(ms[i]),
            }
          }),
        })
        const usadas = [...new Set(rows.flatMap((r) => r.cellId ?? []))]
        return {
          rows,
          familias,
          celulasNovas: criadas.length,
          celulas: usadas.length ? await tx.cell.findMany({ where: { churchId, id: { in: usadas } }, include: cellInclude }) : [],
          /** Células de outra filial: a pessoa entrou, mas sem célula. */
          semCelula: comCelula.filter((m) => !celulaDe(m)).length,
        }
      },
      { timeout: 30_000 }
    )

    const extras = [r.familias.length && `${r.familias.length} ${r.familias.length === 1 ? "família" : "famílias"}`, r.celulasNovas && `${r.celulasNovas} ${r.celulasNovas === 1 ? "célula nova" : "células novas"}`].filter(Boolean)
    registrar(`Importou ${r.rows.length} ${r.rows.length === 1 ? "membro" : "membros"}${extras.length ? `, com ${extras.join(" e ")}` : ""}`)
    return {
      membros: r.rows.map((m) => toMember({ ...m, congregation: m.congregationId ? { nome: nomes.get(m.congregationId)! } : null })),
      familias: r.familias.map(toFamily),
      celulas: r.celulas.map(toCell),
      semCelula: r.semCelula,
    }
  })
}

const semPosicao = { OR: [{ lat: null }, { lat: 0, lng: 0 }], bairro: { not: "" } }

/**
 * Coloca no mapa quem ainda está sem posição (ex.: depois de uma importação). Cada chamada consulta
 * no máximo 5 bairros novos, um por segundo; a tela chama de novo enquanto houver pendentes.
 */
export async function localizarMembros() {
  return secureAction("membros", z.undefined(), undefined, async (_, { church, user }) => {
    await limitar("geocodificacao", church.id)
    const pendentes = await db.member.findMany({
      where: { churchId: church.id, ...membrosScope(user), ...semPosicao },
      select: { id: true, bairro: true, cidade: true, uf: true },
      take: 500,
    })
    const chaves = [...new Set(pendentes.map(chaveBairro))]
    const centros: Map<string, Ponto | null> = await bairrosGuardados(chaves)
    for (const [i, chave] of chaves.filter((c) => !centros.has(c)).slice(0, 5).entries()) {
      if (i > 0) await espera(1100)
      centros.set(chave, await consultarBairro(pendentes.find((p) => chaveBairro(p) === chave)!))
    }

    const achados = pendentes.flatMap((m) => {
      const centro = centros.get(chaveBairro(m))
      return centro ? [{ id: m.id, ...aproximar(centro) }] : []
    })
    await db.$transaction(achados.map(({ id, lat, lng }) => db.member.update({ where: { id, churchId: church.id }, data: { lat, lng } })))

    // Bairros já tentados e não achados ficam fora da conta: não adianta tentar de novo.
    const tentados = await bairrosGuardados(chaves)
    const restantes = pendentes.filter((m) => !tentados.has(chaveBairro(m))).length
    const naoAchados = pendentes.filter((m) => tentados.get(chaveBairro(m)) === null).length
    return { atualizados: achados, restantes, naoAchados }
  })
}
