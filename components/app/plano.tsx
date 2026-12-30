"use client"

import Link from "next/link"
import { Check, Copy, HeartHandshake, MessageCircle, TriangleAlert } from "lucide-react"
import { QRCodeSVG } from "qrcode.react"
import { toast } from "sonner"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Progress } from "@/components/ui/progress"
import { whatsappLink } from "@/lib/format"
import { codigoPix } from "@/lib/pix"
import { DIAS_TOLERANCIA, PLANOS, preco, tamanho } from "@/lib/planos"
import { useApp, usePlano } from "@/lib/store"

const data = (d: Date | string) => new Date(d).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })

/** Por quanto tempo a igreja ainda vê que o plano venceu (depois, só se passar do limite). */
const DIAS_AVISO_VENCIDO = 30

/**
 * Aviso no alto do painel: plano pago vencendo ou vencido (só para o admin) e igreja acima do limite
 * (para quem cadastra membros).
 */
export function AvisoPlano() {
  const s = usePlano()
  const admin = useApp((st) => st.me.papel === "admin")
  const ate = useApp((st) => st.plano?.ate)
  if (!s) return null
  const { renovar } = s
  const avisarPrazo = admin && renovar && ate && renovar.dias > -DIAS_AVISO_VENCIDO
  if (!s.excedeu && !avisarPrazo) return null

  const limite = s.plano.limite?.toLocaleString("pt-BR")
  const ativos = s.ativos.toLocaleString("pt-BR")
  let titulo: string
  if (renovar?.vencido && ate) titulo = `O plano ${renovar.plano.nome} venceu em ${data(ate)} e a igreja voltou para o ${s.plano.nome}.`
  else if (s.excedeu) titulo = `A igreja cresceu: são ${ativos} membros ativos, e o plano ${s.plano.nome} vai até ${limite}.`
  else titulo = `O plano ${renovar!.plano.nome} vence ${renovar!.dias === 1 ? "em 1 dia" : `em ${renovar!.dias} dias`} (${data(ate!)}).`

  let texto: string
  if (s.excedeu)
    texto =
      (renovar?.vencido ? `São ${ativos} membros ativos, e o ${s.plano.nome} vai até ${limite}. ` : "") +
      "Nada foi perdido nem bloqueado. " +
      (s.prazoVencido
        ? "Para cadastrar novos membros ativos, é preciso escolher um plano maior."
        : `Dá para continuar cadastrando ${s.prazo ? `até ${data(s.prazo)}` : `por ${DIAS_TOLERANCIA} dias`}; depois, só com um plano maior.`)
  else if (renovar?.vencido) texto = "Nenhum dado foi perdido. Renove quando quiser."
  else texto = "Renove antes para continuar com o mesmo limite de membros. O tempo que falta não se perde."

  return (
    <div role="status" className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-highlight/40 bg-highlight/10 p-4 text-sm">
      <div className="flex gap-3">
        <TriangleAlert className="mt-0.5 size-4 shrink-0" />
        <p>
          <span className="font-medium">{titulo}</span> {texto}
          {!admin && " Fale com o administrador da igreja."}
        </p>
      </div>
      {admin && <Button size="sm" variant="outline" asChild><Link href="/app/configuracoes?aba=plano">{avisarPrazo ? "Renovar" : "Ver planos"}</Link></Button>}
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
                    href={whatsappLink(contato, `Olá! Sou da ${igreja} e quero ${p.id === contratado ? "renovar" : "contratar"} o plano ${p.nome} do Cada Ovelha.`)}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <MessageCircle /> {p.id === contratado ? "Renovar" : "Quero este plano"}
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
      <CardContent className="flex flex-col items-center gap-4 text-sm sm:flex-row">
        {/* Fundo branco também no tema escuro: a câmera precisa do contraste. */}
        <div className="shrink-0 rounded-xl border bg-white p-3">
          <QRCodeSVG value={codigoPix(chave)} size={160} level="M" title="QR Code do Pix de apoio" />
        </div>
        <div className="min-w-0 space-y-3">
          <p>Abra o aplicativo do seu banco, escolha pagar com Pix e aponte a câmera para o código. O valor é você quem escolhe.</p>
          <p className="text-muted-foreground">Está no celular? Copie a chave e cole no aplicativo do banco:</p>
          <div className="flex flex-wrap items-center gap-2">
            <code className="rounded-lg bg-muted px-3 py-2 text-xs break-all select-all">{chave}</code>
            <Button size="sm" variant="outline" onClick={copiar}><Copy /> Copiar chave Pix</Button>
          </div>
          <p className="text-xs text-muted-foreground">
            O valor vai para quem desenvolve o Cada Ovelha, não para a igreja, e não muda o plano nem libera funções.
          </p>
        </div>
      </CardContent>
    </Card>
  )
}
