/**
 * WebRTC on Android/iOS: react-native-webrtc, with InCallManager for the
 * audio route (speaker vs earpiece). rtc.web.ts is the browser twin.
 */
import { createElement } from "react"
import InCallManager from "react-native-incall-manager"
import { mediaDevices, MediaStream, RTCIceCandidate, RTCPeerConnection, RTCSessionDescription, RTCView } from "react-native-webrtc"

export const rtc = {
  RTCPeerConnection: RTCPeerConnection as unknown as typeof globalThis.RTCPeerConnection,
  RTCSessionDescription: RTCSessionDescription as unknown as typeof globalThis.RTCSessionDescription,
  RTCIceCandidate: RTCIceCandidate as unknown as typeof globalThis.RTCIceCandidate,
  getUserMedia: (c: MediaStreamConstraints) =>
    mediaDevices.getUserMedia(c as Parameters<typeof mediaDevices.getUserMedia>[0]) as unknown as Promise<globalThis.MediaStream>,
  newStream: () => new MediaStream() as unknown as globalThis.MediaStream,
}

export const audioRoute = {
  start: () => InCallManager.start({ media: "audio" }),
  stop: () => InCallManager.stop(),
  speaker: (on: boolean) => InCallManager.setForceSpeakerphoneOn(on),
}

/** Native: remote audio plays by itself once the track arrives. */
export const playRemoteAudio = (_stream: globalThis.MediaStream | undefined) => undefined

export function VideoView({ stream, mirror, style }: { stream: globalThis.MediaStream; mirror?: boolean; style?: object }) {
  const url = (stream as unknown as { toURL: () => string }).toURL()
  return createElement(RTCView, { streamURL: url, mirror: mirror ?? false, objectFit: "cover", style })
}
