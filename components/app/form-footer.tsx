import { Button } from "@/components/ui/button"
import { DialogFooter } from "@/components/ui/dialog"

/** Rodapé dos formulários em janela: Cancelar e o botão que envia, travado enquanto salva. */
export function FormFooter({ pending, onCancel, label = "Salvar", salvando = "Salvando…" }: {
  pending: boolean
  onCancel: () => void
  label?: string
  salvando?: string
}) {
  return (
    <DialogFooter className="mt-6">
      <Button type="button" variant="outline" onClick={onCancel}>Cancelar</Button>
      <Button type="submit" disabled={pending}>{pending ? salvando : label}</Button>
    </DialogFooter>
  )
}
