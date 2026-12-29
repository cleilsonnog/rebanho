/** Reduz a imagem para no máximo 512 px antes de enviar: fica leve e cabe no limite das Server Actions. */
export async function reduzirLogo(file: File): Promise<File> {
  const img = await createImageBitmap(file)
  const escala = Math.min(1, 512 / Math.max(img.width, img.height))
  const canvas = document.createElement("canvas")
  canvas.width = Math.round(img.width * escala)
  canvas.height = Math.round(img.height * escala)
  canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height)
  const blob = await new Promise<Blob>((ok, erro) => canvas.toBlob((b) => (b ? ok(b) : erro(new Error("imagem"))), "image/png"))
  return new File([blob], "logo.png", { type: "image/png" })
}
