import { LoadSkiaWeb } from "@shopify/react-native-skia/lib/module/web"
import { registerRootComponent } from "expo"

// CanvasKit (public/canvaskit.wasm, copied by `pnpm web:setup`) must load
// before any Skia code runs, so the app module is imported afterwards.
void LoadSkiaWeb({ locateFile: (file: string) => `/${file}` }).then(async () => {
  const { default: App } = await import("./App")
  registerRootComponent(App)
})
