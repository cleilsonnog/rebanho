"use client"

import { usePathname } from "next/navigation"

import { LogoImg } from "@/components/app/church-logo"
import { Logo } from "@/components/brand"
import { initials } from "@/lib/format"

type Marca = { nome: string; logoUrl?: string }

/** Logo e nome da igreja em destaque; sem logo, as iniciais. */
export function MarcaIgreja({ marca }: { marca: Marca }) {
  return (
    <div className="flex flex-col items-center gap-3 text-center">
      <LogoImg
        church={marca}
        className="h-24 max-w-48"
        fallback={
          <span aria-hidden className="flex size-20 items-center justify-center rounded-2xl bg-primary font-heading text-3xl font-semibold text-primary-foreground">
            {initials(marca.nome)}
          </span>
        }
      />
      <p className="font-heading text-2xl font-semibold text-balance">{marca.nome}</p>
    </div>
  )
}

/**
 * Topo das telas de login: a igreja que o aparelho lembra. No cadastro de conta e de igreja nova continua a marca
 * do Cada Ovelha, porque ali quem chega ainda não é de nenhuma igreja.
 */
export function MarcaEntrada({ marca }: { marca: Marca | null }) {
  const pathname = usePathname()
  const membro = pathname.startsWith("/membro/entrar")
  if (!marca || !(membro || pathname.startsWith("/entrar"))) return <Logo />
  return (
    <div className="pt-4">
      <MarcaIgreja marca={marca} />
      <p className="mt-2 text-center text-xs text-muted-foreground">
        {/* <a> de propósito: o <Link> buscaria o endereço antes do clique e apagaria a igreja lembrada. */}
        no Cada Ovelha · <a href={`/i/nenhuma?para=${membro ? "membro" : "equipe"}`} className="underline">Não é a sua igreja?</a>
      </p>
    </div>
  )
}
