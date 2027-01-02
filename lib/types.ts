import type { PlanoDaIgreja } from "./planos"

export type MemberStatus = "ativo" | "afastado" | "visitante" | "transferido"
export type Sexo = "M" | "F"

export interface Endereco {
  rua: string
  numero: string
  bairro: string
  cidade: string
  uf: string
  cep: string
}

export interface Member {
  id: string
  nome: string
  /** Vazio (aqui, em nascimento, estado civil e membro desde) = não informado. */
  sexo?: Sexo
  nascimento?: string // ISO date
  telefone: string
  email: string
  estadoCivil?: "solteiro" | "casado" | "divorciado" | "viuvo"
  endereco: Endereco
  lat: number
  lng: number
  congregacao: string
  cargo: string
  /** Nomes dos ministérios em que serve. */
  ministerios: string[]
  status: MemberStatus
  batizado: boolean
  dataBatismo?: string
  membroDesde?: string
  observacoes?: string
  familiaId?: string
  parentesco?: Parentesco
  /** Acesso ao portal do membro liberado pela secretaria. */
  portal?: boolean
}

export type Parentesco = "responsavel" | "conjuge" | "filho" | "outro"

/** Os membros da família vêm de `members` (cada um com `familiaId`): quem vê só parte dos membros vê só parte da família. */
export interface Family {
  id: string
  nome: string
}

export type TipoAtendimento = "visita" | "gabinete"

/** Visita ou atendimento no gabinete que já aconteceu. */
export interface Visit {
  id: string
  membroId: string
  tipo: TipoAtendimento
  data: string
  responsavel: string
  motivo: string
  notas: string
  proximaVisita?: string
}

/** Visita ou gabinete marcado, ainda não registrado. */
export interface Appointment {
  id: string
  membroId: string
  tipo: TipoAtendimento
  data: string
  /** Vazia = hora a combinar. */
  hora: string
  responsavel: string
  motivo: string
  observacao: string
  /** Dia em que a pessoa foi avisada e quem avisou; vazio = falta avisar. */
  avisado?: { em: string; por: string }
  /** Dia em que a pessoa confirmou; vazio = ainda não. */
  confirmadoEm?: string
}

export type TransactionType = "entrada" | "saida"

export interface Transaction {
  id: string
  tipo: TransactionType
  categoria: string
  valor: number
  data: string
  descricao: string
  membroId?: string
  formaPagamento: "pix" | "dinheiro" | "cartao" | "transferencia" | "boleto"
}

export interface ChurchEvent {
  id: string
  titulo: string
  data: string
  hora: string
  local: string
  tipo: "culto" | "reuniao" | "evento" | "ensaio" | "curso"
  descricao?: string
  /** Igual em todas as datas de um evento que se repete. */
  serieId?: string
}

/** As pessoas vêm com nome e telefone: o líder do ministério não recebe o cadastro delas. */
export interface Ministry {
  id: string
  nome: string
  descricao: string
  funcoes: string[]
  /** Filial do ministério; vazio = igreja toda. */
  congregacao: string
  pessoas: { id: string; nome: string; telefone: string; lider: boolean }[]
}

export type AssignmentStatus = "pendente" | "confirmado" | "recusado"

/** Uma pessoa na escala. Nome e telefone vêm junto: o líder do ministério não recebe o cadastro dela. */
export interface Assignment {
  id: string
  eventoId: string
  ministerioId: string
  membroId: string
  nome: string
  telefone: string
  /** Tem o portal liberado: pode responder por lá. */
  portal: boolean
  funcao: string
  observacao: string
  status: AssignmentStatus
  /** Por que não pode, se a pessoa disse no portal. */
  motivo: string
  /** Dia em que foi avisada; vazio = falta avisar. */
  avisadoEm?: string
}

export interface IssuedCertificate {
  id: string
  membroId: string
  tipo: string
  estilo: CertificateStyle
  emitidoEm: string
  detalhe: string
}

export type CertificateStyle = "classico" | "moderno" | "minimalista"

export interface Cell {
  id: string
  nome: string
  /** Sede ou filial a que a célula pertence. */
  congregacao: string
  /** 0 = domingo … 6 = sábado */
  diaSemana?: number
  horario: string
  endereco: Endereco
  /** Posição da casa do anfitrião; 0/0 quando ainda não foi marcada. */
  lat: number
  lng: number
  /** Até duas pessoas (um casal) em cada função. */
  lideres: string[]
  colideres: string[]
  anfitrioes: string[]
  membroIds: string[]
}

export interface CellVisitor {
  nome: string
  telefone: string
}

export interface CellMeeting {
  id: string
  celulaId: string
  data: string
  presentes: string[]
  visitantes: CellVisitor[]
  observacoes: string
}

export interface CellStudy {
  id: string
  /** Segunda-feira da semana (aaaa-mm-dd). */
  semana: string
  tema: string
  referencia: string
  texto: string
}

export type UserRole = "admin" | "secretaria" | "tesouraria" | "pastor" | "lider"

export interface AppUser {
  id: string
  nome: string
  email: string
  papel: UserRole
  ativo: boolean
  /** Convidado que ainda não fez o primeiro acesso. */
  pendente: boolean
  /** Cadastro de membro da pessoa; é o que liga o líder de célula às células dele. */
  memberId?: string
  /** Filial a que o acesso está restrito (secretaria ou pastor de filial). Vazio = igreja toda. */
  congregacao?: string
  /** Só no `me`: o e-mail está em PLATFORM_ADMIN_EMAILS (mostra o atalho do /admin; quem confere de verdade é a página). */
  dono?: boolean
}

/** Sede ou filial. A sede é a própria igreja: usa o endereço e a posição dela. */
export interface Filial {
  id: string
  nome: string
  sede: boolean
  dirigente: string
  telefone: string
  endereco: Endereco
  lat: number
  lng: number
}

export interface Church {
  id: string
  nome: string
  sigla: string
  cnpj: string
  pastor: string
  telefone: string
  email: string
  endereco: Endereco
  /** Nomes da sede e das filiais, a sede primeiro (é o que vai em `Member.congregacao`). */
  congregacoes: string[]
  filiais: Filial[]
  /** Posição da igreja; 0/0 enquanto o endereço não foi localizado. */
  lat: number
  lng: number
  logoUrl?: string
  /** O que o portal do membro mostra além da própria pessoa (só nomes). */
  portal: { aniversariantes: boolean; colegasCelula: boolean }
}

/** Correção de cadastro pedida pelo membro no portal; só os campos que ele mudou vêm preenchidos. */
export interface MemberCorrection {
  id: string
  membroId: string
  telefone?: string
  email?: string
  endereco?: Endereco
  observacao: string
  criadoEm: string
}

export interface WhatsAppSettings {
  conectado: boolean
  numero?: string
  diasAntecedencia: number
  mensagemAniversario: string
  envioAutomatico: boolean
}

/** Tudo o que o painel precisa, carregado do banco no servidor para a igreja ativa. */
export interface School {
  id: string
  nome: string
  descricao: string
}

export type SituacaoAluno = "cursando" | "concluido" | "desistiu"

/** Pessoas da turma vêm com o nome: o professor nem sempre recebe o cadastro de membro delas. */
export interface SchoolClass {
  id: string
  escolaId: string
  nome: string
  inicio?: string
  horario: string
  local: string
  professores: { id: string; nome: string }[]
  alunos: { id: string; nome: string; situacao: SituacaoAluno; concluidoEm?: string }[]
}

export interface SchoolLesson {
  id: string
  turmaId: string
  data: string
  tema: string
  presentes: string[]
}

export interface AppData {
  me: AppUser
  church: Church
  members: Member[]
  visits: Visit[]
  /** Agenda pastoral, em ordem de dia e hora; só para quem vê as visitas. */
  appointments: Appointment[]
  transactions: Transaction[]
  events: ChurchEvent[]
  /** Todos, para quem cuida das pessoas; os demais, só os que lideram (lib/data.ts › ministriesScope). */
  ministries: Ministry[]
  /** Escalas desses ministérios, de 12 meses atrás em diante. */
  assignments: Assignment[]
  certificates: IssuedCertificate[]
  cells: Cell[]
  /** Reuniões dos últimos 12 meses. */
  cellMeetings: CellMeeting[]
  /** Estudos da semana dos últimos 12 meses e os já programados. */
  cellStudies: CellStudy[]
  /** Correções pedidas no portal e ainda não resolvidas; só para quem pode editar membros. */
  correcoes: MemberCorrection[]
  /** Famílias com pelo menos um membro que o usuário vê. */
  families: Family[]
  schools: School[]
  /** Todas as turmas, ou só as que o usuário ensina (lib/data.ts › turmasVisiveis). */
  schoolClasses: SchoolClass[]
  schoolLessons: SchoolLesson[]
  users: AppUser[]
  whatsapp: WhatsAppSettings
  /** Plano e limite; só para o admin e quem cadastra membros. */
  plano?: PlanoDaIgreja
  /** Chave Pix do apoio ao Cada Ovelha; só para admin, pastor e tesouraria, e só se estiver configurada. */
  pixApoio?: string
  /** WhatsApp de quem cuida do Cada Ovelha (só números, com DDD), para contratar um plano. */
  contato?: string
}
