"use client"

import * as React from "react"
import Link from "next/link"
import { Clock, MessageCircle } from "lucide-react"

import { PageHeader } from "@/components/app/page-header"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Textarea } from "@/components/ui/textarea"
import { notify } from "@/hooks/use-form-action"
import { useApp } from "@/lib/store"

// Hoje: a mensagem de aniversário, enviada uma a uma pelo botão de Aniversários (abre o WhatsApp de quem clica).
// Conectar o número da igreja, envio automático e em massa ainda não existem.
export default function WhatsAppPage() {
  const whatsapp = useApp((s) => s.whatsapp)
  const church = useApp((s) => s.church)
  const update = useApp((s) => s.updateWhatsApp)
  const papel = useApp((s) => s.me.papel)
  const [mensagem, setMensagem] = React.useState(whatsapp.mensagemAniversario)

  if (papel !== "admin")
    return (
      <>
        <PageHeader title="WhatsApp" />
        <Card><CardContent className="py-12 text-center text-muted-foreground">Só o administrador da igreja acessa esta página.</CardContent></Card>
      </>
    )

  return (
    <>
      <PageHeader title="WhatsApp" description="A mensagem de parabéns que a equipe envia aos aniversariantes." />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Mensagem de aniversário</CardTitle>
            <CardDescription>Use {"{nome}"} e {"{igreja}"} para personalizar.</CardDescription>
          </CardHeader>
          <CardContent>
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor="msg">Mensagem</FieldLabel>
                <Textarea id="msg" rows={4} value={mensagem} onChange={(e) => setMensagem(e.target.value)} />
              </Field>
              <div className="rounded-xl bg-[#e7f8e0] p-3 text-sm text-neutral-800 dark:bg-[#1f3a1a] dark:text-neutral-100">
                <p className="mb-1 flex items-center gap-1 text-xs font-medium text-[#1c7d32] dark:text-[#7fd68d]"><MessageCircle className="size-3.5" /> Pré-visualização</p>
                {mensagem.replace("{nome}", "Rebeca").replace("{igreja}", church.nome)}
              </div>
              <Button onClick={() => notify(update({ mensagemAniversario: mensagem }), "Mensagem salva")}>Salvar mensagem</Button>
            </FieldGroup>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Como enviar hoje</CardTitle>
            <CardDescription>Em Aniversários, o botão ao lado de cada pessoa abre o seu WhatsApp com a mensagem pronta. É só enviar.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-6 text-sm">
            <Button variant="outline" asChild><Link href="/app/aniversarios">Ver aniversariantes</Link></Button>
            <div className="space-y-2">
              <p className="flex items-center gap-2 font-medium"><Clock className="size-4 text-primary" /> A caminho <Badge variant="secondary">em breve</Badge></p>
              <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
                <li>Conectar o número da igreja</li>
                <li>Parabéns enviados sozinhos no dia</li>
                <li>Avisos para um grupo de membros</li>
              </ul>
            </div>
          </CardContent>
        </Card>
      </div>
    </>
  )
}
