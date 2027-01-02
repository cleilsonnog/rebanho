import { randomUUID } from "node:crypto"

import { hojeISO } from "./format"
import type { Prisma } from "./generated/prisma/client"
import { seedCertificates, seedChurch, seedEvents, seedMembers, seedTransactions, seedVisits } from "./seed"

// Sem "server-only" para que o `prisma/seed.ts` (rodado com tsx) também use estas funções.

const date = (iso: string) => new Date(`${iso}T00:00:00Z`)

/** Os dados de exemplo foram escritos como se hoje fosse este dia. */
const REFERENCIA = "2026-10-24"
const SEMANA = 7 * 86_400_000

/** Leva uma data do exemplo para perto de hoje, em semanas inteiras (o culto de domingo continua no domingo). */
const recente = (iso: string) => {
  const semanas = Math.floor((date(hojeISO()).getTime() - date(REFERENCIA).getTime()) / SEMANA)
  return new Date(date(iso).getTime() + Math.max(0, semanas) * SEMANA)
}

const AGENDA_PASTORAL = [
  { dias: 0, tipo: "gabinete", hora: "19:00", motivo: "Aconselhamento", observacao: "" },
  { dias: 1, tipo: "gabinete", hora: "15:00", motivo: "Aconselhamento", observacao: "Vem com a esposa." },
  { dias: 1, tipo: "gabinete", hora: "16:00", motivo: "Acompanhamento", observacao: "" },
  { dias: 3, tipo: "visita", hora: "19:30", motivo: "Enfermidade", observacao: "Levar a Santa Ceia." },
  { dias: 6, tipo: "visita", hora: "", motivo: "Visitante novo", observacao: "Confirmar a hora com a família." },
] as const

/** Apaga famílias, escolas, ministérios, estudos, células, membros, visitas, agenda pastoral, lançamentos, eventos, certificados e congregações da igreja. */
export async function clearChurchData(tx: Prisma.TransactionClient, churchId: string) {
  const where = { churchId }
  // Quem tinha acesso só a uma filial fica desativado (as filiais vão ser apagadas): o admin reativa e
  // escolhe a filial de novo. Apagar o vínculo sem desativar daria acesso à igreja toda.
  await tx.churchUser.updateMany({ where: { churchId, congregationId: { not: null } }, data: { congregationId: null, ativo: false } })
  await tx.school.deleteMany({ where })
  await tx.cell.deleteMany({ where })
  await tx.cellStudy.deleteMany({ where })
  await tx.visit.deleteMany({ where })
  await tx.appointment.deleteMany({ where })
  await tx.certificate.deleteMany({ where })
  await tx.transaction.deleteMany({ where })
  await tx.member.deleteMany({ where })
  await tx.family.deleteMany({ where })
  await tx.event.deleteMany({ where })
  await tx.ministry.deleteMany({ where })
  await tx.congregation.deleteMany({ where })
}

/** Insere os dados de exemplo na igreja, com ids novos para não colidir com os de outra igreja. */
export async function insertDemoData(tx: Prisma.TransactionClient, churchId: string) {
  await tx.congregation.createMany({
    data: seedChurch.congregacoes.map((nome) => ({ churchId, nome, ...FILIAIS_EXEMPLO[nome] })),
  })
  const congs = await tx.congregation.findMany({ where: { churchId } })
  const congId = new Map(congs.map((c) => [c.nome, c.id]))
  const memberId = new Map(seedMembers.map((m) => [m.id, randomUUID()]))

  await tx.member.createMany({
    data: seedMembers.map(({ id, endereco, congregacao, nascimento, dataBatismo, membroDesde, ministerios: _min, ...m }) => ({
      ...m,
      ...endereco,
      id: memberId.get(id),
      churchId,
      congregationId: congId.get(congregacao),
      nascimento: date(nascimento),
      dataBatismo: dataBatismo ? date(dataBatismo) : null,
      membroDesde: recente(membroDesde),
    })),
  })

  await tx.visit.createMany({
    data: seedVisits.map(({ id: _id, membroId, data, proximaVisita, ...v }) => ({
      ...v,
      churchId,
      memberId: memberId.get(membroId)!,
      data: recente(data),
      proximaVisita: proximaVisita ? recente(proximaVisita) : null,
    })),
  })

  // Agenda pastoral da semana, contada a partir de hoje.
  const naSemana = seedMembers.filter((m) => m.status !== "transferido").slice(20, 20 + AGENDA_PASTORAL.length)
  await tx.appointment.createMany({
    data: naSemana.map((m, i) => {
      const { dias, ...a } = AGENDA_PASTORAL[i]
      return { ...a, churchId, memberId: memberId.get(m.id)!, responsavel: seedChurch.pastor, data: new Date(date(hojeISO()).getTime() + dias * 86_400_000) }
    }),
  })

  await tx.transaction.createMany({
    data: seedTransactions.map(({ id: _id, membroId, data, ...t }) => ({
      ...t,
      churchId,
      memberId: membroId && memberId.get(membroId),
      data: recente(data),
    })),
  })

  await tx.event.createMany({
    // Os cultos e a EBD são os que se repetem toda semana: cada um é uma série.
    data: seedEvents.map(({ id: _id, data, ...e }) => ({ ...e, churchId, data: recente(data), serieId: SEMANAIS.has(e.titulo) ? `${churchId}-${e.titulo}` : null })),
  })

  await tx.certificate.createMany({
    data: seedCertificates.map(({ id: _id, membroId, emitidoEm, ...c }) => ({
      ...c,
      churchId,
      memberId: memberId.get(membroId)!,
      emitidoEm: recente(emitidoEm),
    })),
  })

  await insertDemoMinistries(tx, churchId, (id) => memberId.get(id)!)
  await insertDemoEscalas(tx, churchId)
  await insertDemoCells(tx, churchId, (id) => memberId.get(id)!)
  await insertDemoSchools(tx, churchId, (id) => memberId.get(id)!)
  await insertDemoFamilies(tx, churchId, (id) => memberId.get(id)!)
  await tx.cellStudy.createMany({ data: ESTUDOS.map(({ semana, ...e }) => ({ ...e, churchId, semana: recente(semana) })) })
}

const SEMANAIS = new Set(["Escola Bíblica Dominical", "Culto de Celebração", "Culto de Oração"])

const FUNCOES_EXEMPLO: Record<string, string[] | undefined> = {
  Louvor: ["Voz", "Violão", "Teclado", "Baixo", "Bateria"],
  Recepção: ["Porta", "Estacionamento", "Visitantes"],
  Mídia: ["Som", "Projeção", "Transmissão"],
  Infantil: ["Professor", "Auxiliar"],
}

/** Os ministérios marcados nos membros de exemplo, cada um com até dois adultos na liderança. */
async function insertDemoMinistries(tx: Prisma.TransactionClient, churchId: string, novoId: (seedId: string) => string) {
  const nomes = [...new Set(seedMembers.flatMap((m) => m.ministerios))]
  const criados = await tx.ministry.createManyAndReturn({ data: nomes.map((nome) => ({ churchId, nome, funcoes: FUNCOES_EXEMPLO[nome] ?? [] })) })
  await tx.ministryMember.createMany({
    data: criados.flatMap(({ id: ministryId, nome }) => {
      const pessoas = seedMembers.filter((m) => m.ministerios.includes(nome))
      const lideres = new Set(pessoas.filter((m) => m.status === "ativo" && m.nascimento <= "2000-01-01").slice(0, 2).map((m) => m.id))
      return pessoas.map((m) => ({ ministryId, memberId: novoId(m.id), lider: lideres.has(m.id) }))
    }),
  })
}

/** Louvor e Recepção escalados nos cultos de domingo, dos últimos quatro aos próximos três; os próximos com respostas variadas. */
async function insertDemoEscalas(tx: Prisma.TransactionClient, churchId: string) {
  const hoje = date(hojeISO())
  const cultos = await tx.event.findMany({
    where: { churchId, titulo: "Culto de Celebração", data: { gte: new Date(hoje.getTime() - 4 * SEMANA), lt: new Date(hoje.getTime() + 3 * SEMANA) } },
    orderBy: { data: "asc" },
  })
  const ministerios = await tx.ministry.findMany({
    where: { churchId, nome: { in: ["Louvor", "Recepção"] } },
    include: { members: { where: { member: { status: "ativo" } }, orderBy: { memberId: "asc" } } },
  })
  await tx.assignment.createMany({
    data: cultos.flatMap((e, semana) =>
      ministerios.flatMap((m) =>
        m.members.slice(0, 7).flatMap(({ memberId }, i, todos) => {
          // Rodízio: a cada semana entram os quatro seguintes.
          const vaga = (i - semana + todos.length * 10) % todos.length
          if (vaga >= 4) return []
          const status = e.data < hoje || vaga < 2 ? ("confirmado" as const) : vaga === 2 ? ("recusado" as const) : ("pendente" as const)
          return [{ churchId, eventId: e.id, ministryId: m.id, memberId, funcao: m.funcoes[vaga] ?? "", status, motivo: status === "recusado" ? "Vou estar viajando." : "" }]
        })
      )
    ),
  })
}

const ESTUDOS = [
  {
    semana: "2026-10-26",
    tema: "Perseverar na oração",
    referencia: "Lucas 18:1-8",
    texto:
      "Quebra-gelo: conte de uma oração que demorou a ser respondida.\n\nLeitura: Lucas 18:1-8.\n\n1. Por que Jesus conta essa parábola?\n2. O que a insistência da viúva ensina sobre a nossa oração?\n3. Quais pedidos você tem deixado de apresentar a Deus?\n\nDesafio da semana: escolha um pedido e ore por ele todos os dias.",
  },
  {
    semana: "2026-10-19",
    tema: "O bom pastor",
    referencia: "João 10:1-18",
    texto:
      "Quebra-gelo: quem cuidou de você quando você era criança?\n\nLeitura: João 10:1-18.\n\n1. Como o bom pastor se diferencia do mercenário?\n2. O que significa conhecer a voz do pastor?\n3. Quem, perto de você, precisa ser cuidado nesta semana?\n\nDesafio da semana: visite ou ligue para alguém que está afastado.",
  },
  {
    semana: "2026-10-12",
    tema: "Alegria em qualquer situação",
    referencia: "Filipenses 4:4-13",
    texto:
      "Quebra-gelo: o que te deixou alegre nesta semana?\n\nLeitura: Filipenses 4:4-13.\n\n1. Paulo escreve da prisão. De onde vem a alegria dele?\n2. Como trocar a ansiedade pela oração com gratidão?\n3. Em que área você precisa aprender a ter contentamento?\n\nDesafio da semana: anote três motivos de gratidão por dia.",
  },
  {
    semana: "2026-10-05",
    tema: "Uma igreja nas casas",
    referencia: "Atos 2:42-47",
    texto:
      "Quebra-gelo: qual refeição em família você nunca esqueceu?\n\nLeitura: Atos 2:42-47.\n\n1. Quais eram as práticas da igreja primitiva?\n2. Por que as casas eram tão importantes?\n3. Quem podemos convidar para a próxima reunião?\n\nDesafio da semana: convide um vizinho para a célula.",
  },
]

/** Endereço e dirigente das filiais de exemplo (a sede usa o endereço da igreja). */
const FILIAIS_EXEMPLO: Record<string, Omit<Prisma.CongregationCreateManyInput, "churchId" | "nome"> | undefined> = {
  "Congregação Leste": {
    dirigente: "Pb. André Lima",
    telefone: "(62) 3211-4040",
    rua: "Rua 220",
    numero: "45",
    bairro: "Setor Leste Universitário",
    cidade: "Goiânia",
    uf: "GO",
    cep: "74610-200",
    lat: -16.6795,
    lng: -49.2412,
  },
  "Congregação Sul": {
    dirigente: "Ev. Paulo Mendes",
    telefone: "(62) 3255-1818",
    rua: "Av. Rio Verde",
    numero: "980",
    bairro: "Parque Amazônia",
    cidade: "Goiânia",
    uf: "GO",
    cep: "74840-180",
    lat: -16.7392,
    lng: -49.2849,
  },
}

const CELULAS = [
  { nome: "Betesda", diaSemana: 3, horario: "19:30" },
  { nome: "Siloé", diaSemana: 4, horario: "20:00" },
  { nome: "Emaús", diaSemana: 2, horario: "19:30" },
  { nome: "Betel", diaSemana: 5, horario: "20:00" },
]

/** Uma célula por bairro: casal de líderes, casal de colíderes, anfitriões e as últimas quatro reuniões. */
async function insertDemoCells(tx: Prisma.TransactionClient, churchId: string, novoId: (seedId: string) => string) {
  // Adultos ativos, casados primeiro: a liderança sai daqui.
  const sede = await tx.congregation.findFirstOrThrow({ where: { churchId }, orderBy: { id: "asc" } })
  const adultos = seedMembers
    .filter((m) => m.status === "ativo" && m.nascimento <= "2004-01-01")
    .sort((a, b) => Number(b.estadoCivil === "casado") - Number(a.estadoCivil === "casado"))
  const adultosNo = (b: string) => adultos.filter((m) => m.endereco.bairro === b).length
  const bairros = [...new Set(seedMembers.map((m) => m.endereco.bairro))].sort((a, b) => adultosNo(b) - adultosNo(a))

  for (const [i, c] of CELULAS.entries()) {
    const doBairro = seedMembers.filter((m) => m.endereco.bairro === bairros[i] && m.status !== "transferido")
    const daqui = adultos.filter((m) => m.endereco.bairro === bairros[i])
    const homens = daqui.filter((m) => m.sexo === "M")
    const mulheres = daqui.filter((m) => m.sexo === "F")
    if (homens.length < 2 || mulheres.length < 2) continue

    const lideres = [homens[0], mulheres[0]]
    const colideres = [homens[1], mulheres[1]]
    const anfitriao = mulheres[2] ?? lideres[1]
    const lideranca = new Set([...lideres, ...colideres, anfitriao].map((m) => m.id))
    const membros = [...lideranca, ...doBairro.filter((m) => !lideranca.has(m.id)).slice(0, 8).map((m) => m.id)]

    const cell = await tx.cell.create({
      data: { churchId, congregationId: sede.id, ...c, ...anfitriao.endereco, lat: anfitriao.lat, lng: anfitriao.lng },
    })
    await tx.cellLeader.createMany({
      data: [
        ...lideres.map((m) => ({ cellId: cell.id, memberId: novoId(m.id), funcao: "lider" as const })),
        ...colideres.map((m) => ({ cellId: cell.id, memberId: novoId(m.id), funcao: "colider" as const })),
        { cellId: cell.id, memberId: novoId(anfitriao.id), funcao: "anfitriao" as const },
      ],
    })
    await tx.member.updateMany({ where: { churchId, id: { in: membros.map(novoId) } }, data: { cellId: cell.id } })

    // As quatro últimas semanas, no dia da semana da célula.
    const ref = recente(REFERENCIA)
    const ultima = new Date(ref.getTime() - ((ref.getUTCDay() - c.diaSemana + 7) % 7) * 86_400_000)
    for (let s = 0; s < 4; s++) {
      const meeting = await tx.cellMeeting.create({
        data: {
          churchId,
          cellId: cell.id,
          data: new Date(ultima.getTime() - s * 7 * 86_400_000),
          observacoes: [
            "Boa participação no estudo. Pedidos de oração pela família do anfitrião.",
            "Noite de louvor e testemunhos.",
            "Dois membros justificaram a falta por viagem.",
            "",
          ][s],
          visitantes: s % 2 === 0 ? { create: [{ nome: "Carla Mendonça", telefone: "(62) 98123-4455" }] } : undefined,
        },
      })
      await tx.cellAttendance.createMany({
        data: membros.filter((_, j) => (j + s + i) % 4 !== 0).map((id) => ({ meetingId: meeting.id, memberId: novoId(id) })),
      })
    }
  }
}

type Matricula = { situacao?: "concluido" | "desistiu"; concluidoEm?: Date }
const cursando = (): Matricula => ({})

const dias = (inicio: string, n: number) => Array.from({ length: n }, (_, i) => new Date(recente(inicio).getTime() + i * 7 * 86_400_000))

/**
 * Escola de Batismo (uma turma encerrada e uma em andamento) e Escola de Discípulos, com aulas semanais
 * até agora e quase todos presentes.
 */
async function insertDemoSchools(tx: Prisma.TransactionClient, churchId: string, novoId: (seedId: string) => string) {
  const ativos = seedMembers.filter((m) => m.status === "ativo")
  const professores = ativos.filter((m) => m.cargo !== "Membro" && m.nascimento <= "1990-01-01")
  const naoBatizados = ativos.filter((m) => !m.batizado && m.nascimento <= "2014-01-01")
  const batizados = ativos.filter((m) => m.batizado && m.nascimento <= "2004-01-01" && m.cargo === "Membro")

  const turmas = [
    {
      escola: { nome: "Escola de Batismo", descricao: "Oito aulas para quem deseja ser batizado nas águas: fé, arrependimento, batismo e vida na igreja." },
      nome: "1ª turma",
      inicio: "2026-08-02",
      horario: "Domingos, 9h",
      local: "Sala 2 do templo",
      professor: professores[0],
      alunos: naoBatizados.slice(0, 6),
      aulas: dias("2026-08-02", 8),
      // Cinco concluíram; o último desistiu.
      situacao: (i: number): Matricula => (i < 5 ? { situacao: "concluido", concluidoEm: recente("2026-09-20") } : { situacao: "desistiu" }),
    },
    {
      escola: { nome: "Escola de Batismo" },
      nome: "2ª turma",
      inicio: "2026-10-04",
      horario: "Domingos, 9h",
      local: "Sala 2 do templo",
      professor: professores[0],
      alunos: naoBatizados.slice(6, 14),
      aulas: dias("2026-10-04", 3),
      situacao: cursando,
    },
    {
      escola: { nome: "Escola de Discípulos", descricao: "Fundamentos da vida cristã para novos convertidos e membros recém-chegados." },
      nome: "Turma de quarta",
      inicio: "2026-08-05",
      horario: "Quartas, 20h",
      local: "Sala 1 do templo",
      professor: professores[1],
      alunos: batizados.slice(0, 10),
      aulas: dias("2026-08-05", 12),
      situacao: cursando,
    },
  ]

  const escolas = new Map<string, string>()
  for (const t of turmas) {
    if (!t.professor || t.alunos.length === 0) continue
    if (!escolas.has(t.escola.nome)) escolas.set(t.escola.nome, (await tx.school.create({ data: { ...t.escola, churchId } })).id)
    const turma = await tx.schoolClass.create({
      data: {
        churchId,
        schoolId: escolas.get(t.escola.nome)!,
        nome: t.nome,
        inicio: recente(t.inicio),
        horario: t.horario,
        local: t.local,
        teachers: { create: { memberId: novoId(t.professor.id) } },
        students: { create: t.alunos.map((m, i) => ({ memberId: novoId(m.id), ...t.situacao(i) })) },
      },
    })
    for (const [s, dia] of t.aulas.entries()) {
      // Quem desistiu parou de vir na metade; os demais faltam de vez em quando.
      const presentes = t.alunos.filter((_, i) => (i + s) % 6 !== 0 && !(t.situacao(i).situacao === "desistiu" && s >= t.aulas.length / 2))
      await tx.schoolLesson.create({
        data: {
          churchId,
          classId: turma.id,
          data: dia,
          presencas: { create: presentes.map((m) => ({ memberId: novoId(m.id) })) },
        },
      })
    }
  }
}

/**
 * Algumas famílias com os membros de exemplo: casais com filhos, casal sem filhos e mãe com filho.
 * A família mora junto: todos ficam com o endereço do responsável.
 */
async function insertDemoFamilies(tx: Prisma.TransactionClient, churchId: string, novoId: (seedId: string) => string) {
  const livres = seedMembers.filter((m) => m.status !== "transferido")
  const usados = new Set<string>()
  const pegar = (f: (m: (typeof livres)[number]) => boolean) => {
    const m = livres.find((x) => !usados.has(x.id) && f(x))
    if (m) usados.add(m.id)
    return m
  }
  const adulto = (sexo: "M" | "F", estadoCivil?: string) => (m: (typeof livres)[number]) =>
    m.sexo === sexo && m.nascimento <= "1996-01-01" && m.nascimento >= "1966-01-01" && (!estadoCivil || m.estadoCivil === estadoCivil)
  const crianca = (m: (typeof livres)[number]) => m.nascimento > "2008-11-01"

  const composicoes: { responsavel: "M" | "F"; conjuge: boolean; filhos: number }[] = [
    { responsavel: "M", conjuge: true, filhos: 2 },
    { responsavel: "M", conjuge: true, filhos: 1 },
    { responsavel: "M", conjuge: true, filhos: 3 },
    { responsavel: "M", conjuge: true, filhos: 0 },
    { responsavel: "F", conjuge: false, filhos: 1 },
  ]
  for (const c of composicoes) {
    const resp = pegar(adulto(c.responsavel, c.conjuge ? "casado" : undefined))
    if (!resp) continue
    const conj = c.conjuge ? pegar(adulto(c.responsavel === "M" ? "F" : "M", "casado")) : undefined
    const filhos = Array.from({ length: c.filhos }, () => pegar(crianca)).filter((m) => !!m)
    const sobrenome = resp.nome.split(" ").at(-1)
    const familia = await tx.family.create({ data: { churchId, nome: `Família ${sobrenome}` } })
    const pessoas = [
      { m: resp, parentesco: "responsavel" as const },
      ...(conj ? [{ m: conj, parentesco: "conjuge" as const }] : []),
      ...filhos.map((m) => ({ m, parentesco: "filho" as const })),
    ]
    // Os filhos levam os sobrenomes do responsável, para a família de exemplo parecer de verdade.
    const sobrenomes = resp.nome.split(" ").slice(1).join(" ")
    for (const { m, parentesco } of pessoas) {
      const nome = parentesco === "filho" ? `${m.nome.split(" ")[0]} ${sobrenomes}` : undefined
      await tx.member.update({
        where: { id: novoId(m.id) },
        data: { familyId: familia.id, parentesco, nome, ...resp.endereco, lat: resp.lat, lng: resp.lng },
      })
    }
  }
}
