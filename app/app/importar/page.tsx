"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import { Camera, Download, FileSpreadsheet, TriangleAlert, Upload } from "lucide-react"
import { toast } from "sonner"

import { PageHeader } from "@/components/app/page-header"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { PARENTESCO_LABEL, STATUS_LABEL, formatDate } from "@/lib/format"
import { CAMPOS, acharCabecalho, chaveCelula, contarFamilias, detectarColunas, emLotes, lerTelefones, marcarRepetidos, montarPessoas, semDDD, simplificar, type Mapa, type Pessoa } from "@/lib/importacao"
import { canWrite } from "@/lib/permissions"
import { PlanilhaInvalida, lerPlanilha } from "@/lib/planilha"
import { DIAS_TOLERANCIA } from "@/lib/planos"
import { CARGOS, MINISTERIOS } from "@/lib/listas"
import { useApp, useCongregacoesPermitidas, usePlano } from "@/lib/store"
import { cn } from "@/lib/utils"

const NUMERO = new Intl.NumberFormat("pt-BR")
const LINHAS_NA_TELA = 200

type Grupo = "todas" | "prontas" | "avisos" | "repetidas" | "erros"

const grupoDe = (p: Pessoa): Exclude<Grupo, "todas"> => (p.erro ? "erros" : p.repetido ? "repetidas" : p.avisos.length ? "avisos" : "prontas")
const motivo = (p: Pessoa) => [p.erro, p.repetido, ...p.avisos].filter(Boolean).join(". ")

/** A planilha aberta: a tabela lida e em qual linha estão os títulos. */
interface Arquivo {
  nome: string
  linhas: string[][]
  cabecalho: number
}

function EscolherArquivo({ onArquivo }: { onArquivo: (a: Arquivo) => void }) {
  const [lendo, setLendo] = React.useState(false)
  const [sobre, setSobre] = React.useState(false)

  async function abrir(file: File | undefined) {
    if (!file || lendo) return
    setLendo(true)
    try {
      const { linhas } = await lerPlanilha(file, (l) => acharCabecalho(l).reconhecido)
      const cabecalho = acharCabecalho(linhas).linha
      if (!linhas.slice(cabecalho + 1).some((l) => l.some(Boolean)))
        return void toast.error("A planilha está sem pessoas", { description: "Ela precisa de uma linha com os títulos das colunas e uma linha para cada pessoa." })
      onArquivo({ nome: file.name, linhas, cabecalho })
    } catch (e) {
      toast.error(e instanceof PlanilhaInvalida ? e.message : "Não foi possível abrir este arquivo. Confira a internet e tente de novo.")
    } finally {
      setLendo(false)
    }
  }

  return (
    <Card>
      <CardContent className="py-6">
        <label
          className={cn(
            "flex cursor-pointer flex-col items-center gap-3 rounded-2xl border-2 border-dashed p-12 text-center transition focus-within:border-primary hover:border-primary hover:bg-primary/5",
            sobre && "border-primary bg-primary/5"
          )}
          onDragOver={(e) => { e.preventDefault(); setSobre(true) }}
          onDragLeave={() => setSobre(false)}
          onDrop={(e) => { e.preventDefault(); setSobre(false); abrir(e.dataTransfer.files[0]) }}
        >
          <FileSpreadsheet className="size-12 text-primary" />
          <p className="font-medium">{lendo ? "Abrindo a planilha…" : "Arraste ou clique para escolher a planilha"}</p>
          <p className="max-w-md text-sm text-muted-foreground">
            Excel (.xlsx) ou CSV, do jeito que a igreja já usa. Nada é gravado agora: primeiro você confere.
          </p>
          <input
            type="file"
            accept=".xlsx,.csv,.txt,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            className="sr-only"
            onChange={(e) => {
              abrir(e.target.files?.[0])
              // Permite escolher de novo o mesmo arquivo, depois de corrigido.
              e.target.value = ""
            }}
          />
        </label>
        <div className="mt-4 text-center">
          <Button variant="link" asChild><a href="/modelo-membros.xlsx" download><Download /> Baixar planilha modelo</a></Button>
          <p className="text-sm text-muted-foreground">Para quem ainda não tem a lista no computador.</p>
        </div>
      </CardContent>
    </Card>
  )
}

function Conferir({ arquivo, trocar }: { arquivo: Arquivo; trocar: () => void }) {
  const router = useRouter()
  const addMembers = useApp((s) => s.addMembers)
  const members = useApp((s) => s.members)
  const church = useApp((s) => s.church)
  const cells = useApp((s) => s.cells)
  const ministries = useApp((s) => s.ministries)
  /** Quem não monta célula (o pastor) importa as pessoas sem ela. */
  const comCelulas = useApp((s) => canWrite(s.me.papel, "celulas"))
  const plano = usePlano()
  const congregacoes = useCongregacoesPermitidas()
  const { linhas, cabecalho } = arquivo
  const titulos = linhas[cabecalho]
  const [mapa, setMapa] = React.useState<Mapa>(() => {
    const m = detectarColunas(titulos)
    return comCelulas ? m : { ...m, celula: -1 }
  })
  const [cong, setCong] = React.useState(congregacoes[0] ?? "")
  const [ddd, setDdd] = React.useState(() => lerTelefones(church.telefone, "")[0]?.slice(0, 2) ?? "")
  /** Escolhas feitas à mão, pelo número da linha. Sem escolha, repetidos ficam de fora e os demais entram. */
  const [escolhas, setEscolhas] = React.useState<Record<number, boolean>>({})
  const [grupo, setGrupo] = React.useState<Grupo>("todas")
  const [enviando, setEnviando] = React.useState<number | null>(null)

  const pessoas = React.useMemo(
    () =>
      marcarRepetidos(
        montarPessoas(linhas, cabecalho, mapa, { congregacao: cong, permitidas: congregacoes, todas: church.congregacoes, igreja: church.endereco, cargos: CARGOS, ministerios: [...ministries.map((m) => m.nome), ...MINISTERIOS], ddd }),
        members
      ),
    [linhas, cabecalho, mapa, cong, congregacoes, church, ddd, members, ministries]
  )
  const entra = (p: Pessoa) => !p.erro && (escolhas[p.linha] ?? !p.repetido)
  const selecionadas = pessoas.filter(entra)
  const contagem = { todas: pessoas.length, prontas: 0, avisos: 0, repetidas: 0, erros: 0 }
  for (const p of pessoas) contagem[grupoDe(p)]++
  const doGrupo = pessoas.filter((p) => grupo === "todas" || grupoDe(p) === grupo)

  const faltaDDD = mapa.telefone >= 0 && linhas.some((l, i) => i > cabecalho && semDDD(l[mapa.telefone] ?? ""))
  const sobrando = titulos.filter((t, i) => t && !Object.values(mapa).includes(i))
  const familias = contarFamilias(selecionadas.map((p) => p.dados))
  const existentes = new Set(cells.map((c) => chaveCelula(c.nome)))
  const celulasNovas = new Set(selecionadas.flatMap((p) => (p.dados.celula ? [chaveCelula(p.dados.celula)] : [])).filter((c) => !existentes.has(c))).size
  const jaTem = new Set(ministries.map((m) => simplificar(m.nome)))
  const ministeriosNovos = new Set(selecionadas.flatMap((p) => p.dados.ministerios.map(simplificar)).filter((m) => m && !jaTem.has(m))).size
  const cria = [
    familias && (familias === 1 ? "1 família" : `${NUMERO.format(familias)} famílias`),
    celulasNovas && (celulasNovas === 1 ? "1 célula" : `${NUMERO.format(celulasNovas)} células`),
    ministeriosNovos && (ministeriosNovos === 1 ? "1 ministério" : `${NUMERO.format(ministeriosNovos)} ministérios`),
  ].filter(Boolean)
  const novosAtivos = selecionadas.filter((p) => p.dados.status === "ativo").length
  const limite = plano?.plano.limite ?? null
  const passa = plano && limite !== null && plano.ativos + novosAtivos > limite ? { total: plano.ativos + novosAtivos, limite, bloqueia: !plano.cabem(novosAtivos) } : null

  async function importar() {
    const lotes = emLotes(selecionadas.map((p) => p.dados))
    let feitas = 0
    let semCelula = 0
    let semMinisterio = 0
    setEnviando(0)
    try {
      for (const lote of lotes) {
        const r = await addMembers(lote)
        if (!r.ok) {
          // Quem já entrou passa a aparecer como repetido; é só importar de novo para mandar o resto.
          toast.error(r.error, feitas ? { description: `${feitas} pessoas já entraram. As outras continuam aqui para você tentar de novo.` } : undefined)
          return
        }
        feitas += r.data.membros.length
        semCelula += r.data.semCelula
        semMinisterio += r.data.semMinisterio
        setEnviando(feitas)
      }
    } finally {
      setEnviando(null)
    }
    toast.success(feitas === 1 ? "1 pessoa importada" : `${NUMERO.format(feitas)} pessoas importadas`)
    if (semCelula) toast.warning(`${NUMERO.format(semCelula)} ${semCelula === 1 ? "pessoa ficou" : "pessoas ficaram"} sem célula`, { description: "A célula delas é de outra filial." })
    if (semMinisterio) toast.warning(`${NUMERO.format(semMinisterio)} ${semMinisterio === 1 ? "pessoa ficou" : "pessoas ficaram"} sem algum ministério`, { description: "O ministério é de outra filial." })
    router.push("/app/membros")
  }

  /** As linhas que não entram ou entram incompletas, com o motivo, para corrigir no Excel. */
  function baixarPendencias() {
    const celula = (v: string) => `"${v.replace(/"/g, '""')}"`
    const pendentes = pessoas.filter((p) => p.erro || p.avisos.length)
    const csv = [["Linha", "O que conferir", ...titulos], ...pendentes.map((p) => [String(p.linha), motivo(p), ...linhas[p.linha - 1]])]
      .map((l) => l.map(celula).join(";"))
      .join("\n")
    const url = URL.createObjectURL(new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" }))
    const a = document.createElement("a")
    a.href = url
    a.download = "conferir-membros.csv"
    a.click()
    URL.revokeObjectURL(url)
  }

  const grupos: { id: Grupo; label: string }[] = [
    { id: "todas", label: "Todas" },
    { id: "prontas", label: "Prontas" },
    { id: "avisos", label: "Entram com aviso" },
    { id: "repetidas", label: "Repetidas" },
    { id: "erros", label: "Não entram" },
  ]

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>1. Confira as colunas</CardTitle>
          <CardDescription>
            Ligamos o que deu para reconhecer em {arquivo.nome}. Só o nome é obrigatório.
            {sobrando.length > 0 && ` Colunas da planilha que não serão usadas: ${sobrando.join(", ")}.`}
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {CAMPOS.filter((c) => comCelulas || c.key !== "celula").map((c) => (
            <Field key={c.key}>
              <FieldLabel htmlFor={`col-${c.key}`}>{c.label}</FieldLabel>
              <Select value={String(mapa[c.key])} onValueChange={(v) => setMapa((m) => ({ ...m, [c.key]: Number(v) }))}>
                <SelectTrigger id={`col-${c.key}`} className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="-1">Não tem na planilha</SelectItem>
                  {titulos.map((t, i) => <SelectItem key={i} value={String(i)}>{t || `Coluna ${i + 1}`}</SelectItem>)}
                </SelectContent>
              </Select>
            </Field>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>2. O que a planilha não diz</CardTitle>
          <CardDescription>
            O que faltar fica em branco para completar depois. Sem essas colunas, a pessoa entra como Ativo, no cargo Membro e sem batismo marcado.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field>
            <FieldLabel htmlFor="cong">Congregação de quem está sem</FieldLabel>
            <Select value={cong} onValueChange={setCong}>
              <SelectTrigger id="cong" className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>{congregacoes.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
            </Select>
          </Field>
          {faltaDDD && (
            <Field>
              <FieldLabel htmlFor="ddd">DDD dos telefones sem DDD</FieldLabel>
              <Input id="ddd" inputMode="numeric" maxLength={2} placeholder="62" value={ddd} onChange={(e) => setDdd(e.target.value.replace(/\D/g, ""))} />
            </Field>
          )}
        </CardContent>
      </Card>

      {passa && (
        <div className="flex gap-3 rounded-xl border border-highlight/50 bg-highlight/10 p-4 text-sm">
          <TriangleAlert className="mt-0.5 size-5 shrink-0" />
          <p>
            Com esta lista a igreja fica com {NUMERO.format(passa.total)} membros ativos, e o plano {plano!.plano.nome} vai até {NUMERO.format(passa.limite)}.{" "}
            {passa.bloqueia
              ? "O prazo para escolher um plano já terminou: o administrador escolhe em Configurações › Plano antes de importar."
              : `Pode importar todos: vocês têm ${plano!.prazo ? `até ${plano!.prazo.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}` : `${DIAS_TOLERANCIA} dias`} para escolher um plano, e nenhum cadastro é apagado.`}
          </p>
        </div>
      )}

      <Card className="gap-0 p-0">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b p-4">
          <div>
            <p className="font-medium">3. Confira as pessoas</p>
            <p className="text-sm text-muted-foreground">Repetidas ficam desmarcadas. Marque se for outra pessoa com o mesmo nome.</p>
            {cria.length > 0 && (
              <p className="text-sm">
                O sistema também vai criar {new Intl.ListFormat("pt-BR").format(cria.map(String))}.
                {celulasNovas > 0 && " Depois, complete o líder, o dia e o local em Células."}
              </p>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {contagem.erros + contagem.avisos > 0 && <Button variant="outline" onClick={baixarPendencias}><Download /> Baixar o que conferir</Button>}
            <Button variant="outline" onClick={trocar} disabled={enviando !== null}>Trocar arquivo</Button>
            <Button onClick={importar} disabled={enviando !== null || selecionadas.length === 0 || !!passa?.bloqueia}>
              <Upload /> {enviando === null ? `Importar ${NUMERO.format(selecionadas.length)}` : `Importando… ${enviando ? NUMERO.format(enviando) : ""}`}
            </Button>
          </div>
        </div>
        <div className="flex flex-wrap gap-2 border-b p-4">
          {grupos.filter((g) => g.id === "todas" || contagem[g.id] > 0).map((g) => (
            <Button key={g.id} size="sm" variant={grupo === g.id ? "default" : "outline"} aria-pressed={grupo === g.id} onClick={() => setGrupo(g.id)}>
              {g.label} ({NUMERO.format(contagem[g.id])})
            </Button>
          ))}
        </div>
        <div className="max-h-128 overflow-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-10"><span className="sr-only">Importar</span></TableHead>
                <TableHead>Linha</TableHead>
                <TableHead>Nome</TableHead>
                <TableHead>O que conferir</TableHead>
                <TableHead>Telefone</TableHead>
                <TableHead>Nascimento</TableHead>
                <TableHead>Bairro</TableHead>
                <TableHead>Congregação</TableHead>
                {(mapa.familia >= 0 || mapa.familiaCodigo >= 0) && <TableHead>Família</TableHead>}
                {mapa.ministerios >= 0 && <TableHead>Ministérios</TableHead>}
                {mapa.celula >= 0 && <TableHead>Célula</TableHead>}
                <TableHead>Situação</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {doGrupo.slice(0, LINHAS_NA_TELA).map((p) => (
                <TableRow key={p.linha} className={cn(!entra(p) && "text-muted-foreground")}>
                  <TableCell>
                    <Checkbox
                      aria-label={`Importar ${p.dados.nome || `linha ${p.linha}`}`}
                      checked={entra(p)}
                      disabled={!!p.erro || enviando !== null}
                      onCheckedChange={(v) => setEscolhas((e) => ({ ...e, [p.linha]: v === true }))}
                    />
                  </TableCell>
                  <TableCell>{p.linha}</TableCell>
                  <TableCell className="font-medium">{p.dados.nome || "Sem nome"}</TableCell>
                  <TableCell className={cn("max-w-80 min-w-48 text-sm whitespace-normal", p.erro && "text-destructive")}>{motivo(p)}</TableCell>
                  <TableCell>{p.dados.telefone}</TableCell>
                  <TableCell>{p.dados.nascimento ? formatDate(p.dados.nascimento) : ""}</TableCell>
                  <TableCell>{p.dados.endereco.bairro}</TableCell>
                  <TableCell>{p.dados.congregacao}</TableCell>
                  {(mapa.familia >= 0 || mapa.familiaCodigo >= 0) && (
                    <TableCell>{p.dados.familia && `${p.dados.familia.nome} (${PARENTESCO_LABEL[p.dados.familia.parentesco]})`}</TableCell>
                  )}
                  {mapa.ministerios >= 0 && <TableCell>{p.dados.ministerios.join(", ")}</TableCell>}
                  {mapa.celula >= 0 && <TableCell>{p.dados.celula}</TableCell>}
                  <TableCell>{p.erro ? "" : STATUS_LABEL[p.dados.status]}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
        {doGrupo.length > LINHAS_NA_TELA && (
          <p className="border-t p-4 text-sm text-muted-foreground">
            Mostrando as primeiras {LINHAS_NA_TELA} de {NUMERO.format(doGrupo.length)}. Todas as marcadas serão importadas.
          </p>
        )}
      </Card>
    </div>
  )
}

function Planilha() {
  const [arquivo, setArquivo] = React.useState<Arquivo | null>(null)
  return arquivo ? <Conferir arquivo={arquivo} trocar={() => setArquivo(null)} /> : <EscolherArquivo onArquivo={setArquivo} />
}

function Foto() {
  return (
    <Card>
      <CardContent className="flex flex-col items-center gap-3 py-12 text-center">
        <Camera className="size-12 text-muted-foreground" />
        <p className="font-medium">Leitura da ficha por foto: em breve</p>
        <p className="max-w-md text-sm text-muted-foreground">
          Por enquanto, digite as fichas de papel na planilha modelo e importe todas de uma vez.
        </p>
      </CardContent>
    </Card>
  )
}

export default function ImportarPage() {
  const pode = useApp((s) => canWrite(s.me.papel, "membros"))
  if (!pode)
    return (
      <>
        <PageHeader title="Importar membros" />
        <Card><CardContent className="py-12 text-center text-muted-foreground">Sua função não permite cadastrar membros.</CardContent></Card>
      </>
    )

  return (
    <>
      <PageHeader title="Importar membros" description="Traga a planilha que você já tem." />
      <Tabs defaultValue="planilha">
        <TabsList>
          <TabsTrigger value="planilha"><FileSpreadsheet /> Planilha</TabsTrigger>
          <TabsTrigger value="foto"><Camera /> Foto da ficha <Badge variant="secondary">em breve</Badge></TabsTrigger>
        </TabsList>
        <TabsContent value="planilha"><Planilha /></TabsContent>
        <TabsContent value="foto"><Foto /></TabsContent>
      </Tabs>
    </>
  )
}
