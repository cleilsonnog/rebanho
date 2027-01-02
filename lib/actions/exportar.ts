"use server"

import { z } from "zod"

import { secureAction } from "../action"
import { assignmentInclude, cellMeetingInclude, loadAppData, toAssignment, toCellMeeting, toCellStudy } from "../data"
import { db } from "../db"
import { limitar } from "../rate-limit"

/**
 * Cópia completa dos dados da igreja (Configurações › Dados), só para o admin. O painel carrega só parte de algumas
 * listas (reuniões e estudos de 12 meses, correções pendentes); aqui vai tudo, com o histórico e a logo.
 */
export async function exportarDados() {
  return secureAction(null, z.undefined(), undefined, async (_, session, registrar) => {
    const churchId = session.church.id
    await limitar("exportar", churchId)
    const [painel, escalas, reunioes, estudos, correcoes, historico, logo] = await Promise.all([
      loadAppData(session),
      db.assignment.findMany({ where: { churchId }, include: assignmentInclude, orderBy: { createdAt: "asc" } }),
      db.cellMeeting.findMany({ where: { churchId }, include: cellMeetingInclude, orderBy: { data: "desc" } }),
      db.cellStudy.findMany({ where: { churchId }, orderBy: { semana: "desc" } }),
      db.memberCorrection.findMany({ where: { churchId }, omit: { churchId: true }, orderBy: { createdAt: "desc" } }),
      db.auditLog.findMany({
        where: { churchId },
        select: { createdAt: true, userNome: true, papel: true, area: true, descricao: true },
        orderBy: { createdAt: "desc" },
      }),
      db.churchLogo.findUnique({ where: { churchId } }),
    ])
    const { church, members, families, visits, appointments, transactions, events, ministries, certificates, cells, schools, schoolClasses, schoolLessons, users, whatsapp, plano } = painel
    registrar("Baixou uma cópia dos dados da igreja")
    return {
      geradoEm: new Date().toISOString(),
      church,
      logo: logo && `data:${logo.tipo};base64,${Buffer.from(logo.dados).toString("base64")}`,
      plano,
      whatsapp,
      users,
      members,
      families,
      correcoes: correcoes.map((c) => ({ ...c, createdAt: c.createdAt.toISOString(), resolvidoEm: c.resolvidoEm?.toISOString() ?? null })),
      visits,
      appointments,
      transactions,
      events,
      ministries,
      assignments: escalas.map(toAssignment),
      certificates,
      cells,
      cellMeetings: reunioes.map(toCellMeeting),
      cellStudies: estudos.map(toCellStudy),
      schools,
      schoolClasses,
      schoolLessons,
      historico: historico.map((h) => ({ quando: h.createdAt.toISOString(), quem: h.userNome, papel: h.papel, area: h.area, descricao: h.descricao })),
    }
  })
}
