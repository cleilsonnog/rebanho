/** Um dado da ficha: o nome do campo e o valor, ou "—" quando não foi informado. */
export function Info({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-sm font-medium">{children || "—"}</p>
    </div>
  )
}
