import { assert, describe, it } from "@effect/vitest"
import {
  autoTimer,
  AUTO_RESUME_GRACE_MS,
  EMPTY_TIMER,
  foldTimer,
  parseClientMessage,
  parseServerMessage,
  ROOM_ACTOR,
  stampTimer,
  type TimerEvent,
  type TimerOp,
  timerElapsed,
} from "../src"

const run: TimerOp = { _tag: "Run" }
const pause = (reason: "user" | "away" | "idle" | "left" | "solved" = "user"): TimerOp => ({ _tag: "Pause", reason })
const e = (id: string, at: number, op: TimerOp, actor = "alice"): TimerEvent => ({ id, at, actor, op })

/** Stamp a sequence of [op, actor, now] on one clock, like a server does. */
const stampAll = (steps: ReadonlyArray<readonly [TimerOp, string, number]>): Array<TimerEvent> => {
  const log: Array<TimerEvent> = []
  steps.forEach(([op, actor, now], i) => {
    const ev = stampTimer(foldTimer(log), op, actor, now, `e${i}`)
    if (ev) log.push(ev)
  })
  return log
}

const shuffle = <A>(xs: ReadonlyArray<A>, seed: number): Array<A> => {
  const a = [...xs]
  let s = seed
  for (let i = a.length - 1; i > 0; i--) {
    s = (s * 1103515245 + 12345) % 2 ** 31
    const j = s % (i + 1)
    ;[a[i], a[j]] = [a[j]!, a[i]!]
  }
  return a
}

describe("timer fold", () => {
  it("counts only running time", () => {
    const log = [e("a", 1000, run), e("b", 61_000, pause()), e("c", 100_000, run, "bob")]
    const s = foldTimer(log)
    assert.isTrue(s.started)
    assert.isTrue(s.running)
    assert.strictEqual(timerElapsed(s, 130_000), 60_000 + 30_000)
    const paused = foldTimer(log.slice(0, 2))
    assert.isFalse(paused.running)
    assert.strictEqual(timerElapsed(paused, 999_999), 60_000)
    assert.deepStrictEqual(paused.pausedBy, { actor: "alice", reason: "user", at: 61_000 })
  })

  it("does not depend on arrival order, and ignores duplicates", () => {
    const log = [
      e("a", 1000, { _tag: "Set", elapsedMs: 5000, running: true }),
      e("b", 4000, pause(), "bob"),
      e("c", 4500, pause(), "alice"), // a second pause changes nothing
      e("d", 9000, run, "alice"),
      e("e", 12_000, pause("solved"), "bob"),
    ]
    const want = foldTimer(log)
    assert.strictEqual(timerElapsed(want, 50_000), 5000 + 3000 + 3000)
    assert.deepStrictEqual(want.pausedBy, { actor: "bob", reason: "solved", at: 12_000 })
    for (let seed = 1; seed < 20; seed++) {
      assert.deepStrictEqual(foldTimer(shuffle([...log, ...log.slice(0, 3)], seed)), want)
    }
  })

  it("Set resets the elapsed time and keeps or stops the clock", () => {
    const s = foldTimer([e("a", 0, run), e("b", 10_000, { _tag: "Set", elapsedMs: 0, running: true }, "bob")])
    assert.strictEqual(timerElapsed(s, 12_000), 2000)
    assert.isUndefined(s.pausedBy)
    const stopped = foldTimer([e("a", 0, { _tag: "Set", elapsedMs: 42_000, running: false }, "bob")])
    assert.strictEqual(timerElapsed(stopped, 99_000), 42_000)
    assert.strictEqual(stopped.pausedBy?.actor, "bob")
  })

  it("is empty before anything happens", () => {
    assert.deepStrictEqual(foldTimer([]), EMPTY_TIMER)
    assert.strictEqual(timerElapsed(EMPTY_TIMER, 123), 0)
  })
})

describe("stamping", () => {
  it("drops ops that change nothing and keeps stamps increasing when the clock steps back", () => {
    const log = stampAll([
      [run, "alice", 1000],
      [run, "bob", 1500], // already running
      [pause(), "bob", 900], // server clock stepped back: still after the run
      [pause(), "alice", 2000], // already paused
    ])
    assert.deepStrictEqual(
      log.map((x) => [x.op._tag, x.at, x.actor]),
      [
        ["Run", 1000, "alice"],
        ["Pause", 1001, "bob"],
      ],
    )
  })

  it("gives every device the same elapsed time however skewed their clocks are", () => {
    // Server stamps; each device measures offset = serverNow - localNow from a message.
    const serverNow = 1_000_000
    const log = stampAll([
      [run, "alice", serverNow - 90_000],
      [pause(), "bob", serverNow - 30_000],
      [run, "bob", serverNow - 20_000],
    ])
    const devices = [{ skew: 0 }, { skew: -3_600_000 }, { skew: 47_123 }]
    const seen = devices.map(({ skew }) => {
      const localAtMessage = serverNow + skew
      const offset = serverNow - localAtMessage
      const localLater = localAtMessage + 5000
      return timerElapsed(foldTimer(log), localLater + offset)
    })
    assert.deepStrictEqual(seen, [60_000 + 25_000, 85_000, 85_000])
  })
})

describe("automatic pause and resume", () => {
  const running = foldTimer([e("a", 0, run)])
  const pausedByRoom = (reason: "away" | "idle" | "left", at = 10_000) => foldTimer([e("a", 0, run), e("b", at, pause(reason), ROOM_ACTOR)])

  it("pauses when nobody is active, with the reason", () => {
    assert.deepStrictEqual(autoTimer(running, 0, 5000, "away"), pause("away"))
    assert.deepStrictEqual(autoTimer(running, 0, 5000), pause("left"))
    assert.isUndefined(autoTimer(running, 1, 5000))
    assert.isUndefined(autoTimer(foldTimer([]), 0, 5000))
  })

  it("resumes after a short trip away or a rejoin, but not after idling or a person's pause", () => {
    assert.deepStrictEqual(autoTimer(pausedByRoom("away"), 1, 10_000 + AUTO_RESUME_GRACE_MS - 1), run)
    assert.isUndefined(autoTimer(pausedByRoom("away"), 1, 10_000 + AUTO_RESUME_GRACE_MS))
    assert.deepStrictEqual(autoTimer(pausedByRoom("left"), 1, 10_000_000), run)
    assert.isUndefined(autoTimer(pausedByRoom("idle"), 1, 10_001))
    assert.isUndefined(autoTimer(foldTimer([e("a", 0, run), e("b", 1, pause(), "bob")]), 2, 2))
    assert.isUndefined(autoTimer(foldTimer([e("a", 0, run), e("b", 1, pause("solved"), ROOM_ACTOR)]), 2, 2))
  })
})

describe("timer messages", () => {
  it("parse, and older servers' Welcome without a timer still parses", () => {
    const m = parseClientMessage(JSON.stringify({ _tag: "Timer", id: "x1", op: { _tag: "Pause", reason: "user" } }))
    assert.strictEqual(m._tag, "Timer")
    assert.throws(() => parseClientMessage(JSON.stringify({ _tag: "Timer", id: "x1", op: { _tag: "Pause", reason: "nap" } })))
    const w = parseServerMessage(JSON.stringify({ _tag: "Welcome", puzzle: {}, events: [], peers: [] }))
    assert.isTrue(w._tag === "Welcome" && w.timer === undefined)
    const t = parseServerMessage(JSON.stringify({ _tag: "Timer", events: [e("a", 1, run)], now: 5, ack: "a" }))
    assert.isTrue(t._tag === "Timer" && t.events.length === 1)
  })
})
