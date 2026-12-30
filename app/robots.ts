import type { MetadataRoute } from "next"

// Só o painel e a API ficam de fora. As outras páginas que não devem aparecer na busca usam noindex, que o buscador só
// lê se puder abrir a página; e /membro/icone precisa ficar aberto para a miniatura do link da igreja no WhatsApp.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/app$", "/app/", "/api/"] },
    sitemap: "https://cadaovelha.com.br/sitemap.xml",
  }
}
