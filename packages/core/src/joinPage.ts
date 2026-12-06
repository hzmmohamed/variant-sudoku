/**
 * The page an invite link opens in a browser. It hands the invite to the
 * app (`variantsudoku://join?…`) and, when the server also hosts the web app,
 * offers to join from the browser instead.
 */
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

export const joinPage = (appUrl: string, webUrl?: string): string => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Join a puzzle · Variant Sudoku</title>
<style>
  :root { color-scheme: light dark; --bg: #F6F4EF; --ink: #1C1A17; --dim: #5D5850; --line: #DAD5CB; }
  @media (prefers-color-scheme: dark) { :root { --bg: #171614; --ink: #ECE8E0; --dim: #B3ADA2; --line: #3A3732; } }
  body { margin: 0; background: var(--bg); color: var(--ink); font: 16px/1.5 system-ui, sans-serif; }
  main { max-width: 420px; margin: 0 auto; padding: 96px 24px; text-align: center; }
  h1 { font-size: 22px; margin: 0 0 8px; } p { color: var(--dim); margin: 0 0 24px; }
  a.btn { display: block; padding: 14px; border-radius: 10px; background: var(--ink); color: var(--bg); text-decoration: none; font-weight: 600; margin-bottom: 10px; }
  a.btn.alt { background: transparent; color: var(--ink); border: 1px solid var(--line); }
  small { display: block; margin-top: 20px; color: var(--dim); }
</style></head>
<body><main>
  <h1>You're invited to solve a puzzle together</h1>
  <p>Open it in Variant Sudoku to join the board and the call.</p>
  <a class="btn" href="${esc(appUrl)}">Open in the app</a>
  ${webUrl ? `<a class="btn alt" href="${esc(webUrl)}">Join in this browser</a>` : ""}
  <small>No app yet? Ask whoever sent this link for the APK${webUrl ? ", or join in the browser" : ""}.</small>
</main>
${webUrl ? "" : `<script>setTimeout(function () { location.href = ${JSON.stringify(appUrl)} }, 300)</script>`}
</body></html>`
