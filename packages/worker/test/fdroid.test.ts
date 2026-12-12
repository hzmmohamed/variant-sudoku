import { assert, describe, it } from "@effect/vitest"
import { serveFdroid } from "../src/fdroid"

const bucket = (files: Record<string, string>) => ({
  get: async (key: string) =>
    key in files ? ({ body: new Blob([files[key]!]).stream(), size: files[key]!.length, httpEtag: `"${key}"` } as unknown as R2ObjectBody) : null,
})
const get = (path: string, files: Record<string, string>, method = "GET") =>
  serveFdroid(new Request(`https://rooms.example${path}`, { method }), new URL(`https://rooms.example${path}`), bucket(files) as never)

describe("F-Droid repo route", () => {
  it("serves the landing page, the index and APKs with the right types", async () => {
    const files = { "fdroid/index.html": "<h1>", "fdroid/repo/index-v2.json": "{}", "fdroid/repo/cellmates-0.1.16.apk": "PK" }
    const landing = await get("/fdroid/", files)
    assert.strictEqual(landing.status, 200)
    assert.include(landing.headers.get("content-type")!, "text/html")
    const index = await get("/fdroid/repo/index-v2.json", files)
    assert.strictEqual(index.headers.get("content-type"), "application/json")
    assert.include(index.headers.get("cache-control")!, "must-revalidate")
    const apk = await get("/fdroid/repo/cellmates-0.1.16.apk", files)
    assert.strictEqual(apk.headers.get("content-type"), "application/vnd.android.package-archive")
    assert.strictEqual(await apk.text(), "PK")
    assert.strictEqual((await get("/fdroid/repo/cellmates-0.1.16.apk", files, "HEAD")).headers.get("content-length"), "2")
  })
  it("redirects /fdroid, refuses traversal, 404s the rest", async () => {
    assert.strictEqual((await get("/fdroid", {})).status, 301)
    assert.strictEqual((await get("/fdroid/../feedback/x.json", { "feedback/x.json": "{}" })).status, 404)
    assert.strictEqual((await get("/fdroid/%2e%2e/feedback/x.json", { "feedback/x.json": "{}" })).status, 404)
    assert.strictEqual((await get("/fdroid/nope.json", {})).status, 404)
    assert.strictEqual((await get("/fdroid/repo/x", {}, "POST")).status, 405)
  })
})
