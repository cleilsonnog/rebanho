import "server-only"

import { db } from "./db"
import { ActionError, type Session } from "./church"
import type * as P from "./generated/prisma/client"
import { contatoWhatsApp } from "./contato"
import { diaDe } from "./format"
import { planoDaIgreja } from "./limite"
import { canRead, canWrite, memberScope } from "./permissions"
import type {
  AppData,
  Appointment,
  Assignment,
  AppUser,
  Cell,
  CellMeeting,
  CellStudy,
  Church,
  ChurchEvent,
  Endereco,
  Family,
  Filial,
  IssuedCertificate,
  Member,
  MemberCorrection,
  Ministry,
  School,
  SchoolClass,
  SchoolLesson,
  Transaction,
  Visit,
  WhatsAppSettings,
} from "./types"

// As colunas de data são `@db.Date` (meia-noite UTC); as telas trabalham com "aaaa-mm-dd".
export const toISO = (d: Date) => d.toISOString().slice(0, 10)
export const toDate = (iso: string) => new Date(`${iso}T00:00:00Z`)
const toISOOpt = (d: Date | null) => (d ? toISO(d) : undefined)

export const memberInclude = {
  congregation: { select: { nome: true } },
  ministries: { select: { ministry: { select: { nome: true } } }, orderBy: { ministry: { nome: "asc" } } },
} as const

type MemberRow = P.Member & { congregation: { nome: string } | null; ministries: { ministry: { nome: string } }[] }

export function toMember(r: MemberRow): Member {
  return {
    id: r.id,
    nome: r.nome,
    sexo: r.sexo ?? undefined,
    nascimento: toISOOpt(r.nascimento),
    telefone: r.telefone,
    email: r.email,
    estadoCivil: r.estadoCivil ?? undefined,
    endereco: { rua: r.rua, numero: r.numero, bairro: r.bairro, cidade: r.cidade, uf: r.uf.trim(), cep: r.cep },
    lat: r.lat ?? 0,
    lng: r.lng ?? 0,
    congregacao: r.congregation?.nome ?? "",
    cargo: r.cargo,
    ministerios: r.ministries.map((m) => m.ministry.nome),
    status: r.status,
    batizado: r.batizado,
    dataBatismo: toISOOpt(r.dataBatismo),
    membroDesde: toISOOpt(r.membroDesde),
    observacoes: r.observacoes ?? undefined,
    familiaId: r.familyId ?? undefined,
    parentesco: r.parentesco ?? undefined,
    portal: r.portal || undefined,
  }
}

export const toFamily = (r: P.Family): Family => ({ id: r.id, nome: r.nome })

export const toVisit = (r: P.Visit): Visit => ({
  id: r.id,
  membroId: r.memberId,
  tipo: r.tipo,
  data: toISO(r.data),
  responsavel: r.responsavel,
  motivo: r.motivo,
  notas: r.notas,
  proximaVisita: toISOOpt(r.proximaVisita),
})

export const toAppointment = (r: P.Appointment): Appointment => ({
  id: r.id,
  membroId: r.memberId,
  tipo: r.tipo,
  data: toISO(r.data),
  hora: r.hora,
  responsavel: r.responsavel,
  motivo: r.motivo,
  observacao: r.observacao,
  avisado: r.avisadoEm ? { em: diaDe(r.avisadoEm), por: r.avisadoPor ?? "" } : undefined,
  confirmadoEm: r.confirmadoEm ? diaDe(r.confirmadoEm) : undefined,
})

export const toTransaction = (r: P.Transaction): Transaction => ({
  id: r.id,
  tipo: r.tipo,
  categoria: r.categoria,
  valor: r.valor.toNumber(),
  data: toISO(r.data),
  descricao: r.descricao,
  membroId: r.memberId ?? undefined,
  formaPagamento: r.formaPagamento,
})

export const toEvent = (r: P.Event): ChurchEvent => ({
  id: r.id,
  titulo: r.titulo,
  data: toISO(r.data),
  hora: r.hora,
  local: r.local,
  tipo: r.tipo,
  descricao: r.descricao ?? undefined,
  serieId: r.serieId ?? undefined,
})

export const toCertificate = (r: P.Certificate): IssuedCertificate => ({
  id: r.id,
  membroId: r.memberId,
  tipo: r.tipo,
  estilo: r.estilo,
  emitidoEm: toISO(r.emitidoEm),
  detalhe: r.detalhe,
})

/** As pessoas do ministério que o usuário vê: quem é de uma filial, só as da filial. */
export const ministryInclude = (user: P.ChurchUser) =>
  ({
    congregation: { select: { nome: true } },
    members: {
      where: { member: membrosScope(user) },
      select: { lider: true, member: { select: { id: true, nome: true, telefone: true } } },
      orderBy: [{ lider: "desc" }, { member: { nome: "asc" } }],
    },
  }) satisfies P.Prisma.MinistryInclude

type MinistryRow = P.Ministry & {
  congregation: { nome: string } | null
  members: { lider: boolean; member: { id: string; nome: string; telefone: string } }[]
}

export const toMinistry = (r: MinistryRow): Ministry => ({
  id: r.id,
  nome: r.nome,
  descricao: r.descricao,
  funcoes: r.funcoes,
  congregacao: r.congregation?.nome ?? "",
  pessoas: r.members.map((m) => ({ ...m.member, lider: m.lider })),
})

export const assignmentInclude = { member: { select: { nome: true, telefone: true, portal: true } } } as const

export const toAssignment = (r: P.Assignment & { member: { nome: string; telefone: string; portal: boolean } }): Assignment => ({
  id: r.id,
  eventoId: r.eventId,
  ministerioId: r.ministryId,
  membroId: r.memberId,
  ...r.member,
  funcao: r.funcao,
  observacao: r.observacao,
  status: r.status,
  motivo: r.motivo,
  avisadoEm: r.avisadoEm ? diaDe(r.avisadoEm) : undefined,
})

export const cellInclude = {
  congregation: { select: { nome: true } },
  leaders: { select: { memberId: true, funcao: true } },
  members: { select: { id: true }, orderBy: { nome: "asc" } },
} as const

type CellRow = P.Cell & {
  congregation: { nome: string } | null
  leaders: { memberId: string; funcao: P.CellRole }[]
  members: { id: string }[]
}

export function toCell(r: CellRow): Cell {
  const funcao = (f: P.CellRole) => r.leaders.filter((l) => l.funcao === f).map((l) => l.memberId)
  return {
    id: r.id,
    nome: r.nome,
    congregacao: r.congregation?.nome ?? "",
    diaSemana: r.diaSemana ?? undefined,
    horario: r.horario,
    endereco: { rua: r.rua, numero: r.numero, bairro: r.bairro, cidade: r.cidade, uf: r.uf.trim(), cep: r.cep },
    lat: r.lat ?? 0,
    lng: r.lng ?? 0,
    lideres: funcao("lider"),
    colideres: funcao("colider"),
    anfitrioes: funcao("anfitriao"),
    membroIds: r.members.map((m) => m.id),
  }
}

export const cellMeetingInclude = {
  presencas: { select: { memberId: true } },
  visitantes: { select: { nome: true, telefone: true }, orderBy: { id: "asc" } },
} as const

export const toCellMeeting = (
  r: P.CellMeeting & { presencas: { memberId: string }[]; visitantes: { nome: string; telefone: string }[] }
): CellMeeting => ({
  id: r.id,
  celulaId: r.cellId,
  data: toISO(r.data),
  presentes: r.presencas.map((p) => p.memberId),
  visitantes: r.visitantes,
  observacoes: r.observacoes,
})

export const toCellStudy = (r: P.CellStudy): CellStudy => ({
  id: r.id,
  semana: toISO(r.semana),
  tema: r.tema,
  referencia: r.referencia,
  texto: r.texto,
})

export const toSchool = (r: P.School): School => ({ id: r.id, nome: r.nome, descricao: r.descricao })

const pessoa = { select: { id: true, nome: true } } as const

export const schoolClassInclude = {
  teachers: { select: { member: pessoa }, orderBy: { member: { nome: "asc" } } },
  students: { select: { member: pessoa, situacao: true, concluidoEm: true }, orderBy: { member: { nome: "asc" } } },
} as const

type SchoolClassRow = P.SchoolClass & {
  teachers: { member: { id: string; nome: string } }[]
  students: { member: { id: string; nome: string }; situacao: P.EnrollmentStatus; concluidoEm: Date | null }[]
}

export const toSchoolClass = (r: SchoolClassRow): SchoolClass => ({
  id: r.id,
  escolaId: r.schoolId,
  nome: r.nome,
  inicio: toISOOpt(r.inicio),
  horario: r.horario,
  local: r.local,
  professores: r.teachers.map((t) => t.member),
  alunos: r.students.map((s) => ({ ...s.member, situacao: s.situacao, concluidoEm: toISOOpt(s.concluidoEm) })),
})

export const schoolLessonInclude = { presencas: { select: { memberId: true } } } as const

export const toSchoolLesson = (r: P.SchoolLesson & { presencas: { memberId: string }[] }): SchoolLesson => ({
  id: r.id,
  turmaId: r.classId,
  data: toISO(r.data),
  tema: r.tema,
  presentes: r.presencas.map((p) => p.memberId),
})

const professorDe = (user: P.ChurchUser): P.Prisma.SchoolClassWhereInput => ({
  teachers: { some: { memberId: user.memberId ?? "-" } },
})

/** Turmas que o usuário vê: admin, secretaria e pastor, todas; os demais, só as que ensinam. */
function turmasVisiveis(user: P.ChurchUser): P.Prisma.SchoolClassWhereInput {
  return ["admin", "secretaria", "pastor"].includes(user.papel) ? {} : professorDe(user)
}

/** Turmas em que o usuário lança aulas: quem cuida das escolas, todas; os demais (pastor inclusive), só as que ensinam. */
export function turmasDoProfessor(user: P.ChurchUser): P.Prisma.SchoolClassWhereInput {
  return canWrite(user.papel, "escolas") ? {} : professorDe(user)
}

export const userInclude = { congregation: { select: { nome: true } } } as const

export const toUser = (r: P.ChurchUser & { congregation?: { nome: string } | null }): AppUser => ({
  id: r.id,
  nome: r.nome,
  email: r.email,
  papel: r.papel,
  ativo: r.ativo,
  pendente: !r.clerkUserId,
  memberId: r.memberId ?? undefined,
  congregacao: r.congregation?.nome,
})

/** Filial a que o usuário está restrito. Só vale para secretaria e pastor; `null` = igreja toda. */
export function filialDe(user: P.ChurchUser) {
  return user.papel === "secretaria" || user.papel === "pastor" ? user.congregationId : null
}

/** Membros que o usuário pode ver e alterar, pela filial (o líder de célula usa `cellScope`). */
export function membrosScope(user: P.ChurchUser): { congregationId?: string } {
  const filial = filialDe(user)
  return filial ? { congregationId: filial } : {}
}

/**
 * Células que o usuário pode ver e lançar reunião. O líder de célula só aquelas em que é líder ou colíder
 * (pelo cadastro de membro ligado ao usuário); quem é de uma filial, as da filial; os demais, todas.
 */
export function cellScope(user: P.ChurchUser): P.Prisma.CellWhereInput {
  const filial = filialDe(user)
  if (filial) return { congregationId: filial }
  if (user.papel !== "lider") return {}
  return { leaders: { some: { memberId: user.memberId ?? "-", funcao: { in: ["lider", "colider"] } } } }
}

/**
 * Ministérios que o usuário vê: quem cuida das pessoas, todos (de uma filial, os da igreja toda e os dela); os demais,
 * só os que lideram, pelo cadastro de membro ligado ao usuário.
 */
export function ministriesScope(user: P.ChurchUser): P.Prisma.MinistryWhereInput {
  const filial = filialDe(user)
  if (filial) return { OR: [{ congregationId: null }, { congregationId: filial }] }
  if (memberScope(user.papel) === "completo") return {}
  return { members: { some: { memberId: user.memberId ?? "-", lider: true } } }
}

export const toChurch = (r: P.Church, filiais: Filial[]): Church => ({
  id: r.id,
  nome: r.nome,
  sigla: r.sigla,
  cnpj: r.cnpj,
  pastor: r.pastor,
  telefone: r.telefone,
  email: r.email,
  endereco: { rua: r.rua, numero: r.numero, bairro: r.bairro, cidade: r.cidade, uf: r.uf.trim(), cep: r.cep },
  congregacoes: filiais.map((f) => f.nome),
  filiais,
  lat: r.lat ?? 0,
  lng: r.lng ?? 0,
  logoUrl: r.logoUrl ?? undefined,
  portal: { aniversariantes: r.portalAniversariantes, colegasCelula: r.portalColegasCelula },
})

const toCorrection = (r: P.MemberCorrection): MemberCorrection => ({
  id: r.id,
  membroId: r.memberId,
  telefone: r.telefone ?? undefined,
  email: r.email ?? undefined,
  endereco: (r.endereco as Endereco | null) ?? undefined,
  observacao: r.observacao,
  criadoEm: r.createdAt.toISOString(),
})

export const toWhatsApp = (r: P.Church): WhatsAppSettings => ({
  conectado: r.whatsappConectado,
  numero: r.whatsappNumero ?? undefined,
  diasAntecedencia: r.whatsappDiasAntes,
  mensagemAniversario: r.whatsappMensagem,
  envioAutomatico: r.whatsappAutomatico,
})

/** Sede e filiais, a sede primeiro (a mais antiga). A sede usa o endereço e a posição da igreja. */
export async function loadFiliais(church: P.Church): Promise<Filial[]> {
  const cs = await db.congregation.findMany({ where: { churchId: church.id }, orderBy: { id: "asc" } })
  return cs.map((c, i) => {
    const sede = i === 0
    const fonte = sede ? church : c
    return {
      id: c.id,
      nome: c.nome,
      sede,
      dirigente: c.dirigente,
      telefone: c.telefone,
      endereco: { rua: fonte.rua, numero: fonte.numero, bairro: fonte.bairro, cidade: fonte.cidade, uf: fonte.uf.trim(), cep: fonte.cep },
      lat: fonte.lat ?? 0,
      lng: fonte.lng ?? 0,
    }
  })
}

const SEM_ENDERECO = { rua: "", numero: "", bairro: "", cidade: "", uf: "", cep: "" }

/** Tira do membro o que a função não pode ver (ver `memberScope`). */
function protegerMembro(m: Member, escopo: ReturnType<typeof memberScope>): Member {
  if (escopo === "completo") return m
  const semMapa = { ...m, lat: 0, lng: 0, observacoes: undefined }
  if (escopo === "celula") return semMapa
  return { ...semMapa, telefone: "", email: "", endereco: SEM_ENDERECO }
}

/**
 * Ministérios em que o usuário monta a escala: admin e secretaria, todos (de uma filial, só os dela); os demais, só os
 * que lideram. O pastor nem chega aqui: a função dele não grava escalas (lib/permissions.ts).
 */
export function ministeriosQueEscala(user: P.ChurchUser): P.Prisma.MinistryWhereInput {
  const filial = filialDe(user)
  if (filial) return { congregationId: filial }
  return canWrite(user.papel, "ministerios") ? {} : { members: { some: { memberId: user.memberId ?? "-", lider: true } } }
}

/** Escalas que o usuário vê: as dos ministérios que vê e, se for de uma filial, só com as pessoas dela. */
export const escalaScope = (churchId: string, user: P.ChurchUser) =>
  ({ churchId, ministry: ministriesScope(user), member: membrosScope(user) }) satisfies P.Prisma.AssignmentWhereInput

/** Carrega os dados da igreja ativa. Cada consulta é filtrada pela igreja e o que a função não pode ver não sai do servidor. */
export async function loadAppData({ church, user }: Session): Promise<AppData> {
  const churchId = church.id
  const pode = (area: Parameters<typeof canRead>[1]) => canRead(user.papel, area)
  const admin = user.papel === "admin"
  const escopo = memberScope(user.papel)
  // O líder de célula só recebe as pessoas das células que lidera.
  const membrosWhere = escopo === "celula" ? { churchId, cell: cellScope(user) } : { churchId, ...membrosScope(user) }
  // Visitas e certificados acompanham os membros que a pessoa vê (a filial dela, se for de filial).
  const dosMembros = { churchId, member: membrosScope(user) }

  const umAnoAtras = new Date(Date.now() - 365 * 86_400_000)

  const turmas = { churchId, ...turmasVisiveis(user) }
  const professorSo = Object.keys(turmasVisiveis(user)).length > 0

  const [filiais, members, families, correcoes, visits, appointments, transactions, events, ministries, assignments, certificates, cells, cellMeetings, cellStudies, schools, schoolClasses, schoolLessons, users, plano] = await Promise.all([
    loadFiliais(church),
    db.member.findMany({ where: membrosWhere, include: memberInclude, orderBy: { nome: "asc" } }),
    // Só as famílias de quem a pessoa vê (o líder, as da célula; a filial, as da filial).
    db.family.findMany({ where: { churchId, members: { some: membrosWhere } }, orderBy: { nome: "asc" } }),
    canWrite(user.papel, "membros")
      ? db.memberCorrection.findMany({ where: { churchId, status: "pendente", member: membrosScope(user) }, orderBy: { createdAt: "asc" } })
      : [],
    pode("visitas") ? db.visit.findMany({ where: dosMembros, orderBy: { data: "desc" } }) : [],
    pode("visitas") ? db.appointment.findMany({ where: dosMembros, orderBy: [{ data: "asc" }, { hora: "asc" }] }) : [],
    pode("financeiro") ? db.transaction.findMany({ where: { churchId }, orderBy: { data: "desc" } }) : [],
    db.event.findMany({ where: { churchId }, orderBy: [{ data: "asc" }, { hora: "asc" }] }),
    db.ministry.findMany({ where: { churchId, ...ministriesScope(user) }, include: ministryInclude(user), orderBy: { nome: "asc" } }),
    db.assignment.findMany({ where: { ...escalaScope(churchId, user), event: { data: { gte: umAnoAtras } } }, include: assignmentInclude, orderBy: { createdAt: "asc" } }),
    pode("certificados") ? db.certificate.findMany({ where: dosMembros, orderBy: { emitidoEm: "desc" } }) : [],
    pode("celulas")
      ? db.cell.findMany({ where: { churchId, ...cellScope(user) }, include: cellInclude, orderBy: { nome: "asc" } })
      : [],
    pode("celulas")
      ? db.cellMeeting.findMany({
          where: { churchId, data: { gte: umAnoAtras }, cell: cellScope(user) },
          include: cellMeetingInclude,
          orderBy: { data: "desc" },
        })
      : [],
    db.cellStudy.findMany({ where: { churchId, semana: { gte: umAnoAtras } }, orderBy: { semana: "desc" } }),
    // O professor recebe só as escolas das turmas dele; quem vê todas as turmas, todas as escolas (até as sem turma).
    db.school.findMany({ where: { churchId, ...(professorSo && { classes: { some: turmasVisiveis(user) } }) }, orderBy: { nome: "asc" } }),
    db.schoolClass.findMany({ where: turmas, include: schoolClassInclude, orderBy: [{ inicio: "desc" }, { nome: "asc" }] }),
    db.schoolLesson.findMany({ where: { churchId, class: turmasVisiveis(user) }, include: schoolLessonInclude, orderBy: { data: "desc" } }),
    admin ? db.churchUser.findMany({ where: { churchId }, include: userInclude, orderBy: { createdAt: "asc" } }) : [],
    canWrite(user.papel, "membros") ? planoDaIgreja(church) : undefined,
  ])

  return {
    me: {
      ...toUser({ ...user, congregation: filiais.find((f) => f.id === filialDe(user)) ?? null }),
      dono: (process.env.PLATFORM_ADMIN_EMAILS ?? "").toLowerCase().split(",").map((e) => e.trim()).includes(user.email.toLowerCase()) || undefined,
    },
    church: toChurch(church, filiais),
    members: members.map((m) => protegerMembro(toMember(m), escopo)),
    families: families.map(toFamily),
    correcoes: correcoes.map(toCorrection),
    visits: visits.map(toVisit),
    appointments: appointments.map(toAppointment),
    transactions: transactions.map(toTransaction),
    events: events.map(toEvent),
    ministries: ministries.map(toMinistry),
    assignments: assignments.map(toAssignment),
    certificates: certificates.map(toCertificate),
    cells: cells.map(toCell),
    cellMeetings: cellMeetings.map(toCellMeeting),
    cellStudies: cellStudies.map(toCellStudy),
    schools: schools.map(toSchool),
    schoolClasses: schoolClasses.map(toSchoolClass),
    schoolLessons: schoolLessons.map(toSchoolLesson),
    users: users.map(toUser),
    whatsapp: toWhatsApp(church),
    plano,
    pixApoio: ["admin", "pastor", "tesouraria"].includes(user.papel) ? process.env.PIX_APOIO?.trim() || undefined : undefined,
    contato: admin ? contatoWhatsApp() : undefined,
  }
}

/** Garante que todos os membros citados são da igreja; impede ligar registros a pessoas de outra igreja. */
export async function assertMembers(churchId: string, ids: string[], scope: P.Prisma.MemberWhereInput = {}) {
  const unicos = [...new Set(ids)]
  const n = await db.member.count({ where: { churchId, ...scope, id: { in: unicos } } })
  if (n !== unicos.length) throw new ActionError("Pessoa não encontrada nesta igreja.")
}
