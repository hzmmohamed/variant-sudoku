// The one Node API the tests use (core has no @types/node).
declare module "node:fs" {
  export function readFileSync(path: URL | string, encoding: "utf8"): string
}
interface ImportMeta {
  readonly url: string
}
