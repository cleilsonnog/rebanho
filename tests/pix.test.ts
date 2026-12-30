import { expect, it } from "vitest"

import { codigoPix } from "@/lib/pix"

it("gera o mesmo código do exemplo do manual do Banco Central", () => {
  expect(codigoPix("123e4567-e12b-12d1-a456-426655440000", "Fulano de Tal", "BRASILIA")).toBe(
    "00020126580014br.gov.bcb.pix0136123e4567-e12b-12d1-a456-4266554400005204000053039865802BR5913Fulano de Tal6008BRASILIA62070503***63041D3D"
  )
})
