import type { Church } from "./types"

/**
 * Link de entrada da igreja para mandar às pessoas. O `v` acompanha a logo: o WhatsApp guarda a miniatura de cada
 * endereço, e com outro endereço ele busca a logo nova.
 */
export function linkDaIgreja(igreja: Pick<Church, "id" | "logoUrl">, para: "equipe" | "membro" | "convite") {
  const origin = typeof window === "undefined" ? "" : window.location.origin
  const v = igreja.logoUrl?.split("v=")[1]
  return `${origin}/i/${igreja.id}?para=${para}${v ? `&v=${v}` : ""}`
}
