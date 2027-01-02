import type { Metadata } from "next"
import { redirect } from "next/navigation"
import { auth } from "@clerk/nextjs/server"

import { AceiteForm } from "@/components/app/aceite-form"
import { SairButton } from "@/components/portal/portal-client"
import { aceitouTermos } from "@/lib/termos"

export const metadata: Metadata = { title: "Termos e privacidade", robots: { index: false } }

// Primeiro acesso (ou texto novo): sem o aceite, nem o painel nem o portal abrem (lib/termos.ts).
export default async function AceitePage({ searchParams }: { searchParams: Promise<{ para?: string }> }) {
  const para = (await searchParams).para === "membro" ? "membro" : "app"
  const entrar = para === "membro" ? "/membro/entrar" : "/entrar"
  const { userId } = await auth({ treatPendingAsSignedOut: false })
  if (!userId) redirect(entrar)
  if (await aceitouTermos(userId)) redirect(`/${para}`)
  return (
    <>
      <h1 className="text-3xl font-semibold">Antes de continuar</h1>
      <p className="mt-2 mb-6 text-sm text-muted-foreground">
        O sistema guarda dados de pessoas da igreja. Veja como eles são usados e protegidos e quais são as regras de uso. Você só
        precisa fazer isto de novo se os textos mudarem.
      </p>
      <AceiteForm para={para} />
      <div className="mt-6 flex justify-center"><SairButton para={entrar} /></div>
    </>
  )
}
