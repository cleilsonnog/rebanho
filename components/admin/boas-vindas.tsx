"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import { Check, Copy, Hand, Mail, MessageCircle } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Textarea } from "@/components/ui/textarea"
import { registrarBoasVindas } from "@/lib/actions/plataforma"
import { whatsappLink } from "@/lib/format"

// Conta criada sem nome guarda o e-mail no lugar dele: aí a saudação fica sem nome.
const mensagem = (admin: string, igreja: string) => `Olá${admin.includes("@") ? "" : `, ${admin.split(" ")[0]}`}! Paz!

Seja bem-vindo(a) ao Cada Ovelha. Vi que a ${igreja} acabou de se cadastrar e quero ajudar vocês a começar.

Três passos para o primeiro dia:
1. Em Configurações, complete o endereço e a logo da igreja.
2. Em Importar, traga a lista de membros que vocês já têm em planilha (Excel ou CSV), ou cadastre os primeiros à mão.
3. Em Configurações > Usuários e acesso, convide a secretaria e o pastor.

O sistema é grátis até 100 membros ativos, com todas as funções.

Ficou com alguma dúvida? É só responder esta mensagem.
https://cadaovelha.com.br/app`

/** Mensagem de boas-vindas ao administrador da igreja, enviada pelo e-mail ou WhatsApp do próprio dono da plataforma. */
export function BoasVindas({ id, nome, admin, telefone, enviada }: {
  id: string
  nome: string
  admin: { nome: string; email: string }
  telefone: string
  enviada: boolean
}) {
  const router = useRouter()
  const [aberto, setAberto] = React.useState(false)
  const [texto, setTexto] = React.useState(() => mensagem(admin.nome, nome))
  const zap = telefone.replace(/\D/g, "").replace(/^55(?=\d{10,11}$)/, "")

  // Abre a mensagem antes de registrar: o navegador bloqueia janela aberta depois de uma espera.
  async function enviar(canal: "email" | "whatsapp" | "copia") {
    if (canal === "copia") {
      try {
        await navigator.clipboard.writeText(texto)
        toast.success("Mensagem copiada")
      } catch {
        return void toast.error("Não foi possível copiar. Selecione o texto e copie.")
      }
    } else if (canal === "whatsapp") window.open(whatsappLink(zap, texto), "_blank", "noopener")
    else {
      const assunto = encodeURIComponent("Boas-vindas ao Cada Ovelha")
      const corpo = encodeURIComponent(texto)
      const para = encodeURIComponent(admin.email)
      // No celular, o aplicativo de e-mail; no computador, o Gmail, que não depende de programa configurado.
      if (/Android|iPhone|iPad/i.test(navigator.userAgent)) window.location.href = `mailto:${para}?subject=${assunto}&body=${corpo}`
      else window.open(`https://mail.google.com/mail/?view=cm&fs=1&to=${para}&su=${assunto}&body=${corpo}`, "_blank", "noopener")
    }
    const r = await registrarBoasVindas({ churchId: id, canal })
    if (!r.ok) return void toast.error(r.error)
    router.refresh()
  }

  return (
    <>
      <Button size="sm" variant="outline" onClick={() => setAberto(true)}>{enviada ? <Check className="text-success" /> : <Hand />} Boas-vindas</Button>
      <Dialog open={aberto} onOpenChange={setAberto}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Boas-vindas para {nome}</DialogTitle>
            <DialogDescription>
              Para {admin.nome} ({admin.email}). Ajuste o texto se quiser; ele abre no seu e-mail ou WhatsApp, e você confirma o envio lá.
              {!zap && " Esta igreja ainda não informou o telefone, então o WhatsApp não aparece."}
            </DialogDescription>
          </DialogHeader>
          <Textarea value={texto} onChange={(e) => setTexto(e.target.value)} className="max-h-80 min-h-60" aria-label="Mensagem" />
          <DialogFooter>
            <Button variant="outline" onClick={() => enviar("copia")}><Copy /> Copiar</Button>
            <Button variant={zap ? "outline" : "default"} onClick={() => enviar("email")}><Mail /> E-mail</Button>
            {zap && <Button onClick={() => enviar("whatsapp")}><MessageCircle /> WhatsApp</Button>}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
