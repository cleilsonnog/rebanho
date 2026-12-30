import { afterEach, expect, it, vi } from "vitest"

import { avisarDono } from "@/lib/telegram"

// Aviso ao dono da plataforma: nunca derruba quem está usando o sistema, nem deixa a chave do bot no log.

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it("sem as variáveis, não chama o Telegram", async () => {
  const f = vi.fn()
  vi.stubGlobal("fetch", f)
  vi.stubEnv("TELEGRAM_BOT_TOKEN", "")
  vi.stubEnv("TELEGRAM_CHAT_ID", "")
  await avisarDono("oi")
  expect(f).not.toHaveBeenCalled()
})

it("manda o texto; se o Telegram falhar, segue sem erro e sem a chave no log", async () => {
  vi.stubEnv("TELEGRAM_BOT_TOKEN", "123:segredo")
  vi.stubEnv("TELEGRAM_CHAT_ID", "42")
  const log = vi.spyOn(console, "error").mockImplementation(() => {})
  const f = vi.fn().mockResolvedValueOnce(new Response("{}")).mockRejectedValueOnce(new Error("falha em bot123:segredo"))
  vi.stubGlobal("fetch", f)
  await avisarDono("Nova igreja")
  expect(JSON.parse(f.mock.calls[0][1].body)).toMatchObject({ chat_id: "42", text: "Nova igreja" })
  expect(log).not.toHaveBeenCalled()
  await avisarDono("Nova igreja")
  expect(JSON.stringify(log.mock.calls)).not.toContain("segredo")
})
