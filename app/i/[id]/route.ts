import { cookies } from "next/headers"
import { redirect } from "next/navigation"

import { COOKIE_MARCA, buscarMarca, lembrarMarca } from "@/lib/marca"

// Link de entrada da igreja (/i/[id]): lembra a igreja neste aparelho e abre a tela de login com a logo dela.
// Destinos fixos, nunca um endereço vindo do link. Código que não existe (ex.: /i/nenhuma) esquece a igreja.
const DESTINOS: Record<string, string> = {
  equipe: "/entrar",
  membro: "/membro",
  convite: `/entrar?redirect_url=${encodeURIComponent("/igreja")}`,
}

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (await buscarMarca(id)) await lembrarMarca(id)
  else (await cookies()).delete(COOKIE_MARCA)
  const para = new URL(req.url).searchParams.get("para") ?? "equipe"
  redirect(Object.hasOwn(DESTINOS, para) ? DESTINOS[para] : DESTINOS.equipe)
}
