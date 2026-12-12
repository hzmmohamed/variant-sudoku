/**
 * WebRTC on Android/iOS: react-native-webrtc, with InCallManager for the
 * audio route. rtc.web.ts is the browser twin.
 *
 * Audio routes: InCallManager (4.x) already tracks every output Android
 * offers (speaker, earpiece, wired headset, Bluetooth SCO), emits
 * `onAudioDeviceChanged` when one comes or goes, and switches with
 * `chooseAudioRoute`. Started with media "video", its automatic pick is
 * Bluetooth, then a wired headset, then the speaker (not the earpiece: the
 * phone lies on the table while solving). Bluetooth needs the runtime
 * BLUETOOTH_CONNECT permission on Android 12+, asked when joining the call.
 */
import { type AudioRoute, nativeRoutes } from "@variant-sudoku/core"
import { createElement } from "react"
import { DeviceEventEmitter, PermissionsAndroid, Platform } from "react-native"
import InCallManager from "react-native-incall-manager"
import { mediaDevices, MediaStream, RTCIceCandidate, RTCPeerConnection, RTCSessionDescription, RTCView } from "react-native-webrtc"

export const rtc = {
  RTCPeerConnection: RTCPeerConnection as unknown as typeof globalThis.RTCPeerConnection,
  RTCSessionDescription: RTCSessionDescription as unknown as typeof globalThis.RTCSessionDescription,
  RTCIceCandidate: RTCIceCandidate as unknown as typeof globalThis.RTCIceCandidate,
  getUserMedia: (c: MediaStreamConstraints) =>
    mediaDevices.getUserMedia(c as Parameters<typeof mediaDevices.getUserMedia>[0]) as unknown as Promise<globalThis.MediaStream>,
  newStream: () => new MediaStream() as unknown as globalThis.MediaStream,
  /** Stop every track and free the native stream, so the mic indicator goes. */
  release: (stream: globalThis.MediaStream) => {
    stream.getTracks().forEach((t) => t.stop())
    ;(stream as unknown as { release?: (tracks?: boolean) => void }).release?.(true)
  },
}

export type RouteListener = (routes: ReadonlyArray<AudioRoute>, selected: string | undefined) => void

const IOS_ROUTES: ReadonlyArray<AudioRoute> = [
  { id: "SPEAKER_PHONE", kind: "speaker", label: "Speaker" },
  { id: "EARPIECE", kind: "earpiece", label: "Phone" },
]

let listeners: Array<RouteListener> = []
const emit = (routes: ReadonlyArray<AudioRoute>, selected: string | undefined) => listeners.forEach((l) => l(routes, selected))
const onStatus = (e: { availableAudioDeviceList?: string; selectedAudioDevice?: string } | undefined) => {
  if (!e?.availableAudioDeviceList) return
  emit(nativeRoutes(e.availableAudioDeviceList), e.selectedAudioDevice || undefined)
}
if (Platform.OS === "android") DeviceEventEmitter.addListener("onAudioDeviceChanged", onStatus)

export const audioRoute = {
  /** Take the audio for a call: call mode, audio focus, automatic route. */
  start: async () => {
    if (Platform.OS === "android" && Number(Platform.Version) >= 31) {
      try {
        await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT)
      } catch {
        // without it Bluetooth isn't offered; everything else still works
      }
    }
    InCallManager.start({ media: "video" })
    if (Platform.OS === "ios") emit(IOS_ROUTES, "SPEAKER_PHONE")
  },
  /** Give the audio back: normal mode, focus abandoned, Bluetooth SCO off. */
  stop: () => InCallManager.stop(),
  choose: async (id: string) => {
    if (Platform.OS === "ios") {
      InCallManager.setForceSpeakerphoneOn(id === "SPEAKER_PHONE")
      return emit(IOS_ROUTES, id)
    }
    onStatus((await InCallManager.chooseAudioRoute(id)) as Parameters<typeof onStatus>[0])
  },
  subscribe: (l: RouteListener) => {
    listeners = [...listeners, l]
    return () => {
      listeners = listeners.filter((x) => x !== l)
    }
  },
}

/** Native: remote audio plays by itself once the track arrives. */
export const playRemoteAudio = (_stream: globalThis.MediaStream | undefined) => undefined

export function VideoView({ stream, mirror, style }: { stream: globalThis.MediaStream; mirror?: boolean; style?: object }) {
  const url = (stream as unknown as { toURL: () => string }).toURL()
  return createElement(RTCView, { streamURL: url, mirror: mirror ?? false, objectFit: "cover", style })
}
