/** WebRTC in the browser (for web checks): the platform's own API. */
import { createElement, useEffect, useRef } from "react"

export const rtc = {
  RTCPeerConnection: globalThis.RTCPeerConnection,
  RTCSessionDescription: globalThis.RTCSessionDescription,
  RTCIceCandidate: globalThis.RTCIceCandidate,
  getUserMedia: (c: MediaStreamConstraints) => navigator.mediaDevices.getUserMedia(c),
  newStream: () => new MediaStream(),
}

export const audioRoute = { start: () => undefined, stop: () => undefined, speaker: (_on: boolean) => undefined }

let audioEl: HTMLAudioElement | undefined
/** Browsers need an <audio> element to play a remote stream. */
export const playRemoteAudio = (stream: MediaStream | undefined) => {
  if (!audioEl) {
    audioEl = document.createElement("audio")
    audioEl.autoplay = true
    audioEl.dataset.remoteAudio = "1"
    document.body.appendChild(audioEl)
  }
  audioEl.srcObject = stream ?? null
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
