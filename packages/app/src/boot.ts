// Polyfills first: module imports run in order, before App's module graph.
import "./polyfills"
import { registerRootComponent } from "expo"
import App from "./App"

registerRootComponent(App)
