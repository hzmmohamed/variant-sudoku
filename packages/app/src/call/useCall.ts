/**
 * A 1:1 voice (and optional video) call with the partner in the room, P2P
 * over WebRTC. Signalling rides on the room connection (Signal messages).
 *
 * Uses the "perfect negotiation" pattern: either side may (re)negotiate at
 * any time (e.g. turning video on), and offer collisions resolve themselves
 * because exactly one side, the "polite" one, yields.
 */
import { type IceConfig, STUN_ONLY } from "@variant-sudoku/core"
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

type Signal = { description?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit; hangup?: true }

export type CallStatus = "idle" | "connecting" | "connected" | "failed"

export interface CallOptions {
  readonly actor: string
  /** The partner to call; undefined ends the call. */
  readonly peer: string | undefined
  /** Whether to be in the call at all (joined with or without mic). */
  readonly enabled: boolean
  readonly sendSignal: (to: string, data: unknown) => void
  /** Room server base URL, for ICE servers (TURN). */
  readonly server?: string
}

export const useCall = ({ actor, peer, enabled, sendSignal, server }: CallOptions) => {
  const [status, setStatus] = useState<CallStatus>("idle")
  const [muted, setMuted] = useState(false)
  const [speaker, setSpeaker] = useState(true)
  const [videoOn, setVideoOn] = useState(false)
  const [remote, setRemote] = useState<MediaStream | undefined>()
  const [local, setLocal] = useState<MediaStream | undefined>()
  const pc = useRef<RTCPeerConnection | undefined>(undefined)
  const localStream = useRef<MediaStream | undefined>(undefined)
  const makingOffer = useRef(false)
  const ignoreOffer = useRef(false)
  const pendingSignals = useRef<Array<{ from: string; data: Signal }>>([])
  const signalRef = useRef(sendSignal)
  signalRef.current = sendSignal
  const mutedRef = useRef(muted)
  mutedRef.current = muted

  const polite = peer !== undefined && actor < peer

  const chain = useRef<Promise<void>>(Promise.resolve())
  const processSignal = useCallback(
    async (from: string, data: Signal) => {
      const conn = pc.current
      if (!conn || from !== peer) {
        // The call isn't set up yet (or is for someone else): keep it for later.
        pendingSignals.current = [...pendingSignals.current.slice(-50), { from, data }]
        return
      }
      try {
        if (data.hangup) {
          setRemote(undefined)
          return
        }
        if (data.description) {
          const offerCollision = data.description.type === "offer" && (makingOffer.current || conn.signalingState !== "stable")
          ignoreOffer.current = !polite && offerCollision
          if (ignoreOffer.current) return
          await conn.setRemoteDescription(new rtc.RTCSessionDescription(data.description))
          if (data.description.type === "offer") {
            const answer = await conn.createAnswer()
            await conn.setLocalDescription(answer)
            signalRef.current(from, { description: { type: conn.localDescription!.type, sdp: conn.localDescription!.sdp } })
          }
        } else if (data.candidate) {
          try {
            await conn.addIceCandidate(new rtc.RTCIceCandidate(data.candidate))
          } catch (e) {
            if (!ignoreOffer.current) throw e
          }
        }
      } catch (e) {
        // A failed step leaves the connection to ICE/renegotiation; status shows failures.
        console.warn("call: signal handling failed", e)
      }
    },
    [peer, polite],
  )
  /** Signals are handled strictly in order: a candidate must wait for its offer. */
  const handleSignal = useCallback(
    (from: string, data: Signal) => {
      chain.current = chain.current.then(() => processSignal(from, data))
      return chain.current
    },
    [processSignal],
  )

  // Set up / tear down the peer connection.
  useEffect(() => {
    if (!enabled || !peer) {
      setStatus("idle")
      return
    }
    let disposed = false
    let conn: RTCPeerConnection | undefined
    setStatus("connecting")
    const start = async () => {
      const ice = await fetchIce(server)
      if (disposed) return
      conn = new rtc.RTCPeerConnection(ice)
      const c = conn
      pc.current = c
      audioRoute.start()
      audioRoute.speaker(true)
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
      void rtc
        .getUserMedia({ audio: true, video: false })
        .then((media) => {
          if (disposed) return media.getTracks().forEach((t) => t.stop())
          localStream.current = media
          setLocal(media)
          for (const track of media.getAudioTracks()) {
            track.enabled = !mutedRef.current
            c.addTrack(track, media)
          }
        })
        .catch(() => {
          // No microphone permission: stay in the call as a listener.
          // A receive-only transceiver still lets the partner's audio in.
          c.addTransceiver("audio", { direction: "recvonly" })
        })
      const queued = pendingSignals.current.filter((q) => q.from === peer)
      pendingSignals.current = []
      for (const q of queued) void handleSignal(q.from, q.data)
    }
    void start()
    return () => {
      disposed = true
      signalRef.current(peer, { hangup: true })
      localStream.current?.getTracks().forEach((t) => t.stop())
      localStream.current = undefined
      setLocal(undefined)
      setRemote(undefined)
      setVideoOn(false)
      playRemoteAudio(undefined)
      conn?.close()
      pc.current = undefined
      audioRoute.stop()
    }
    // handleSignal is stable for a given peer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, peer])

  const toggleMute = useCallback(() => {
    setMuted((m) => {
      localStream.current?.getAudioTracks().forEach((t) => (t.enabled = m))
      return !m
    })
  }, [])

  const toggleSpeaker = useCallback(() => {
    setSpeaker((s) => {
      audioRoute.speaker(!s)
      return !s
    })
  }, [])

  const toggleVideo = useCallback(async () => {
    const conn = pc.current
    if (!conn) return
    if (videoOn) {
      for (const sender of conn.getSenders()) {
        if (sender.track?.kind === "video") {
          sender.track.stop()
          conn.removeTrack(sender)
        }
      }
      localStream.current?.getVideoTracks().forEach((t) => localStream.current?.removeTrack(t))
      setVideoOn(false)
      return
    }
    try {
      const cam = await rtc.getUserMedia({ video: { facingMode: "user", width: 640, height: 480 } as MediaTrackConstraints, audio: false })
      const track = cam.getVideoTracks()[0]
      if (!track) return
      const target = localStream.current ?? cam
      if (localStream.current) localStream.current.addTrack(track)
      conn.addTrack(track, target)
      setLocal(target)
      setVideoOn(true)
    } catch {
      // camera refused: stay audio-only
    }
  }, [videoOn])

  const hasRemoteVideo = remote?.getVideoTracks().some((t) => t.readyState === "live") ?? false

  return { status, muted, speaker, videoOn, remote, local, hasRemoteVideo, toggleMute, toggleSpeaker, toggleVideo, handleSignal, setMuted }
}

export type Call = ReturnType<typeof useCall>
