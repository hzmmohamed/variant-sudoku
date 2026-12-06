import { StatusBar } from "expo-status-bar"
import { Text, useColorScheme, useWindowDimensions, View } from "react-native"
import { GestureHandlerRootView } from "react-native-gesture-handler"
import { Board } from "./Board"
import { thermalDrift } from "./puzzles/thermalDrift"
import { dark, light } from "./theme"
import { Tools } from "./Tools"
import { useSolve } from "./useSolve"

export default function App() {
  const theme = useColorScheme() === "dark" ? dark : light
  const { width, height } = useWindowDimensions()
  const solve = useSolve(thermalDrift)
  const tablet = width >= 700
  // Phone: board full width above the tools. Tablet: board left, tools right.
  const boardSize = Math.floor(tablet ? Math.min(height - 120, width * 0.58) : Math.min(width - 16, 520))
  const { meta } = solve.puzzle

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: theme.bg }}>
      <StatusBar style={theme === dark ? "light" : "dark"} />
      <View style={{ flex: 1, paddingTop: 36, paddingHorizontal: 8, maxWidth: tablet ? undefined : 560, width: "100%", alignSelf: "center" }}>
        <View style={{ height: 52, justifyContent: "center", paddingHorizontal: 8 }}>
          <Text style={{ fontSize: 16, fontWeight: "700", color: theme.ink }} numberOfLines={1}>
            {meta.title ?? "Untitled"}
          </Text>
          <Text style={{ fontSize: 12, color: theme.ink2 }} numberOfLines={1}>
            {meta.author ? `by ${meta.author}` : meta.origin}
          </Text>
        </View>
        <View style={{ flexDirection: tablet ? "row" : "column", gap: 16, alignItems: tablet ? "flex-start" : "center" }}>
          <Board solve={solve} theme={theme} size={boardSize} />
          <View style={{ flex: tablet ? 1 : undefined, alignSelf: "stretch", paddingHorizontal: 4 }}>
            <Tools solve={solve} theme={theme} />
          </View>
        </View>
      </View>
    </GestureHandlerRootView>
  )
}
