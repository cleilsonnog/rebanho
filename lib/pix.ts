/** Campo do padrão EMV: código, tamanho com 2 dígitos e valor. */
const campo = (id: string, valor: string) => id + String(valor.length).padStart(2, "0") + valor

/** CRC16-CCITT (0x1021, começando em 0xFFFF), exigido no fim do código. */
function crc16(s: string) {
  let crc = 0xffff
  for (const c of s) {
    crc ^= c.charCodeAt(0) << 8
    for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff
  }
  return crc.toString(16).toUpperCase().padStart(4, "0")
}

/**
 * Pix estático sem valor (quem paga escolhe), no padrão BR Code do Banco Central. O nome (até 25 letras) e a cidade
 * (até 15), sem acento, são obrigatórios no código; o banco de quem paga mostra o titular verdadeiro da chave.
 */
export function codigoPix(chave: string, nome = "Cada Ovelha", cidade = "BRASIL") {
  const semCrc =
    campo("00", "01") +
    campo("26", campo("00", "br.gov.bcb.pix") + campo("01", chave)) +
    campo("52", "0000") +
    campo("53", "986") +
    campo("58", "BR") +
    campo("59", nome) +
    campo("60", cidade) +
    campo("62", campo("05", "***")) +
    "6304"
  return semCrc + crc16(semCrc)
}
