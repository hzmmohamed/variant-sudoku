/** Web store (for browser checks): localStorage, one key per puzzle. */
import type { SavedPuzzle, Settings, Store } from "./types"

const PREFIX = "vs.puzzle."

const read = (key: string): SavedPuzzle | undefined => {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as SavedPuzzle) : undefined
  } catch {
    return undefined
  }
}

export const store: Store = {
  list: async () => {
    const out: Array<SavedPuzzle> = []
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i)
        if (key?.startsWith(PREFIX)) {
          const p = read(key)
          if (p) out.push(p)
        }
      }
    } catch {
      // storage blocked: empty library
    }
    return out.sort((a, b) => b.updatedAt - a.updatedAt)
  },
  get: async (id) => read(PREFIX + id),
  put: async (saved) => {
    try {
      localStorage.setItem(PREFIX + saved.id, JSON.stringify(saved))
    } catch {
      // storage full or blocked: the solve still works, it just isn't kept
    }
  },
  remove: async (id) => {
    try {
      localStorage.removeItem(PREFIX + id)
    } catch {
      // blocked storage: nothing to remove
    }
  },
  getSettings: async () => {
    try {
      return JSON.parse(localStorage.getItem("vs.settings") ?? "{}") as Partial<Settings>
    } catch {
      return {}
    }
  },
  putSettings: async (settings) => {
    try {
      localStorage.setItem("vs.settings", JSON.stringify(settings))
    } catch {
      // blocked: settings last for this session only
    }
  },
}
