/**
 * WebRTC in the browser (for web checks): the platform's own API. Audio
 * outputs come from enumerateDevices and switch with setSinkId where the
 * browser has it (Chromium); elsewhere no picker is shown.
 */
import { type AudioRoute, webRoutes } from "@variant-sudoku/core"
import { createElement, useEffect, useRef } from "react"

export const rtc = {
  RTCPeerConnection: globalThis.RTCPeerConnection,
  RTCSessionDescription: globalThis.RTCSessionDescription,
  RTCIceCandidate: globalThis.RTCIceCandidate,
  getUserMedia: (c: MediaStreamConstraints) => navigator.mediaDevices.getUserMedia(c),
  newStream: () => new MediaStream(),
  release: (stream: MediaStream) => stream.getTracks().forEach((t) => t.stop()),
}

export type RouteListener = (routes: ReadonlyArray<AudioRoute>, selected: string | undefined) => void

let audioEl: HTMLAudioElement | undefined
const audio = () => {
  if (!audioEl) {
    audioEl = document.createElement("audio")
    audioEl.autoplay = true
    audioEl.dataset.remoteAudio = "1"
    document.body.appendChild(audioEl)
  }
  return audioEl
}
const canPick = () => typeof window !== "undefined" && "setSinkId" in HTMLMediaElement.prototype && !!navigator.mediaDevices?.enumerateDevices

let listeners: Array<RouteListener> = []
let selected: string | undefined
const refresh = async () => {
  if (!canPick()) return
  const outs = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "audiooutput")
  const routes = webRoutes(outs)
  if (selected && !routes.some((r) => r.id === selected)) selected = undefined
  const shown = selected ?? routes.find((r) => r.id === "default")?.id ?? routes[0]?.id
  listeners.forEach((l) => l(routes, shown))
}

export const audioRoute = {
  start: async () => {
    if (!canPick()) return
    navigator.mediaDevices.addEventListener("devicechange", refresh)
    await refresh()
  },
  stop: () => {
    if (!canPick()) return
    navigator.mediaDevices.removeEventListener("devicechange", refresh)
    selected = undefined
  },
  choose: async (id: string) => {
    selected = id
    await (audio() as HTMLAudioElement & { setSinkId: (id: string) => Promise<void> }).setSinkId(id).catch(() => undefined)
    await refresh()
  },
  subscribe: (l: RouteListener) => {
    listeners = [...listeners, l]
    return () => {
      listeners = listeners.filter((x) => x !== l)
    }
  },
}

/** Browsers need an <audio> element to play a remote stream. */
export const playRemoteAudio = (stream: MediaStream | undefined) => {
  audio().srcObject = stream ?? null
}

export function VideoView({ stream, mirror, style }: { stream: MediaStream; mirror?: boolean; style?: object }) {
  const ref = useRef<HTMLVideoElement | null>(null)
  useEffect(() => {
    if (ref.current) ref.current.srcObject = stream
  }, [stream])
  return createElement("video", {
    ref,
    autoPlay: true,
    playsInline: true,
    muted: true,
    style: { width: "100%", height: "100%", objectFit: "cover", transform: mirror ? "scaleX(-1)" : undefined, ...(style ?? {}) },
  })
}
