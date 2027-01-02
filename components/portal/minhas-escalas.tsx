"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { responderEscala } from "@/lib/actions/portal-member"
import { DIAS_SEMANA, formatDate, parseISO } from "@/lib/format"
import type { EscalaDoMembro } from "@/lib/portal"

function Escala({ e, membroId, igrejaId }: { e: EscalaDoMembro; membroId: string; igrejaId?: string }) {
  const router = useRouter()
  const [pendente, iniciar] = React.useTransition()
  const [recusando, setRecusando] = React.useState(false)
  const [motivo, setMotivo] = React.useState("")

  const responder = (status: "confirmado" | "recusado") =>
    iniciar(async () => {
      const pedido = { membroId, igrejaId, escalaId: e.id, status, motivo }
      const r = await responderEscala(pedido).catch(() => ({ ok: false as const, error: "Sem conexão com o servidor. Tente de novo." }))
      if (!r.ok) return void toast.error(r.error)
      toast.success(status === "confirmado" ? "Presença confirmada. Obrigado por servir!" : "Resposta enviada à liderança.")
      setRecusando(false)
      router.refresh()
    })

  return (
    <div className="space-y-3 rounded-lg border p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-medium">{e.evento.titulo}</p>
          <p className="text-sm text-muted-foreground">{DIAS_SEMANA[parseISO(e.evento.data).getDay()]}, {formatDate(e.evento.data)} às {e.evento.hora} · {e.evento.local}</p>
          <p className="mt-1 text-sm">{e.ministerio}{e.funcao && ` · ${e.funcao}`}</p>
          {e.observacao && <p className="text-sm text-muted-foreground">{e.observacao}</p>}
        </div>
        {e.status === "confirmado" && <Badge>Confirmado</Badge>}
        {e.status === "recusado" && <Badge variant="destructive">Não posso</Badge>}
      </div>
      {e.equipe.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer text-muted-foreground">Quem serve neste dia ({e.equipe.length})</summary>
          <ul className="mt-2 space-y-1">{e.equipe.map((p, i) => <li key={i}>{p.nome} <span className="text-muted-foreground">· {p.funcao}</span></li>)}</ul>
        </details>
      )}
      {recusando ? (
        <div className="space-y-2">
          <Input aria-label="Motivo" maxLength={200} placeholder="Motivo (opcional)" value={motivo} onChange={(x) => setMotivo(x.target.value)} />
          <div className="flex gap-2">
            <Button size="sm" variant="destructive" disabled={pendente} onClick={() => responder("recusado")}>Enviar: não posso</Button>
            <Button size="sm" variant="ghost" disabled={pendente} onClick={() => setRecusando(false)}>Voltar</Button>
          </div>
        </div>
      ) : (
        <div className="flex gap-2">
          {e.status !== "confirmado" && <Button size="sm" disabled={pendente} onClick={() => responder("confirmado")}>Confirmo</Button>}
          {e.status !== "recusado" && <Button size="sm" variant="outline" disabled={pendente} onClick={() => setRecusando(true)}>Não posso</Button>}
        </div>
      )}
    </div>
  )
}

/** Próximas escalas da pessoa, com Confirmo e Não posso. Dá para mudar a resposta até o dia. */
export function MinhasEscalas({ escalas, membroId, igrejaId }: { escalas: EscalaDoMembro[]; membroId: string; igrejaId?: string }) {
  return <div className="space-y-3">{escalas.map((e) => <Escala key={e.id} e={e} membroId={membroId} igrejaId={igrejaId} />)}</div>
}
