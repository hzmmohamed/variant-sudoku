/** /fdroid/…: our F-Droid repo, served from R2 (see release.yml). */
const TYPES: Record<string, string> = {
  apk: "application/vnd.android.package-archive",
  jar: "application/java-archive",
  json: "application/json",
  xml: "application/xml",
  html: "text/html; charset=utf-8",
  css: "text/css",
  png: "image/png",
}

/**
 * The F-Droid repo (fdroid/repo/…) and its landing page (fdroid/index.html),
 * as uploaded by release.yml. Indexes change every release, so they are
 * revalidated; APKs and icons are named per version and cached long.
 */
export const serveFdroid = async (request: Request, url: URL, bucket: Pick<R2Bucket, "get"> | undefined): Promise<Response> => {
  if (request.method !== "GET" && request.method !== "HEAD") return new Response("GET only\n", { status: 405 })
  if (url.pathname === "/fdroid") return Response.redirect(`${url.origin}/fdroid/`, 301)
  if (!bucket) return new Response("the F-Droid repo is not configured\n", { status: 503 })
  let key = decodeURIComponent(url.pathname.slice(1))
  if (key.endsWith("/")) key += "index.html"
  if (!key.startsWith("fdroid/") || key.includes("..")) return new Response("not found\n", { status: 404 })
  const object = await bucket.get(key)
  if (!object) return new Response("not found\n", { status: 404 })
  const ext = key.slice(key.lastIndexOf(".") + 1)
  const immutable = ext === "apk" || /\/icons(-\d+)?\//.test(key)
  const headers = new Headers({
    "content-type": TYPES[ext] ?? "application/octet-stream",
    "cache-control": immutable ? "public, max-age=86400" : "public, max-age=60, must-revalidate",
    etag: object.httpEtag,
    "content-length": String(object.size),
  })
  return new Response(request.method === "HEAD" ? null : object.body, { headers })
}
