"use client"

import Link from "next/link"
import { Check, Copy, HeartHandshake, MessageCircle, TriangleAlert } from "lucide-react"
import { toast } from "sonner"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Progress } from "@/components/ui/progress"
import { whatsappLink } from "@/lib/format"
import { DIAS_TOLERANCIA, PLANOS, preco, tamanho } from "@/lib/planos"
import { useApp, usePlano } from "@/lib/store"

const data = (d: Date | string) => new Date(d).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })

/** Aviso no alto do painel para quem cadastra membros, só quando a igreja passou do limite do plano. */
export function AvisoLimite() {
  const s = usePlano()
  const admin = useApp((st) => st.me.papel === "admin")
  if (!s?.excedeu) return null
  return (
    <div role="status" className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-highlight/40 bg-highlight/10 p-4 text-sm">
      <div className="flex gap-3">
        <TriangleAlert className="mt-0.5 size-4 shrink-0" />
        <p>
          <span className="font-medium">
            A igreja cresceu: são {s.ativos.toLocaleString("pt-BR")} membros ativos, e o plano {s.plano.nome} vai até {s.plano.limite?.toLocaleString("pt-BR")}.
          </span>{" "}
          Nada foi perdido nem bloqueado.{" "}
          {s.prazoVencido
            ? "Para cadastrar novos membros ativos, é preciso escolher um plano maior."
            : `Dá para continuar cadastrando ${s.prazo ? `até ${data(s.prazo)}` : `por ${DIAS_TOLERANCIA} dias`}; depois, só com um plano maior.`}
          {!admin && " Fale com o administrador da igreja."}
        </p>
      </div>
      {admin && <Button size="sm" variant="outline" asChild><Link href="/app/configuracoes?aba=plano">Ver planos</Link></Button>}
    </div>
  )
}

export function PlanoTab() {
  const s = usePlano()
  const ate = useApp((st) => st.plano?.ate)
  const contratado = useApp((st) => st.plano?.plano)
  const igreja = useApp((st) => st.church.nome)
  const contato = useApp((st) => st.contato)
  if (!s) return null
  const { plano, ativos } = s

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>Plano {plano.nome}</CardTitle>
          <CardDescription>
            {plano.mes === 0 ? "Grátis, sem prazo para acabar." : ate ? `Válido até ${data(ate)}.` : "Sem prazo para acabar."}
            {contratado !== plano.id && ate && ` O plano pago venceu em ${data(ate)}.`}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          {plano.limite !== null && <Progress value={Math.min(100, (ativos / plano.limite) * 100)} aria-label="Membros ativos em relação ao limite" />}
          <p>
            <span className="font-medium">{ativos.toLocaleString("pt-BR")}</span>
            {plano.limite !== null && ` de ${plano.limite.toLocaleString("pt-BR")}`} membros ativos
          </p>
          <p className="text-muted-foreground">
            Visitantes, afastados e transferidos não contam. Se a igreja passar do limite, nada é perdido nem bloqueado: são{" "}
            {DIAS_TOLERANCIA} dias para escolher um plano e, depois, só não dá para cadastrar novos membros ativos.
          </p>
        </CardContent>
      </Card>

      <div className="grid gap-4 md:grid-cols-3">
        {PLANOS.filter((p) => p.mes > 0).map((p) => (
          <Card key={p.id} className={p.id === plano.id ? "border-primary ring-1 ring-primary" : ""}>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">{p.nome} {p.id === plano.id && <Badge>Plano atual</Badge>}</CardTitle>
              <p className="font-heading text-3xl font-semibold">{preco(p.mes)}<span className="text-base font-normal text-muted-foreground">/mês</span></p>
              <CardDescription>ou {preco(p.ano)} por ano</CardDescription>
            </CardHeader>
            <CardContent className="space-y-1 text-sm">
              {[tamanho(p), "Todas as funções", "Sem fidelidade"].map((i) => (
                <p key={i} className="flex gap-2"><Check className="size-4 shrink-0 text-success" />{i}</p>
              ))}
            </CardContent>
            {contato && (
              <CardFooter>
                <Button className="w-full" variant="outline" asChild>
                  <a
                    href={whatsappLink(contato, `Olá! Sou da ${igreja} e quero ${p.id === plano.id ? "renovar" : "contratar"} o plano ${p.nome} do Cada Ovelha.`)}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <MessageCircle /> {p.id === plano.id ? "Renovar" : "Quero este plano"}
                  </a>
                </Button>
              </CardFooter>
            )}
          </Card>
        ))}
      </div>
      {!contato && <p className="text-sm text-muted-foreground">A contratação pelo painel chega em breve.</p>}

      <ApoioCard />
    </div>
  )
}

/** Apoio livre por Pix. Só aparece com a chave configurada, para admin, pastor e tesouraria; nunca no portal do membro. */
export function ApoioCard({ className }: { className?: string }) {
  const chave = useApp((s) => s.pixApoio)
  if (!chave) return null

  async function copiar() {
    try {
      await navigator.clipboard.writeText(chave!)
      toast.success("Chave Pix copiada")
    } catch {
      toast.error("Não foi possível copiar. Selecione a chave e copie.")
    }
  }

  return (
    <Card className={className}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><HeartHandshake className="size-4 text-primary" /> Apoie o Cada Ovelha</CardTitle>
        <CardDescription>
          O sistema é grátis para igrejas pequenas. Se ele tem ajudado vocês e Deus tocar no seu coração, contribua com qualquer valor
          para ele continuar no ar.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-2 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          <code className="rounded-lg bg-muted px-3 py-2 text-xs break-all select-all">{chave}</code>
          <Button size="sm" variant="outline" onClick={copiar}><Copy /> Copiar chave Pix</Button>
        </div>
        <p className="text-xs text-muted-foreground">
          O valor vai para quem desenvolve o Cada Ovelha, não para a igreja, e não muda o plano nem libera funções.
        </p>
      </CardContent>
    </Card>
  )
}
