/**
 * A 1:1 voice (and optional video) call with the partner in the room, P2P
 * over WebRTC. Signalling rides on the room connection (Signal messages).
 *
 * The call is opt-in. Being in the room touches neither the mic nor the
 * audio route; `inCall` does, and turning it off gives both back (tracks
 * stopped, InCallManager stopped). Each side tells the other whether it's
 * in the call (`join` / `hangup`, also re-sent whenever the partner shows
 * up); the peer connection exists only while both are in.
 *
 * Uses the "perfect negotiation" pattern: either side may (re)negotiate at
 * any time (e.g. turning video on), and offer collisions resolve themselves
 * because exactly one side, the "polite" one, yields.
 */
import { type AudioRoute, type CallSignal, type IceConfig, parseCallSignal, type QueuedSignal, queueSignal, STUN_ONLY } from "@variant-sudoku/core"
import { useCallback, useEffect, useRef, useState } from "react"
import { audioRoute, playRemoteAudio, rtc } from "./rtc"

/**
 * ICE servers from the room server's /turn endpoint: on Cloudflare that's
 * short-lived TURN credentials, so calls work even between two phones on
 * strict mobile networks. Falls back to public STUN after 4 s or on error.
 */
const fetchIce = async (server: string | undefined): Promise<RTCConfiguration> => {
  if (!server) return STUN_ONLY as RTCConfiguration
  try {
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), 4000)
    const res = await fetch(`${server.replace(/\/+$/, "")}/turn`, { signal: ctrl.signal })
    clearTimeout(timer)
    const cfg = (await res.json()) as IceConfig
    return Array.isArray(cfg.iceServers) && cfg.iceServers.length > 0 ? (cfg as RTCConfiguration) : (STUN_ONLY as RTCConfiguration)
  } catch {
    return STUN_ONLY as RTCConfiguration
  }
}

/** idle: not in the call. waiting: in it, the partner isn't. */
export type CallStatus = "idle" | "waiting" | "connecting" | "connected" | "failed"

export interface CallOptions {
  readonly actor: string
  /** The partner in the room, if any. */
  readonly peer: string | undefined
  /** Whether the room connection is up (signals can be sent). */
  readonly connected: boolean
  /** Whether I'm in the call. Off means no mic and no audio routing at all. */
  readonly inCall: boolean
  readonly sendSignal: (to: string, data: unknown) => void
  /** Room server base URL, for ICE servers (TURN). */
  readonly server?: string
}

export const useCall = ({ actor, peer, connected, inCall, sendSignal, server }: CallOptions) => {
  const [status, setStatus] = useState<CallStatus>("idle")
  const [peerInCall, setPeerInCall] = useState(false)
  const [muted, setMuted] = useState(false)
  const [videoOn, setVideoOn] = useState(false)
  const [remote, setRemote] = useState<MediaStream | undefined>()
  /** My media while in the call: undefined until asked, then a stream (maybe without audio, if the mic was refused). */
  const [local, setLocal] = useState<MediaStream | undefined>()
  const [routes, setRoutes] = useState<ReadonlyArray<AudioRoute>>([])
  const [route, setRoute] = useState<string | undefined>()
  const pc = useRef<RTCPeerConnection | undefined>(undefined)
  const localStream = useRef<MediaStream | undefined>(undefined)
  const makingOffer = useRef(false)
  const ignoreOffer = useRef(false)
  const pending = useRef<ReadonlyArray<QueuedSignal>>([])
  const signalRef = useRef(sendSignal)
  signalRef.current = sendSignal
  const mutedRef = useRef(muted)
  mutedRef.current = muted
  const peerRef = useRef(peer)
  peerRef.current = peer

  const polite = peer !== undefined && actor < peer

  /** Who last said they're in the call; their word may arrive before they show in the room. */
  const announced = useRef<Map<string, boolean>>(new Map())
  useEffect(() => {
    setPeerInCall(peer ? (announced.current.get(peer) ?? false) : false)
    // Once they leave the room they're out of the call until they say again.
    return () => void (peer && announced.current.delete(peer))
  }, [peer])

  // Tell the partner whether I'm in the call: on joining, on leaving, and
  // whenever they (re)appear, so both sides agree after reconnects.
  useEffect(() => {
    if (connected && peer) signalRef.current(peer, inCall ? { join: true } : { hangup: true })
  }, [connected, peer, inCall])

  useEffect(
    () =>
      audioRoute.subscribe((r, selected) => {
        setRoutes(r)
        setRoute(selected)
      }),
    [],
  )

  // My side of the call: audio routing and the microphone, only while in it.
  useEffect(() => {
    if (!inCall) return
    let disposed = false
    // One permission prompt at a time: Bluetooth (for the route list), then the mic.
    const started = audioRoute.start().catch(() => undefined)
    void started
      .then(() => {
        if (disposed) throw new Error("left")
        return rtc.getUserMedia({ audio: true, video: false })
      })
      .then((media) => {
        if (disposed) return rtc.release(media)
        for (const t of media.getAudioTracks()) t.enabled = !mutedRef.current
        localStream.current = media
        setLocal(media)
      })
      .catch(() => {
        // No microphone permission: stay in the call as a listener.
        if (disposed) return
        const empty = rtc.newStream()
        localStream.current = empty
        setLocal(empty)
      })
    return () => {
      disposed = true
      if (localStream.current) rtc.release(localStream.current)
      localStream.current = undefined
      setLocal(undefined)
      setVideoOn(false)
      // Stop only after start finished, or a late start would keep the audio.
      void started.then(() => audioRoute.stop())
      setRoutes([])
      setRoute(undefined)
    }
  }, [inCall])

  const processSignal = useCallback(
    async (from: string, data: CallSignal) => {
      const conn = pc.current
      if (!conn || from !== peerRef.current) {
        // Our side of the call isn't set up yet: keep it for when it is.
        pending.current = queueSignal(pending.current, from, data)
        return
      }
      try {
        if (data.description) {
          const offerCollision = data.description.type === "offer" && (makingOffer.current || conn.signalingState !== "stable")
          ignoreOffer.current = !polite && offerCollision
          if (ignoreOffer.current) return
          await conn.setRemoteDescription(new rtc.RTCSessionDescription(data.description as RTCSessionDescriptionInit))
          if (data.description.type === "offer") {
            const answer = await conn.createAnswer()
            await conn.setLocalDescription(answer)
            signalRef.current(from, { description: { type: conn.localDescription!.type, sdp: conn.localDescription!.sdp } })
          }
        } else if (data.candidate) {
          try {
            await conn.addIceCandidate(new rtc.RTCIceCandidate(data.candidate as RTCIceCandidateInit))
          } catch (e) {
            if (!ignoreOffer.current) throw e
          }
        }
      } catch (e) {
        // A failed step leaves the connection to ICE/renegotiation; status shows failures.
        console.warn("call: signal handling failed", e)
      }
    },
    [polite],
  )

  /** Signals are handled strictly in order: a candidate must wait for its offer. */
  const chain = useRef<Promise<void>>(Promise.resolve())
  const handleSignal = useCallback(
    (from: string, raw: unknown) => {
      const data = parseCallSignal(raw)
      if (!data) return chain.current
      if (data.join || data.hangup) {
        announced.current.set(from, !!data.join)
        if (from === peerRef.current) setPeerInCall(!!data.join)
        if (data.hangup) pending.current = queueSignal(pending.current, from, data)
        return chain.current
      }
      // Builds from before the opt-in call never say "join"; an offer means they're in.
      if (data.description?.type === "offer" && from === peerRef.current && !announced.current.get(from)) {
        announced.current.set(from, true)
        setPeerInCall(true)
      }
      chain.current = chain.current.then(() => processSignal(from, data))
      return chain.current
    },
    [processSignal],
  )

  const ready = inCall && peerInCall && !!peer && local !== undefined
  useEffect(() => {
    if (!inCall) return setStatus("idle")
    if (!peer || !peerInCall) return setStatus("waiting")
    if (local === undefined) setStatus("connecting")
  }, [inCall, peer, peerInCall, local])

  // The peer connection: only while both of us are in the call.
  useEffect(() => {
    if (!ready || !peer) return
    let disposed = false
    let conn: RTCPeerConnection | undefined
    setStatus("connecting")
    const start = async () => {
      const ice = await fetchIce(server)
      if (disposed) return
      conn = new rtc.RTCPeerConnection(ice)
      const c = conn
      pc.current = c
      const stream = rtc.newStream()
      c.addEventListener("track", (ev: RTCTrackEvent) => {
        const incoming = ev.streams[0] ?? stream
        if (!ev.streams[0]) stream.addTrack(ev.track)
        setRemote(incoming)
        playRemoteAudio(incoming)
      })
      c.addEventListener("icecandidate", (ev: RTCPeerConnectionIceEvent) => {
        if (ev.candidate) signalRef.current(peer, { candidate: ev.candidate.toJSON ? ev.candidate.toJSON() : ev.candidate })
      })
      c.addEventListener("connectionstatechange", () => {
        const s = c.connectionState
        if (s === "connected") setStatus("connected")
        else if (s === "failed") setStatus("failed")
        else if (s === "connecting" || s === "new") setStatus("connecting")
      })
      c.addEventListener("negotiationneeded", async () => {
        try {
          makingOffer.current = true
          const offer = await c.createOffer()
          await c.setLocalDescription(offer)
          signalRef.current(peer, { description: { type: c.localDescription!.type, sdp: c.localDescription!.sdp } })
        } catch (e) {
          console.warn("call: offer failed", e)
        } finally {
          makingOffer.current = false
        }
      })
      const media = localStream.current
      for (const track of media?.getTracks() ?? []) c.addTrack(track, media!)
      // Without a mic, a receive-only transceiver still lets the partner's audio in.
      if (!media?.getAudioTracks().length) c.addTransceiver("audio", { direction: "recvonly" })
      const queued = pending.current.filter((q) => q.from === peer)
      pending.current = pending.current.filter((q) => q.from !== peer)
      for (const q of queued) void handleSignal(q.from, q.data)
    }
    void start()
    return () => {
      disposed = true
      setRemote(undefined)
      playRemoteAudio(undefined)
      conn?.close()
      pc.current = undefined
      makingOffer.current = false
      ignoreOffer.current = false
    }
    // handleSignal is stable for a given peer; local tracks are read at setup.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, peer])

  const toggleMute = useCallback(() => {
    setMuted((m) => {
      localStream.current?.getAudioTracks().forEach((t) => (t.enabled = m))
      return !m
    })
  }, [])

  const chooseRoute = useCallback((id: string) => void audioRoute.choose(id), [])

  const toggleVideo = useCallback(async () => {
    const conn = pc.current
    const media = localStream.current
    if (!media) return
    if (videoOn) {
      for (const sender of conn?.getSenders() ?? []) if (sender.track?.kind === "video") conn?.removeTrack(sender)
      for (const t of media.getVideoTracks()) {
        t.stop()
        media.removeTrack(t)
      }
      setVideoOn(false)
      return
    }
    try {
      const cam = await rtc.getUserMedia({ video: { facingMode: "user", width: 640, height: 480 } as MediaTrackConstraints, audio: false })
      const track = cam.getVideoTracks()[0]
      if (!track) return
      if (localStream.current !== media) return track.stop() // left the call meanwhile
      media.addTrack(track)
      conn?.addTrack(track, media)
      setLocal(media)
      setVideoOn(true)
    } catch {
      // camera refused: stay audio-only
    }
  }, [videoOn])

  const hasRemoteVideo = remote?.getVideoTracks().some((t) => t.readyState === "live") ?? false

  return { status, peerInCall, muted, videoOn, remote, local, hasRemoteVideo, routes, route, toggleMute, chooseRoute, toggleVideo, handleSignal, setMuted }
}

export type Call = ReturnType<typeof useCall>
