"use client"

import * as React from "react"
import { createStore, useStore, type StoreApi } from "zustand"

import type { ActionResult } from "./action"
import * as cells from "./actions/cells"
import * as certificates from "./actions/certificates"
import * as church from "./actions/church"
import * as events from "./actions/events"
import * as families from "./actions/families"
import * as finance from "./actions/finance"
import * as members from "./actions/members"
import * as portal from "./actions/portal"
import * as schools from "./actions/schools"
import * as users from "./actions/users"
import * as visits from "./actions/visits"
import { situacaoPlano } from "./planos"
import type {
  AppData,
  AppUser,
  Cell,
  CellMeeting,
  CellStudy,
  Church,
  Family,
  Filial,
  ChurchEvent,
  IssuedCertificate,
  Member,
  School,
  SchoolClass,
  SchoolLesson,
  Transaction,
  Visit,
  WhatsAppSettings,
} from "./types"

type Input<F extends (...args: never[]) => unknown> = Parameters<F>[0]

// A store é só o cache do navegador: começa com os dados que o servidor carregou para a igreja ativa
// e cada alteração passa por uma Server Action (que valida e checa permissão) antes de mudar a tela.
interface AppState extends AppData {
  addMember: (m: Input<typeof members.createMember>) => Promise<ActionResult<Member>>
  addMembers: (ms: Input<typeof members.importMembers>) => ReturnType<typeof members.importMembers>
  updateMember: (id: string, m: Input<typeof members.createMember>) => Promise<ActionResult<Member>>
  removeMember: (id: string) => Promise<ActionResult>
  localizarMembros: () => ReturnType<typeof members.localizarMembros>

  setPortalAccess: (p: Input<typeof portal.setPortalAccess>) => ReturnType<typeof portal.setPortalAccess>
  /** Devolve os ids de quem ganhou acesso. */
  enablePortalForAll: () => ReturnType<typeof portal.enablePortalForAll>
  resolveCorrection: (c: Input<typeof portal.resolveCorrection>) => Promise<ActionResult<Member>>
  updatePortalSettings: (p: Input<typeof portal.updatePortalSettings>) => Promise<ActionResult<Church["portal"]>>

  saveFamily: (id: string | undefined, f: Parameters<typeof families.saveFamily>[1]) => Promise<ActionResult<Family>>
  removeFamily: (id: string) => ReturnType<typeof families.deleteFamily>
  /** Devolve quantas pessoas receberam o endereço. */
  copyFamilyAddress: (f: Input<typeof families.copyFamilyAddress>) => ReturnType<typeof families.copyFamilyAddress>

  addVisit: (v: Input<typeof visits.createVisit>) => Promise<ActionResult<Visit>>
  removeVisit: (id: string) => Promise<ActionResult>

  addTransaction: (t: Input<typeof finance.createTransaction>) => Promise<ActionResult<Transaction>>
  removeTransaction: (id: string) => Promise<ActionResult>

  addEvent: (e: Input<typeof events.createEvent>) => Promise<ActionResult<ChurchEvent>>
  removeEvent: (id: string) => Promise<ActionResult>

  addCell: (c: Input<typeof cells.createCell>) => Promise<ActionResult<Cell>>
  updateCell: (id: string, c: Input<typeof cells.createCell>) => Promise<ActionResult<Cell>>
  removeCell: (id: string) => Promise<ActionResult>
  saveCellMeeting: (m: Input<typeof cells.saveCellMeeting>) => Promise<ActionResult<CellMeeting>>
  removeCellMeeting: (id: string) => Promise<ActionResult>
  saveCellStudy: (e: Input<typeof cells.saveCellStudy>) => Promise<ActionResult<CellStudy>>
  removeCellStudy: (id: string) => Promise<ActionResult>

  saveSchool: (id: string | undefined, e: Parameters<typeof schools.saveSchool>[1]) => Promise<ActionResult<School>>
  removeSchool: (id: string) => Promise<ActionResult>
  saveSchoolClass: (id: string | undefined, t: Parameters<typeof schools.saveSchoolClass>[1]) => Promise<ActionResult<SchoolClass>>
  removeSchoolClass: (id: string) => Promise<ActionResult>
  setEnrollment: (e: Input<typeof schools.setEnrollment>) => Promise<ActionResult<SchoolClass>>
  saveSchoolLesson: (a: Input<typeof schools.saveSchoolLesson>) => Promise<ActionResult<SchoolLesson>>
  removeSchoolLesson: (id: string) => Promise<ActionResult>

  addCertificates: (c: Input<typeof certificates.issueCertificates>) => Promise<ActionResult<IssuedCertificate[]>>

  updateChurch: (c: Input<typeof church.updateChurch>) => Promise<ActionResult<Church>>
  saveFilial: (id: string | undefined, f: Input<typeof church.createFilial>) => Promise<ActionResult<Filial[]>>
  removeFilial: (id: string) => Promise<ActionResult<Filial[]>>
  updateLogo: (form: FormData) => Promise<ActionResult<string>>
  removeLogo: () => Promise<ActionResult>
  updateWhatsApp: (w: Input<typeof church.updateWhatsApp>) => Promise<ActionResult<WhatsAppSettings>>
  loadDemoData: () => Promise<ActionResult>
  clearData: (confirmacao: string) => Promise<ActionResult>

  addUser: (u: Input<typeof users.inviteUser>) => Promise<ActionResult<AppUser>>
  updateUser: (id: string, u: Parameters<typeof users.updateUser>[1]) => Promise<ActionResult<AppUser>>
  removeUser: (id: string) => Promise<ActionResult>
}

/**
 * Aplica o resultado na store só se o servidor aceitou; devolve o resultado para a tela mostrar o erro. Sem internet,
 * a chamada nem chega ao servidor: vira um erro comum, para a tela avisar em vez de ficar parada.
 */
async function apply<T>(p: Promise<ActionResult<T>>, onOk: (data: T) => void): Promise<ActionResult<T>> {
  const r = await p.catch(() => ({ ok: false as const, error: "Sem conexão com o servidor. Tente de novo." }))
  if (r.ok) onOk(r.data)
  return r
}

/** Coloca a célula salva na lista; quem entrou nela sai da célula em que estava. */
function putCell(list: Cell[], cell: Cell) {
  const nela = new Set(cell.membroIds)
  const outras = list.filter((c) => c.id !== cell.id).map((c) => ({ ...c, membroIds: c.membroIds.filter((id) => !nela.has(id)) }))
  return [...outras, cell].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"))
}

const porNome = <T extends { nome: string }>(xs: T[]) => xs.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"))

/** Turma salva no lugar da antiga, sem mexer na ordem da lista. */
const putClass = (list: SchoolClass[], t: SchoolClass) => (list.some((x) => x.id === t.id) ? list.map((x) => (x.id === t.id ? t : x)) : [t, ...list])

const semPessoa = (id: string) => (ids: string[]) => ids.filter((x) => x !== id)

const byDateDesc = <T extends { data: string }>(xs: T[]) => xs.sort((a, b) => b.data.localeCompare(a.data))

function createAppStore(data: AppData) {
  return createStore<AppState>()((set) => ({
    ...data,

    addMember: (m) => apply(members.createMember(m), (member) => set((s) => ({ members: [member, ...s.members] }))),
    addMembers: (ms) =>
      apply(members.importMembers(ms), (r) =>
        set((s) => ({
          members: [...r.membros, ...s.members],
          families: porNome([...s.families, ...r.familias]),
          cells: r.celulas.reduce(putCell, s.cells),
        }))
      ),
    updateMember: (id, m) =>
      apply(members.updateMember(id, m), (member) => set((s) => ({ members: s.members.map((x) => (x.id === id ? member : x)) }))),
    removeMember: (id) =>
      apply(members.deleteMember(id), () =>
        set((s) => ({
          members: s.members.filter((x) => x.id !== id),
          // A família de quem era a última pessoa dela some junto (o servidor faz o mesmo).
          families: s.families.filter((f) => s.members.some((x) => x.id !== id && x.familiaId === f.id)),
          visits: s.visits.filter((v) => v.membroId !== id),
          certificates: s.certificates.filter((c) => c.membroId !== id),
          cells: s.cells.map((c) => ({
            ...c,
            lideres: semPessoa(id)(c.lideres),
            colideres: semPessoa(id)(c.colideres),
            anfitrioes: semPessoa(id)(c.anfitrioes),
            membroIds: semPessoa(id)(c.membroIds),
          })),
          cellMeetings: s.cellMeetings.map((r) => ({ ...r, presentes: semPessoa(id)(r.presentes) })),
          schoolClasses: s.schoolClasses.map((t) => ({
            ...t,
            professores: t.professores.filter((p) => p.id !== id),
            alunos: t.alunos.filter((a) => a.id !== id),
          })),
          schoolLessons: s.schoolLessons.map((a) => ({ ...a, presentes: semPessoa(id)(a.presentes) })),
        }))
      ),

    localizarMembros: () =>
      apply(members.localizarMembros(), ({ atualizados }) => {
        const pos = new Map(atualizados.map((p) => [p.id, p]))
        set((s) => ({ members: s.members.map((m) => (pos.has(m.id) ? { ...m, lat: pos.get(m.id)!.lat, lng: pos.get(m.id)!.lng } : m)) }))
      }),

    setPortalAccess: (p) =>
      apply(portal.setPortalAccess(p), (liberado) =>
        set((s) => ({ members: s.members.map((m) => (m.id === p.membroId ? { ...m, portal: liberado || undefined } : m)) }))
      ),
    enablePortalForAll: () =>
      apply(portal.enablePortalForAll(), (ids) => {
        const alvo = new Set(ids)
        set((s) => ({ members: s.members.map((m) => (alvo.has(m.id) ? { ...m, portal: true } : m)) }))
      }),

    resolveCorrection: (c) =>
      apply(portal.resolveCorrection(c), (membro) =>
        set((s) => ({ correcoes: s.correcoes.filter((x) => x.id !== c.id), members: s.members.map((m) => (m.id === membro.id ? membro : m)) }))
      ),
    updatePortalSettings: (p) => apply(portal.updatePortalSettings(p), (cfg) => set((s) => ({ church: { ...s.church, portal: cfg } }))),

    // O servidor devolve quem entrou, quem saiu e as famílias que ficaram vazias; a tela acompanha.
    saveFamily: async (id, f) => {
      const r = await apply(families.saveFamily(id, f), () => {})
      if (!r.ok) return r
      const { familia, membros, removidos, apagadas } = r.data
      const novo = new Map(membros.map((m) => [m.id, m.parentesco]))
      const sai = new Set(removidos)
      set((s) => ({
        families: porNome([...s.families.filter((x) => x.id !== familia.id && !apagadas.includes(x.id)), familia]),
        members: s.members.map((m) =>
          novo.has(m.id) ? { ...m, familiaId: familia.id, parentesco: novo.get(m.id) } : sai.has(m.id) ? { ...m, familiaId: undefined, parentesco: undefined } : m
        ),
      }))
      return { ok: true, data: familia }
    },
    removeFamily: (id) =>
      apply(families.deleteFamily(id), ({ removidos, apagadas }) => {
        const sai = new Set(removidos)
        set((s) => ({
          families: s.families.filter((x) => !apagadas.includes(x.id)),
          members: s.members.map((m) => (sai.has(m.id) ? { ...m, familiaId: undefined, parentesco: undefined } : m)),
        }))
      }),
    copyFamilyAddress: (f) =>
      apply(families.copyFamilyAddress(f), ({ ids, endereco, lat, lng }) => {
        const alvo = new Set(ids)
        set((s) => ({ members: s.members.map((m) => (alvo.has(m.id) ? { ...m, endereco, lat, lng } : m)) }))
      }),

    addVisit: (v) => apply(visits.createVisit(v), (visit) => set((s) => ({ visits: byDateDesc([visit, ...s.visits]) }))),
    removeVisit: (id) => apply(visits.deleteVisit(id), () => set((s) => ({ visits: s.visits.filter((v) => v.id !== id) }))),

    addTransaction: (t) =>
      apply(finance.createTransaction(t), (tr) => set((s) => ({ transactions: byDateDesc([tr, ...s.transactions]) }))),
    removeTransaction: (id) =>
      apply(finance.deleteTransaction(id), () => set((s) => ({ transactions: s.transactions.filter((t) => t.id !== id) }))),

    addEvent: (e) =>
      apply(events.createEvent(e), (ev) =>
        set((s) => ({ events: [...s.events, ev].sort((a, b) => (a.data + a.hora).localeCompare(b.data + b.hora)) }))
      ),
    removeEvent: (id) => apply(events.deleteEvent(id), () => set((s) => ({ events: s.events.filter((e) => e.id !== id) }))),

    addCell: (c) => apply(cells.createCell(c), (cell) => set((s) => ({ cells: putCell(s.cells, cell) }))),
    updateCell: (id, c) => apply(cells.updateCell(id, c), (cell) => set((s) => ({ cells: putCell(s.cells, cell) }))),
    removeCell: (id) =>
      apply(cells.deleteCell(id), () =>
        set((s) => ({ cells: s.cells.filter((c) => c.id !== id), cellMeetings: s.cellMeetings.filter((r) => r.celulaId !== id) }))
      ),
    saveCellMeeting: (m) =>
      apply(cells.saveCellMeeting(m), (r) =>
        set((s) => ({ cellMeetings: byDateDesc([r, ...s.cellMeetings.filter((x) => x.id !== r.id)]) }))
      ),
    removeCellMeeting: (id) =>
      apply(cells.deleteCellMeeting(id), () => set((s) => ({ cellMeetings: s.cellMeetings.filter((r) => r.id !== id) }))),
    saveCellStudy: (e) =>
      apply(cells.saveCellStudy(e), (st) =>
        set((s) => ({
          cellStudies: [st, ...s.cellStudies.filter((x) => x.id !== st.id)].sort((a, b) => b.semana.localeCompare(a.semana)),
        }))
      ),
    removeCellStudy: (id) =>
      apply(cells.deleteCellStudy(id), () => set((s) => ({ cellStudies: s.cellStudies.filter((x) => x.id !== id) }))),

    saveSchool: (id, e) =>
      apply(schools.saveSchool(id, e), (escola) => set((s) => ({ schools: porNome([...s.schools.filter((x) => x.id !== escola.id), escola]) }))),
    removeSchool: (id) =>
      apply(schools.deleteSchool(id), () =>
        set((s) => {
          const turmas = new Set(s.schoolClasses.filter((t) => t.escolaId === id).map((t) => t.id))
          return {
            schools: s.schools.filter((x) => x.id !== id),
            schoolClasses: s.schoolClasses.filter((t) => !turmas.has(t.id)),
            schoolLessons: s.schoolLessons.filter((a) => !turmas.has(a.turmaId)),
          }
        })
      ),
    // Quem saiu da turma perde a presença nas aulas (o servidor faz o mesmo).
    saveSchoolClass: (id, t) =>
      apply(schools.saveSchoolClass(id, t), (turma) =>
        set((s) => {
          const alunos = new Set(turma.alunos.map((a) => a.id))
          return {
            schoolClasses: putClass(s.schoolClasses, turma),
            schoolLessons: s.schoolLessons.map((a) => (a.turmaId === turma.id ? { ...a, presentes: a.presentes.filter((p) => alunos.has(p)) } : a)),
          }
        })
      ),
    removeSchoolClass: (id) =>
      apply(schools.deleteSchoolClass(id), () =>
        set((s) => ({ schoolClasses: s.schoolClasses.filter((t) => t.id !== id), schoolLessons: s.schoolLessons.filter((a) => a.turmaId !== id) }))
      ),
    setEnrollment: (e) => apply(schools.setEnrollment(e), (turma) => set((s) => ({ schoolClasses: putClass(s.schoolClasses, turma) }))),
    saveSchoolLesson: (a) =>
      apply(schools.saveSchoolLesson(a), (aula) =>
        set((s) => ({ schoolLessons: byDateDesc([aula, ...s.schoolLessons.filter((x) => x.id !== aula.id)]) }))
      ),
    removeSchoolLesson: (id) =>
      apply(schools.deleteSchoolLesson(id), () => set((s) => ({ schoolLessons: s.schoolLessons.filter((a) => a.id !== id) }))),

    addCertificates: (c) =>
      apply(certificates.issueCertificates(c), (cs) => set((s) => ({ certificates: [...cs, ...s.certificates] }))),

    updateChurch: (c) => apply(church.updateChurch(c), (ch) => set({ church: ch })),
    // Mudou o nome ou excluiu uma filial: a tela recarrega os membros (router.refresh) para acompanhar.
    saveFilial: (id, f) =>
      apply(id ? church.updateFilial(id, f) : church.createFilial(f), (filiais) =>
        set((s) => ({ church: { ...s.church, filiais, congregacoes: filiais.map((x) => x.nome) } }))
      ),
    removeFilial: (id) =>
      apply(church.removeFilial(id), (filiais) =>
        set((s) => ({ church: { ...s.church, filiais, congregacoes: filiais.map((x) => x.nome) } }))
      ),
    updateLogo: (form) => apply(church.updateLogo(form), (logoUrl) => set((s) => ({ church: { ...s.church, logoUrl } }))),
    removeLogo: () => apply(church.removeLogo(), () => set((s) => ({ church: { ...s.church, logoUrl: undefined } }))),
    updateWhatsApp: (w) => apply(church.updateWhatsApp(w), (whatsapp) => set({ whatsapp })),
    // Depois de trocar os dados a tela recarrega e o servidor manda tudo de novo.
    loadDemoData: () => apply(church.loadDemoData(), () => {}),
    clearData: (confirmacao) => apply(church.clearData(confirmacao), () => {}),

    // O líder convidado com célula já entra como líder ou colíder dela (o servidor faz o mesmo).
    addUser: (u) =>
      apply(users.inviteUser(u), (user) =>
        set((s) => {
          const campo = u.funcaoCelula === "colider" ? "colideres" : "lideres"
          const cells = s.cells.map((c) =>
            c.id === u.celulaId && user.memberId && !c[campo].includes(user.memberId) ? { ...c, [campo]: [...c[campo], user.memberId] } : c
          )
          return { users: [...s.users, user], cells }
        })
      ),
    updateUser: (id, u) =>
      apply(users.updateUser(id, u), (user) => set((s) => ({ users: s.users.map((x) => (x.id === id ? user : x)) }))),
    removeUser: (id) => apply(users.removeUser(id), () => set((s) => ({ users: s.users.filter((x) => x.id !== id) }))),
  }))
}

const StoreContext = React.createContext<StoreApi<AppState> | null>(null)

/** Uma store por renderização: no servidor, uma store global misturaria dados de igrejas diferentes. */
export function AppStoreProvider({ data, children }: { data: AppData; children: React.ReactNode }) {
  const [store] = React.useState(() => createAppStore(data))
  // Quando o servidor manda dados novos (router.refresh), a store acompanha.
  React.useEffect(() => store.setState(data), [store, data])
  return React.createElement(StoreContext.Provider, { value: store }, children)
}

function useAppStore() {
  const store = React.useContext(StoreContext)
  if (!store) throw new Error("useApp precisa estar dentro de <AppStoreProvider>")
  return store
}

const all = (s: AppState) => s

export function useApp(): AppState
export function useApp<T>(selector: (s: AppState) => T): T
export function useApp<T>(selector?: (s: AppState) => T) {
  return useStore(useAppStore(), selector ?? (all as (s: AppState) => T))
}

export const useMember = (id: string) => useApp((s) => s.members.find((m) => m.id === id))

/** Situação do plano. Para o admin, que recebe todos os membros, a conta acompanha o que ele acabou de mudar. */
export function usePlano() {
  const plano = useApp((s) => s.plano)
  const admin = useApp((s) => s.me.papel === "admin")
  const members = useApp((s) => s.members)
  return React.useMemo(
    () => plano && situacaoPlano(admin ? { ...plano, ativos: members.filter((m) => m.status === "ativo").length } : plano),
    [plano, admin, members]
  )
}

/** Sede e filiais em que o usuário pode cadastrar: só a dele, se o acesso for restrito a uma filial. */
export function useCongregacoesPermitidas() {
  const todas = useApp((s) => s.church.congregacoes)
  const minha = useApp((s) => s.me.congregacao)
  return React.useMemo(() => (minha ? [minha] : todas), [minha, todas])
}
