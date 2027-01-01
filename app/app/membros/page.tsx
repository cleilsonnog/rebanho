"use client"

import * as React from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { Download, KeyRound, MoreHorizontal, Search, Upload, UserPlus } from "lucide-react"
import { toast } from "sonner"

import { CorrecoesPendentes } from "@/components/app/correcoes"
import { MemberAvatar, StatusBadge } from "@/components/app/member-avatar"
import { PageHeader } from "@/components/app/page-header"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { CARGOS } from "@/lib/listas"
import { PARENTESCO_LABEL, STATUS_LABEL, age, semAcento, whatsappLink } from "@/lib/format"
import { notify } from "@/hooks/use-form-action"
import { canWrite } from "@/lib/permissions"
import { useApp } from "@/lib/store"
import type { Member, MemberStatus } from "@/lib/types"

const PAGE_SIZE = 15
const ORDEM_PARENTESCO = Object.keys(PARENTESCO_LABEL)

function toCSV(members: Member[], familia: (m: Member) => string) {
  const header = ["Nome", "Sexo", "Nascimento", "Telefone", "E-mail", "Bairro", "Cidade", "Congregação", "Cargo", "Situação", "Batizado", "Família", "Parentesco"]
  const rows = members.map((m) => [
    m.nome, m.sexo ?? "", m.nascimento ?? "", m.telefone, m.email, m.endereco.bairro, m.endereco.cidade,
    m.congregacao, m.cargo, STATUS_LABEL[m.status], m.batizado ? "Sim" : "Não",
    familia(m), m.parentesco ? PARENTESCO_LABEL[m.parentesco] : "",
  ])
  return [header, ...rows].map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(";")).join("\n")
}

export default function MembrosPage() {
  const router = useRouter()
  const members = useApp((s) => s.members)
  const families = useApp((s) => s.families)
  const nomeFamilia = React.useMemo(() => {
    const nomes = new Map(families.map((f) => [f.id, f.nome]))
    return (m: Member) => (m.familiaId ? (nomes.get(m.familiaId) ?? "") : "")
  }, [families])
  const congregacoes = useApp((s) => s.church.congregacoes)
  const removeMember = useApp((s) => s.removeMember)
  // Os cargos do sistema e os que vieram na lista importada.
  const cargos = React.useMemo(() => [...new Set<string>([...CARGOS, ...members.map((m) => m.cargo)])], [members])
  const enablePortalForAll = useApp((s) => s.enablePortalForAll)
  const pode = useApp((s) => canWrite(s.me.papel, "membros"))

  const [q, setQ] = React.useState("")
  const [status, setStatus] = React.useState<"todos" | MemberStatus>("todos")
  const [cong, setCong] = React.useState("todas")
  const [cargo, setCargo] = React.useState("todos")
  // "todas", "com", "sem" ou o id de uma família.
  const [familia, setFamilia] = React.useState("todas")
  const [pagina, setPage] = React.useState(0)
  const resetting = <T,>(set: (v: T) => void) => (v: T) => {
    set(v)
    setPage(0)
  }

  const filtered = React.useMemo(() => {
    const term = semAcento(q)
    return members
      .filter((m) => status === "todos" || m.status === status)
      .filter((m) => cong === "todas" || m.congregacao === cong)
      .filter((m) => cargo === "todos" || m.cargo === cargo)
      .filter((m) => (familia === "todas" ? true : familia === "com" ? !!m.familiaId : familia === "sem" ? !m.familiaId : m.familiaId === familia))
      .filter(
        (m) =>
          !term ||
          semAcento(m.nome).includes(term) ||
          m.telefone.replace(/\D/g, "").includes(term.replace(/\D/g, "") || "§") ||
          semAcento(m.endereco.bairro).includes(term) ||
          semAcento(nomeFamilia(m)).includes(term)
      )
      .sort((a, b) =>
        // Filtrando por família, os familiares ficam juntos: responsável, cônjuge, filhos (do mais velho), outros.
        familia !== "todas" && familia !== "sem"
          ? nomeFamilia(a).localeCompare(nomeFamilia(b), "pt-BR") ||
            ORDEM_PARENTESCO.indexOf(a.parentesco ?? "outro") - ORDEM_PARENTESCO.indexOf(b.parentesco ?? "outro") ||
            (a.nascimento ?? "9").localeCompare(b.nascimento ?? "9")
          : a.nome.localeCompare(b.nome, "pt-BR")
      )
  }, [members, q, status, cong, cargo, familia, nomeFamilia])

  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  // Excluir a última pessoa da última página volta para a anterior.
  const page = Math.min(pagina, pages - 1)
  const visible = filtered.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE)

  async function liberarPortal() {
    const n = members.filter((m) => !m.portal && m.email && (m.status === "ativo" || m.status === "afastado")).length
    if (n === 0) return toast.info("Todos os membros ativos com e-mail já têm o portal liberado.")
    if (!confirm(`Liberar o portal do membro para ${n} pessoa(s) ativas ou afastadas com e-mail? Cada uma entra com o próprio e-mail.`)) return
    const r = await enablePortalForAll()
    if (r.ok) toast.success(`Portal liberado para ${r.data.length} pessoa(s). Mande o link /membro para elas.`)
    else toast.error(r.error)
  }

  function exportCSV() {
    const blob = new Blob(["﻿" + toCSV(filtered, nomeFamilia)], { type: "text/csv;charset=utf-8" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = "membros.csv"
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <>
      <PageHeader title="Membros" description={`${members.length} pessoas cadastradas${families.length ? ` · ${families.length} famílias` : ""}`}>
        {/* Exportar tira os dados do sistema: só quem já vê o cadastro completo. */}
        {pode && <Button variant="outline" onClick={exportCSV}><Download /> Exportar</Button>}
        {pode && <Button variant="outline" asChild><Link href="/app/importar"><Upload /> Importar</Link></Button>}
        {pode && <Button variant="outline" onClick={liberarPortal}><KeyRound /> Liberar portal</Button>}
        {pode && <Button asChild><Link href="/app/membros/novo"><UserPlus /> Novo membro</Link></Button>}
      </PageHeader>

      <CorrecoesPendentes />

      <Card className="gap-0 p-0">
        <div className="flex flex-col gap-2 border-b p-4 lg:flex-row">
          <div className="relative flex-1">
            <Search className="absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={q} onChange={(e) => resetting(setQ)(e.target.value)} placeholder="Buscar por nome, telefone, bairro ou família" className="pl-8" />
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:flex">
            <Select value={status} onValueChange={resetting((v: string) => setStatus(v as typeof status))}>
              <SelectTrigger className="w-full lg:w-44"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todas situações</SelectItem>
                {Object.entries(STATUS_LABEL).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={cong} onValueChange={resetting(setCong)}>
              <SelectTrigger className="w-full lg:w-48"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="todas">Todas congregações</SelectItem>
                {congregacoes.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={cargo} onValueChange={resetting(setCargo)}>
              <SelectTrigger className="w-full lg:w-40"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todos cargos</SelectItem>
                {cargos.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={familia} onValueChange={resetting(setFamilia)}>
              <SelectTrigger className="w-full lg:w-44" aria-label="Família"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="todas">Todas as famílias</SelectItem>
                <SelectItem value="com">Com família</SelectItem>
                <SelectItem value="sem">Sem família</SelectItem>
                {families.map((f) => <SelectItem key={f.id} value={f.id}>{f.nome}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        </div>

        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-4">Nome</TableHead>
              <TableHead className="hidden md:table-cell">Congregação</TableHead>
              <TableHead className="hidden lg:table-cell">Cargo</TableHead>
              <TableHead className="hidden sm:table-cell">Idade</TableHead>
              <TableHead>Situação</TableHead>
              <TableHead className="w-10" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {visible.map((m) => (
              <TableRow key={m.id} className="cursor-pointer" onClick={() => router.push(`/app/membros/${m.id}`)}>
                <TableCell className="pl-4">
                  <div className="flex items-center gap-3">
                    <MemberAvatar nome={m.nome} className="size-8" />
                    <div className="min-w-0">
                      <p className="truncate font-medium">{m.nome}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {[m.telefone, m.familiaId && `${nomeFamilia(m)} (${PARENTESCO_LABEL[m.parentesco ?? "outro"].toLowerCase()})`].filter(Boolean).join(" · ")}
                      </p>
                    </div>
                  </div>
                </TableCell>
                <TableCell className="hidden md:table-cell">{m.congregacao}</TableCell>
                <TableCell className="hidden lg:table-cell">{m.cargo}</TableCell>
                <TableCell className="hidden sm:table-cell">{m.nascimento ? age(m.nascimento) : "—"}</TableCell>
                <TableCell><StatusBadge status={m.status} /></TableCell>
                <TableCell onClick={(e) => e.stopPropagation()}>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="icon-sm" aria-label="Ações"><MoreHorizontal /></Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem asChild><Link href={`/app/membros/${m.id}`}>Abrir ficha</Link></DropdownMenuItem>
                      {pode && <DropdownMenuItem asChild><Link href={`/app/membros/${m.id}/editar`}>Editar</Link></DropdownMenuItem>}
                      {m.telefone && (
                        <DropdownMenuItem asChild>
                          <a href={whatsappLink(m.telefone)} target="_blank" rel="noreferrer">WhatsApp</a>
                        </DropdownMenuItem>
                      )}
                      {pode && <DropdownMenuItem asChild><Link href={`/app/carteirinhas?membro=${m.id}`}>Carteirinha</Link></DropdownMenuItem>}
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        hidden={!pode}
                        variant="destructive"
                        onSelect={() => {
                          if (confirm(`Excluir ${m.nome}? Esta ação não pode ser desfeita.`)) notify(removeMember(m.id), `${m.nome} excluído(a)`)
                        }}
                      >
                        Excluir
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </TableCell>
              </TableRow>
            ))}
            {visible.length === 0 && (
              <TableRow>
                <TableCell colSpan={6} className="py-12 text-center text-muted-foreground">Nenhuma pessoa encontrada com esses filtros.</TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>

        <div className="flex items-center justify-between border-t p-4 text-sm text-muted-foreground">
          <span>{filtered.length} resultado(s)</span>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" disabled={page === 0} onClick={() => setPage(page - 1)}>Anterior</Button>
            <span>{page + 1} / {pages}</span>
            <Button variant="outline" size="sm" disabled={page >= pages - 1} onClick={() => setPage(page + 1)}>Próxima</Button>
          </div>
        </div>
      </Card>
    </>
  )
}
