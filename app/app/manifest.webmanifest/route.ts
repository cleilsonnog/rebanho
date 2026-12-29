import { manifestDoApp } from "@/lib/marca"

export const GET = (req: Request) => manifestDoApp("app", req)
