/** Native store: one JSON file per puzzle under the app's documents folder. */
import { Directory, File, Paths } from "expo-file-system"
import type { SavedPuzzle, Settings, Store } from "./types"

const dir = () => {
  const d = new Directory(Paths.document, "puzzles")
  if (!d.exists) d.create({ idempotent: true, intermediates: true })
  return d
}

const read = (file: File): SavedPuzzle | undefined => {
  try {
    return JSON.parse(file.textSync()) as SavedPuzzle
  } catch {
    return undefined
  }
}

export const store: Store = {
  list: async () =>
    dir()
      .list()
      .flatMap((entry) => (entry instanceof File && entry.name.endsWith(".json") ? [read(entry)] : []))
      .filter((p): p is SavedPuzzle => p !== undefined)
      .sort((a, b) => b.updatedAt - a.updatedAt),
  get: async (id) => {
    const file = new File(dir(), `${id}.json`)
    return file.exists ? read(file) : undefined
  },
  put: async (saved) => {
    const file = new File(dir(), `${saved.id}.json`)
    if (!file.exists) file.create()
    file.write(JSON.stringify(saved))
  },
  remove: async (id) => {
    const file = new File(dir(), `${id}.json`)
    if (file.exists) file.delete()
  },
  getSettings: async () => {
    const file = new File(Paths.document, "settings.json")
    try {
      return file.exists ? (JSON.parse(file.textSync()) as Partial<Settings>) : {}
    } catch {
      return {}
    }
  },
  putSettings: async (settings) => {
    const file = new File(Paths.document, "settings.json")
    if (!file.exists) file.create()
    file.write(JSON.stringify(settings))
  },
}
