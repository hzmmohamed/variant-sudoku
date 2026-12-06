/**
 * Native-only polyfills, imported before anything else (src/boot.ts).
 *
 * Hermes has no Web Crypto: give it crypto.getRandomValues from expo-crypto
 * (the OS's secure random source). Room ids, invite secrets and actor ids
 * come from it (core randomId).
 */
import { getRandomValues } from "expo-crypto"

const g = globalThis as { crypto?: Partial<Crypto> }
if (typeof g.crypto?.getRandomValues !== "function") {
  g.crypto = { ...(g.crypto ?? {}), getRandomValues: getRandomValues as Crypto["getRandomValues"] }
}
