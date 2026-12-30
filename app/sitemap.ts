import type { MetadataRoute } from "next"

import { FEATURES } from "@/lib/features"

/** Páginas públicas para os buscadores. As funcionalidades entram sozinhas quando mudam em lib/features.ts. */
export default function sitemap(): MetadataRoute.Sitemap {
  return ["/", ...FEATURES.map((f) => `/funcionalidades/${f.slug}`), "/criar-conta", "/privacidade", "/termos"].map((caminho) => ({
    url: `https://cadaovelha.com.br${caminho}`,
  }))
}
