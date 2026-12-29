import type { MetadataRoute } from "next"

import { buscarMarca, iconeDaIgreja } from "@/lib/marca"

// Manifest só do portal do membro (o app/manifest.ts valeria para o site todo): é o portal que o membro instala
// no celular, e o app instalado abre direto nele. Ligado pelo `generateMetadata` de app/membro/page.tsx, com a
// igreja no endereço (?igreja=) porque o navegador busca o manifest sem cookies. Mostra só o nome e a logo.
export async function GET(req: Request) {
  const id = new URL(req.url).searchParams.get("igreja") ?? undefined
  const marca = await buscarMarca(id)
  const icone = (t: number) => iconeDaIgreja(t, marca && id ? { id, logoUrl: marca.logoUrl } : undefined)
  const manifest: MetadataRoute.Manifest = {
    id: "/membro",
    name: marca?.nome ?? "Portal do membro · Rebanho",
    short_name: marca?.sigla || "Minha igreja",
    description: "Carteirinha, célula, escolas e agenda da sua igreja.",
    start_url: "/membro",
    scope: "/membro",
    display: "standalone",
    background_color: "#f6f5fb",
    theme_color: "#5f3cc5",
    lang: "pt-BR",
    icons: [
      { src: icone(192), sizes: "192x192", type: "image/png", purpose: "any" },
      { src: icone(512), sizes: "512x512", type: "image/png", purpose: "any" },
      { src: icone(512), sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  }
  return Response.json(manifest, { headers: { "Content-Type": "application/manifest+json" } })
}
