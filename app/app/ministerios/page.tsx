"use client"

import * as React from "react"
import Link from "next/link"
import { ChevronDown, HandHeart, MessageCircle, MoreHorizontal, Pencil, Plus, Trash2 } from "lucide-react"

import { MemberAvatar } from "@/components/app/member-avatar"
import { MinistryFormDialog } from "@/components/app/ministry-form"
import { PageHeader } from "@/components/app/page-header"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { notify } from "@/hooks/use-form-action"
import { semAcento, whatsappLink } from "@/lib/format"
import { MINISTERIOS } from "@/lib/listas"
import { canWrite } from "@/lib/permissions"
import { useApp } from "@/lib/store"
import type { Ministry } from "@/lib/types"

const VISIVEIS = 6

function MinistryCard({ m, pode, onEdit, onRemove }: { m: Ministry; pode: boolean; onEdit: () => void; onRemove: () => void }) {
  const members = useApp((s) => s.members)
  const comFicha = React.useMemo(() => new Set(members.map((x) => x.id)), [members])
  const [tudo, setTudo] = React.useState(false)
  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-3">
        <div className="min-w-0">
          <CardTitle className="flex items-center gap-2"><HandHeart className="size-5 shrink-0 text-primary" /> {m.nome}</CardTitle>
          <CardDescription className="mt-1">
            {[m.pessoas.length === 1 ? "1 pessoa" : `${m.pessoas.length} pessoas`, m.congregacao && `Só ${m.congregacao}`].filter(Boolean).join(" · ")}
          </CardDescription>
          {m.descricao && <p className="mt-2 text-sm">{m.descricao}</p>}
        </div>
        {pode && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon-sm" aria-label={`Opções de ${m.nome}`}><MoreHorizontal /></Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={onEdit}><Pencil /> Editar</DropdownMenuItem>
              <DropdownMenuItem variant="destructive" onSelect={onRemove}><Trash2 /> Excluir</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </CardHeader>
      <CardContent className="space-y-3">
        {m.funcoes.length > 0 && (
          <div className="flex flex-wrap gap-1.5">{m.funcoes.map((f) => <Badge key={f} variant="secondary">{f}</Badge>)}</div>
        )}
        {m.pessoas.length === 0 && <p className="text-sm text-muted-foreground">Ninguém serve aqui ainda.</p>}
        <ul className="space-y-2">
          {(tudo ? m.pessoas : m.pessoas.slice(0, VISIVEIS)).map((p) => (
            <li key={p.id} className="flex items-center gap-2 text-sm">
              <MemberAvatar nome={p.nome} className="size-7 text-[10px]" />
              {comFicha.has(p.id) ? (
                <Link href={`/app/membros/${p.id}`} className="min-w-0 truncate hover:underline">{p.nome}</Link>
              ) : (
                <span className="min-w-0 truncate">{p.nome}</span>
              )}
              {p.lider && <Badge>Líder</Badge>}
              {p.telefone && (
                <Button variant="ghost" size="icon-sm" className="ml-auto" asChild>
                  <a href={whatsappLink(p.telefone)} target="_blank" rel="noreferrer" title={p.telefone} aria-label={`WhatsApp de ${p.nome}: ${p.telefone}`}><MessageCircle /></a>
                </Button>
              )}
            </li>
          ))}
        </ul>
        {m.pessoas.length > VISIVEIS && (
          <Button variant="ghost" size="sm" onClick={() => setTudo((t) => !t)}>
            <ChevronDown className={tudo ? "rotate-180" : ""} /> {tudo ? "Mostrar menos" : `Ver todas as ${m.pessoas.length}`}
          </Button>
        )}
      </CardContent>
    </Card>
  )
}

export default function MinisteriosPage() {
  const ministries = useApp((s) => s.ministries)
  const me = useApp((s) => s.me)
  const removeMinistry = useApp((s) => s.removeMinistry)
  const pode = canWrite(me.papel, "ministerios")
  const [form, setForm] = React.useState<{ open: boolean; ministry?: Ministry; nome?: string }>({ open: false })
  const existentes = new Set(ministries.map((m) => semAcento(m.nome)))
  const sugestoes = MINISTERIOS.filter((n) => !existentes.has(semAcento(n)))

  return (
    <>
      <PageHeader title="Ministérios" description="Quem serve em cada ministério, quem lidera e as funções.">
        {pode && <Button onClick={() => setForm({ open: true })}><Plus /> Novo ministério</Button>}
      </PageHeader>

      {ministries.length === 0 && (
        <Card>
          <CardContent className="py-12 text-center text-muted-foreground">
            {pode
              ? "Nenhum ministério cadastrado. Crie o primeiro ou use uma das sugestões abaixo."
              : me.memberId
                ? "Você ainda não é líder de nenhum ministério. Peça à secretaria para colocar você como líder."
                : "Seu acesso ainda não está ligado ao seu cadastro de membro. Peça ao administrador para fazer isso em Configurações › Usuários."}
          </CardContent>
        </Card>
      )}

      <div className="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
        {ministries.map((m) => (
          <MinistryCard
            key={m.id}
            m={m}
            // Quem é de uma filial só altera os ministérios dela; os da igreja toda são da sede.
            pode={pode && (!me.congregacao || m.congregacao === me.congregacao)}
            onEdit={() => setForm({ open: true, ministry: m })}
            onRemove={() => confirm(`Excluir o ministério ${m.nome}? As escalas dele também são apagadas. As pessoas continuam cadastradas.`) && notify(removeMinistry(m.id), "Ministério excluído")}
          />
        ))}
      </div>

      {pode && sugestoes.length > 0 && (
        <div className="mt-6">
          <p className="text-sm text-muted-foreground">Sugestões para criar:</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {sugestoes.map((nome) => (
              <Button key={nome} variant="outline" size="sm" className="rounded-full" onClick={() => setForm({ open: true, nome })}><Plus /> {nome}</Button>
            ))}
          </div>
        </div>
      )}

      <MinistryFormDialog
        key={`${form.ministry?.id}${form.nome}${form.open}`}
        open={form.open && pode}
        onOpenChange={(open) => setForm({ open })}
        ministry={form.ministry}
        nome={form.nome}
      />
    </>
  )
}
