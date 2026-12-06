# Stack evaluation: Effect/TypeScript vs Kotlin (2026-12-06)

The question: build the app on an all-TypeScript Effect stack (EffectUI,
Effect v4 EventLog, Atom, Cloudflare) instead of Kotlin + Jetpack Compose,
and compare the two. Claims marked *(unverified)* were not checked against a
primary source.

## Verdict

**Use Effect for the core. Don't use EffectUI-native for the board yet.**

| Layer | Pick | Why |
|---|---|---|
| Domain: puzzle model, rules, checker, import, solver bridge | Effect v4, written as pure TypeScript with an Elm-style `update` | v4 is stable (4.0 on 2026-10-01, 4.2 on 2026-12-02). Same code runs on Android, web, server and in a worker. The format decoders and solvers we can reuse are already JavaScript (MIT/MPL) |
| Durable state and solve log | `effect/eventlog`, built on `EventRow` (last-writer-wins per field) | Lives in core. Typed events with exhaustive handlers. The log *is* the replay and the difficulty-arc data. Tagged `unstable` |
| Room server | Our own, written against Effect RPC, so it runs on Node/Bun (self-hosted) **or** in a Cloudflare Durable Object | Keeps the project free software and self-hostable. Cloudflare stays optional |
| Live presence and pings | WebRTC data channel (unreliable) | Cursor-rate data never touches the log |
| Call | `react-native-webrtc` (155.x, active) P2P; coturn or Cloudflare TURN chosen in config | No Effect wrapper exists; we wrap it with `acquireRelease`/`Stream` ourselves |
| Android UI | **Expo (dev client) + React Native + `@effect/atom-react` + react-native-skia (whole board in one canvas) + Gesture Handler/Reanimated** | Drag-select and overlays handled on the UI thread. Every library is mature and active |
| Web UI (later) | **EffectUI web host**: a good place to try EffectUI for real | The web host has canvas/SVG mounts; the native host doesn't |

## EffectUI today

**What it is**
- Official: `effect/ui` ships in Effect 4.2. It is Elm architecture, the
  successor to FoldKit, which now tells people to move to it.
- Its native host builds Fabric shadow trees directly, without React.
- Every module is **experimental**, and it went public about two weeks ago.

**Blockers for this app on Android**
1. **No SVG or canvas on native.** Thermos, lines and cages can't be drawn.
2. **React Native's React components can't be used:** Skia, react-native-svg,
   Gesture Handler, Reanimated, and the `RTCView` video view. Android custom
   views need Fabric plumbing that is documented only for Swift.
3. **Drag gestures go through PanResponder on the JS thread**, one message and
   one render per move. That risks dropped frames on low-end Android
   *(unverified, not benchmarked)*.
4. **Churn and thin coverage:** about 20 native bugs were closed in a single
   day, CI has no Android device testing, and the docs amount to one README
   and one example app.

**Revisit in about six months.** If the domain stays UI-agnostic (pure Effect,
`update(model, msg)`), the native UI can be swapped later without touching the
core.

`effect-crdt` doesn't exist as a package; the only repos found are hobby
projects. We don't need it: `EventRow`'s last-writer-wins per field is the
CRDT we need.

## Sync design

- **Events:** `CellValueSet`, `PencilToggled(cell, digit, mode)`, `ColourSet`,
  `Undo`, and session events, keyed by cell.
- **Pencil marks:** toggle one digit per event, so concurrent marks from two
  people merge instead of overwriting each other.
- **Conflicts:** concurrent writes to the same field are resolved by
  last-writer-wins, ordered by (UUIDv7, clientId). The log keeps the losing
  write for replay.
- **Clock skew:** UUIDv7 timestamps come from the device clock, so the server
  also stamps a receive time for the analytics.
- **Latency fast path:** each committed entry is also echoed over the data
  channel. The receiver deduplicates by entry id when the relayed copy
  arrives. How cleanly EventLog accepts injected entries is *(unverified)*.
- **Android storage:** `SqlEventJournal` + `@effect/sql-sqlite-react-native`,
  which needs op-sqlite and a dev client.
- **Encryption:** the encrypted remote mode needs SubtleCrypto. Hermes doesn't
  have it, so we'd need react-native-quick-crypto *(unverified)*. **Start with
  the unencrypted server** so the server can compute analytics.
- **Durable Object adapter:** there is no EventLog Durable Object server
  anywhere, and WebSocket hibernation probably needs a custom adapter.
  Self-host first; the DO comes second.
- **Fallback:** [LiveStore](https://docs.livestore.dev) (Apache-2.0, beta,
  Effect v4, Expo adapter, ships a Cloudflare DO sync provider). It has no
  conflict API and no presence.

Cloudflare's free tier covers this load easily:
- SQLite-backed Durable Objects: 100k requests/day.
- TURN/SFU: 1,000 GB/month free.

But both are proprietary, so they stay configuration options, never
requirements.

## Comparing against Kotlin fairly

Two full apps would mean writing every piece of domain logic twice. The
question you actually want answered is: **how does the board feel, and how
much does it cost to build?** So build the same small spike in each stack:

- Render the board with its overlays (a thermo, whispers lines, cages).
- Drag-select, long-press select-by, colouring.
- Measure: frame times while dragging (Android GPU profiler / Perfetto),
  memory, APK size, cold start, lines of code, and how much the work dragged
  on.

Roughly a day each. Kotlin = Compose Canvas + `pointerInput`; TypeScript =
Skia + Gesture Handler. The Effect core is reused on the TS side only.

## Sources

Agent research on 2026-12-06, read from primary sources:
- [Effect UI blog](https://effect.website/blog/effect-ui)
- [`packages/ui/native`](https://github.com/Effect-TS/effect/tree/main/packages/ui/native),
  issues #11094 and #11122
- [foldkit](https://github.com/foldkit/foldkit)
- [EventLog module of the week](https://effect.website/blog/module-of-the-week/event-log)
- [effect-smol eventlog source](https://github.com/Effect-TS/effect-smol/tree/main/packages/effect/src/unstable/eventlog)
- [LiveStore](https://github.com/livestorejs/livestore)
- [Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/)
- [Realtime/TURN pricing](https://developers.cloudflare.com/realtime/sfu/pricing/)
- [react-native-webrtc](https://github.com/react-native-webrtc/react-native-webrtc)
- npm registry versions as of today

Note: effect-ui.com is a community "awesome" list, not the official site.
