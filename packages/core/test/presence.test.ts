import { assert, describe, it } from "@effect/vitest"
import {
  applyPeerMessage,
  arrive,
  AWAY_GRACE_MS,
  depart,
  expire,
  listPeers,
  nextDeadline,
  type PeerView,
  RECONNECT_GRACE_MS,
} from "../src/index"

const alice = { actor: "alice", name: "Alice" }
const bob = { actor: "bob", name: "Bob" }

describe("presence (server side)", () => {
  it("announces a Bye as left at once", () => {
    const r = depart([], alice, "left", 0)
    assert.deepStrictEqual(r.departures, [])
    assert.deepStrictEqual(r.announce, { _tag: "PeerLeft", actor: "alice" })
  })

  it("holds a dropped member as reconnecting through the client's backoff, then lets them go", () => {
    const r = depart([], alice, "lost", 1000)
    assert.deepStrictEqual(r.announce, { _tag: "PeerAway", actor: "alice", status: "reconnecting" })
    assert.isAbove(RECONNECT_GRACE_MS, 15_000)
    assert.strictEqual(nextDeadline(r.departures), 1000 + RECONNECT_GRACE_MS)
    assert.deepStrictEqual(expire(r.departures, 1000 + RECONNECT_GRACE_MS - 1).left, [])
    const done = expire(r.departures, 1000 + RECONNECT_GRACE_MS)
    assert.deepStrictEqual(done.left, ["alice"])
    assert.deepStrictEqual(done.departures, [])
    assert.strictEqual(nextDeadline(done.departures), undefined)
  })

  it("holds a backgrounded member as away for longer, and forgets them on return", () => {
    const r = depart([], alice, "away", 0)
    assert.deepStrictEqual(r.announce, { _tag: "PeerAway", actor: "alice", status: "away" })
    assert.deepStrictEqual(expire(r.departures, RECONNECT_GRACE_MS).left, [])
    assert.deepStrictEqual(expire(r.departures, AWAY_GRACE_MS).left, ["alice"])
    assert.deepStrictEqual(arrive(r.departures, "alice"), [])
  })

  it("keeps one departure per member, the latest", () => {
    const once = depart([], alice, "away", 0).departures
    const twice = depart(once, alice, "lost", 5).departures
    assert.deepStrictEqual(twice, [{ ...alice, status: "reconnecting", until: 5 + RECONNECT_GRACE_MS }])
    assert.deepStrictEqual(depart(twice, alice, "left", 6).departures, [])
  })

  it("lists departing members after connected ones, with their status", () => {
    const ds = depart(depart([], alice, "lost", 0).departures, bob, "away", 0).departures
    assert.deepStrictEqual(listPeers([alice], ds), [alice, { ...bob, status: "away" }])
  })
})

describe("presence (client side)", () => {
  it("folds the server's messages into a peer list", () => {
    let peers: ReadonlyArray<PeerView> = []
    peers = applyPeerMessage(peers, { _tag: "Welcome", puzzle: null, events: [], peers: [{ actor: "me", name: "Me" }, { ...bob, status: "away" }] }, "me")
    assert.deepStrictEqual(peers, [{ ...bob, status: "away" }])
    peers = applyPeerMessage(peers, { _tag: "PeerJoined", actor: "bob", name: "Bob" }, "me")
    assert.deepStrictEqual(peers, [{ ...bob, status: "here" }])
    peers = applyPeerMessage(peers, { _tag: "PeerJoined", actor: "me", name: "Me" }, "me")
    assert.deepStrictEqual(peers, [{ ...bob, status: "here" }])
    peers = applyPeerMessage(peers, { _tag: "PeerAway", actor: "bob", status: "reconnecting" }, "me")
    assert.deepStrictEqual(peers, [{ ...bob, status: "reconnecting" }])
    peers = applyPeerMessage(peers, { _tag: "PeerAway", actor: "nobody", status: "away" }, "me")
    assert.deepStrictEqual(peers, [{ ...bob, status: "reconnecting" }])
    peers = applyPeerMessage(peers, { _tag: "PeerLeft", actor: "bob" }, "me")
    assert.deepStrictEqual(peers, [])
  })
})
