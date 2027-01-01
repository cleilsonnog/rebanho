"use client"

import * as React from "react"
import { createPortal } from "react-dom"

const nada = () => () => {}

/**
 * O que sai no papel (ou no PDF); na tela fica escondido. Vai direto para o `<body>`, fora do painel: assim a
 * impressão (app/globals.css) esconde todo o resto e não sobram folhas em branco nem o espaço do menu lateral.
 */
export function PrintArea({ children }: { children: React.ReactNode }) {
  const noNavegador = React.useSyncExternalStore(nada, () => true, () => false)
  return noNavegador && createPortal(<div className="print-area hidden print:block">{children}</div>, document.body)
}
