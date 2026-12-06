/** A QR code drawn with Skia (qrcode computes the modules). */
import { Canvas, Rect } from "@shopify/react-native-skia"
import QRCode from "qrcode"
import { useMemo } from "react"

export function Qr({ text, size, dark, light }: { text: string; size: number; dark: string; light: string }) {
  const modules = useMemo(() => QRCode.create(text, { errorCorrectionLevel: "M" }).modules, [text])
  const n = modules.size
  const quiet = 2
  const unit = size / (n + quiet * 2)
  const cells = []
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (modules.get(r, c)) cells.push(<Rect key={`${r}-${c}`} x={(c + quiet) * unit} y={(r + quiet) * unit} width={unit + 0.3} height={unit + 0.3} color={dark} />)
    }
  }
  return (
    <Canvas style={{ width: size, height: size }}>
      <Rect x={0} y={0} width={size} height={size} color={light} />
      {cells}
    </Canvas>
  )
}
