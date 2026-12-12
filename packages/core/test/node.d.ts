// The few Node APIs the tests use (core has no @types/node).
declare module "node:fs" {
  export function readFileSync(path: URL | string, encoding: "utf8"): string
  export function readdirSync(path: string): Array<string>
  export function statSync(path: string): { isDirectory(): boolean }
}
declare module "node:path" {
  export function join(...parts: Array<string>): string
}
interface ImportMeta {
  readonly url: string
}
