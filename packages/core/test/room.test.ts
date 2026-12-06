import { assert, describe, it } from "@effect/vitest"
import { inviteAppUrl, inviteUrl, newInvite, parseClientMessage, parseInvite, roomSocketUrl } from "../src"

describe("invites", () => {
  it("round-trips through both link forms", () => {
    const i = newInvite("https://rooms.example.org/")
    assert.strictEqual(i.server, "https://rooms.example.org")
    assert.match(i.room, /^[a-z0-9]{10}$/)
    assert.deepStrictEqual(parseInvite(inviteUrl(i)), i)
    assert.deepStrictEqual(parseInvite(inviteAppUrl(i)), i)
    assert.isUndefined(parseInvite("https://sudokupad.app/abc123"))
    assert.strictEqual(roomSocketUrl("https://rooms.example.org"), "wss://rooms.example.org/ws")
    assert.strictEqual(roomSocketUrl("http://127.0.0.1:8787"), "ws://127.0.0.1:8787/ws")
  })
})

describe("messages", () => {
  it("accepts well-formed messages and rejects junk", () => {
    const m = parseClientMessage(JSON.stringify({ _tag: "Presence", selection: [1, 2], ping: null }))
    assert.strictEqual(m._tag, "Presence")
    assert.throws(() => parseClientMessage(JSON.stringify({ _tag: "Presence", selection: "x" })))
    assert.throws(() => parseClientMessage("not json"))
  })
})
