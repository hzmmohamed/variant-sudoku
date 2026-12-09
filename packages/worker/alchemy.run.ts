/**
 * Cloudflare deployment for Cellmates (Alchemy v2).
 *
 *   pnpm cf:deploy       build the web app, then deploy (stage: prod)
 *   pnpm cf:destroy      tear the stage down
 *
 * One Worker: room server (/ws, one Durable Object per room), invite pages
 * (/j/…), TURN credentials (/turn), and the web app as static assets. A
 * Cloudflare Realtime TURN key relays calls that can't connect directly, an
 * R2 bucket keeps app feedback (feedback/<date>/<ms>-<rand>.json), and a
 * second one holds our F-Droid repo, served at /fdroid/ (release.yml fills it),
 * and a third keeps the payloads behind short share links (s/<id>).
 */
import * as Alchemy from "alchemy"
import * as Cloudflare from "@alchemy.run/cloudflare"
import * as Effect from "effect/Effect"

export default Alchemy.Stack(
  "VariantSudoku",
  { providers: Cloudflare.providers(), state: Cloudflare.state() },
  Effect.gen(function* () {
    const turn = yield* Cloudflare.Calls.TurnKey("Turn", {})
    const feedback = yield* Cloudflare.R2.Bucket("Feedback", {})
    const shares = yield* Cloudflare.R2.Bucket("Shares", {})
    // Fixed name: release.yml uploads the repo to it with wrangler.
    const fdroid = yield* Cloudflare.R2.Bucket("Fdroid", { name: "cellmates-fdroid" })
    const worker = yield* Cloudflare.Worker("Rooms", {
      main: "./src/worker.ts",
      env: {
        ROOMS: Cloudflare.DurableObject("Room"),
        TURN_KEY_ID: turn.keyId,
        TURN_KEY: turn.key,
        FEEDBACK: feedback,
        FDROID: fdroid,
        SHARES: shares,
      },
      assets: { directory: "../app/dist" },
      compatibility: { date: "2026-08-01" },
    })
    return { url: worker.url, feedbackBucket: feedback.bucketName, fdroidBucket: fdroid.bucketName, sharesBucket: shares.bucketName }
  }),
)
