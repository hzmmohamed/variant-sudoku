/**
 * A 1:1 voice (and optional video) call with the partner in the room, P2P
 * over WebRTC. Signalling rides on the room connection (Signal messages).
 *
 * Uses the "perfect negotiation" pattern: either side may (re)negotiate at
 * any time (e.g. turning video on), and offer collisions resolve themselves
 * because exactly one side, the "polite" one, yields.
 */
import { useCallback, useEffect, useRef, useState } from "react"
import { audioRoute, playRemoteAudio, rtc } from "./rtc"

// Public STUN only. Calls between two strict NATs (some mobile networks) need
// a TURN server, configurable later (see README).
const ICE: RTCConfiguration = { iceServers: [{ urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] }] }

type Signal = { description?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit; hangup?: true }

export type CallStatus = "idle" | "connecting" | "connected" | "failed"

export interface CallOptions {
  readonly actor: string
  /** The partner to call; undefined ends the call. */
  readonly peer: string | undefined
  /** Whether to be in the call at all (joined with or without mic). */
  readonly enabled: boolean
  readonly sendSignal: (to: string, data: unknown) => void
}

export const useCall = ({ actor, peer, enabled, sendSignal }: CallOptions) => {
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
      } catch {
        // A failed step leaves the connection to ICE/renegotiation; status shows failures.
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
    const conn = new rtc.RTCPeerConnection(ICE)
    pc.current = conn
    setStatus("connecting")
    audioRoute.start()
    audioRoute.speaker(true)
    const stream = rtc.newStream()
    conn.addEventListener("track", (ev: RTCTrackEvent) => {
      const incoming = ev.streams[0] ?? stream
      if (!ev.streams[0]) stream.addTrack(ev.track)
      setRemote(incoming)
      playRemoteAudio(incoming)
    })
    conn.addEventListener("icecandidate", (ev: RTCPeerConnectionIceEvent) => {
      if (ev.candidate) signalRef.current(peer, { candidate: ev.candidate.toJSON ? ev.candidate.toJSON() : ev.candidate })
    })
    conn.addEventListener("connectionstatechange", () => {
      const s = conn.connectionState
      if (s === "connected") setStatus("connected")
      else if (s === "failed") setStatus("failed")
      else if (s === "connecting" || s === "new") setStatus("connecting")
    })
    conn.addEventListener("negotiationneeded", async () => {
      try {
        makingOffer.current = true
        const offer = await conn.createOffer()
        await conn.setLocalDescription(offer)
        signalRef.current(peer, { description: { type: conn.localDescription!.type, sdp: conn.localDescription!.sdp } })
      } catch {
        // retried on the next negotiationneeded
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
          conn.addTrack(track, media)
        }
      })
      .catch(() => {
        // No microphone permission: stay in the call as a listener.
        // A receive-only transceiver still lets the partner's audio in.
        conn.addTransceiver("audio", { direction: "recvonly" })
      })
    const queued = pendingSignals.current.filter((q) => q.from === peer)
    pendingSignals.current = []
    for (const q of queued) void handleSignal(q.from, q.data)
    return () => {
      disposed = true
      signalRef.current(peer, { hangup: true })
      localStream.current?.getTracks().forEach((t) => t.stop())
      localStream.current = undefined
      setLocal(undefined)
      setRemote(undefined)
      setVideoOn(false)
      playRemoteAudio(undefined)
      conn.close()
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
