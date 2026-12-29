import { ImageResponse } from "next/og"

import { logoParaIcone } from "@/lib/marca"

// Ícone do portal instalado no celular: 192 e 512 para o Android, 180 para o iPhone. Com ?igreja=, leva a logo dela
// sobre fundo branco; sem igreja ou sem logo, a marca do Cada Ovelha. O desenho fica no centro, com folga nas bordas:
// o Android recorta o ícone em círculo ou outros formatos ("maskable") e o iPhone arredonda os cantos.
const TAMANHOS = [180, 192, 512]

function desenhar(t: number, logo: string | null) {
  const marca = Math.round(t * 0.62)
  return new ImageResponse(
    (
      <div style={{ display: "flex", width: "100%", height: "100%", alignItems: "center", justifyContent: "center", background: logo ? "#ffffff" : "#5f3cc5" }}>
        {logo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={logo} alt="" width={marca} height={marca} style={{ objectFit: "contain" }} />
        ) : (
          <svg viewBox="0 0 32 32" width={marca} height={marca}>
            <path d="M13 25V12.5a5 5 0 1 1 10 0c0 2.2-1.6 3.6-3.5 3.6" fill="none" stroke="#fcfbff" strokeWidth="2.6" strokeLinecap="round" />
            <circle cx="21.5" cy="23" r="2.4" fill="#f5ae39" />
          </svg>
        )}
      </div>
    ),
    { width: t, height: t }
  ).arrayBuffer()
}

export async function GET(req: Request, { params }: { params: Promise<{ tamanho: string }> }) {
  const t = Number((await params).tamanho)
  if (!TAMANHOS.includes(t)) return new Response("Tamanho inválido", { status: 404 })
  const logo = await logoParaIcone(new URL(req.url).searchParams.get("igreja") ?? undefined)
  // Imagem que o gerador não consegue ler: a marca do Cada Ovelha, para o portal continuar instalável.
  const png = await desenhar(t, logo).catch(() => desenhar(t, null))
  // O endereço muda quando a logo muda (&v=), mas o cache é curto: a logo pode ser removida ou falhar uma vez.
  return new Response(png, { headers: { "Content-Type": "image/png", "Cache-Control": "public, max-age=86400" } })
}
