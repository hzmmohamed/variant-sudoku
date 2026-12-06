/**
 * Entry point. Environment:
 *   PORT      (default 8787)
 *   HOST      (default 0.0.0.0)
 *   DATA_DIR  where rooms are kept as JSON (default ./rooms; "" for memory only)
 */
import { startServer } from "./server"

const port = Number(process.env.PORT ?? 8787)
const host = process.env.HOST ?? "0.0.0.0"
const dataDir = process.env.DATA_DIR ?? "./rooms"

const { close } = await startServer({ port, host, ...(dataDir ? { dataDir } : {}) })
console.log(`variant-sudoku room server on ${host}:${port}${dataDir ? `, rooms in ${dataDir}` : ""}`)

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    void close().then(() => process.exit(0))
  })
}
