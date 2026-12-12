/**
 * First launch: three cards (design/onboarding, 1C) saying what the app is
 * for, where puzzles come from, and how to solve with a friend. The controls
 * are taught later, as tips on the first board (Tips.tsx).
 *
 * Swipe or Next; Skip on every card but the last; Android back goes back a
 * card. Reduced motion: no slide animation between cards.
 */
import type { Puzzle } from "@variant-sudoku/core"
import { useEffect, useRef, useState } from "react"
import { BackHandler, Image, Platform, Pressable, ScrollView, Text, useWindowDimensions, View } from "react-native"
import type { ScrollViewInstance } from "react-native"
import { useReducedMotion } from "react-native-reanimated"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { font, radius, type Theme } from "../theme"
import { Button } from "../ui/kit"
import { MiniBoard } from "./MiniBoard"

const ICON = require("../../assets/splash-icon.png")

interface Props {
  readonly theme: Theme
  /** The demo puzzle, drawn as the cards' art. */
  readonly demo: Puzzle
  readonly onDone: () => void
}

export function IntroScreen({ theme, demo, onDone }: Props) {
  const { width, height } = useWindowDimensions()
  const insets = useSafeAreaInsets()
  const reduced = useReducedMotion()
  const scroll = useRef<ScrollViewInstance>(null)
  const [page, setPage] = useState(0)
  const pageW = Math.min(width, 600)
  const artH = Math.min(380, height * 0.45)
  const boardSize = Math.min(artH - 20, pageW - 80, 300)

  const cell = (r: number, c: number) => r * demo.cols + c
  const empty = (() => {
    const givens = new Set(demo.givens.map((g) => g.cell))
    return Array.from({ length: demo.rows * demo.cols }, (_, i) => i).filter((i) => !givens.has(i))
  })()
  // A few digits "you" placed, for the library card's picture: each one fits its row, column and box.
  const placed = (() => {
    const at = new Map(demo.givens.map((g) => [g.cell, Number(g.digit)]))
    const box = (i: number) => Math.floor(Math.floor(i / demo.cols) / 3) * 3 + Math.floor((i % demo.cols) / 3)
    const sees = (a: number, b: number) => Math.floor(a / demo.cols) === Math.floor(b / demo.cols) || a % demo.cols === b % demo.cols || box(a) === box(b)
    const out: Record<number, number> = {}
    for (const i of empty.filter((_, k) => k % 5 === 2).slice(0, 12)) {
      const d = [1, 2, 3, 4, 5, 6, 7, 8, 9].find((d) => ![...at].some(([j, e]) => e === d && sees(i, j)))
      if (d === undefined) continue
      at.set(i, d)
      out[i] = d
    }
    return out
  })()
  const cardBoard = Math.max(96, Math.min(150, artH - 150))

  const cards = [
    {
      title: "Variant sudoku, together",
      body: "Solve puzzles from SudokuPad and f-puzzles on one shared board, with a friend on a call.",
      art: (
        <View style={{ alignItems: "center", gap: 16 }}>
          <Image source={ICON} style={{ width: 120, height: 120 }} accessibilityIgnoresInvertColors />
          <MiniBoard puzzle={demo} theme={theme} size={Math.min(boardSize, 200)} selection={[cell(3, 1), cell(3, 2)]} partnerSelection={[cell(6, 6)]} />
        </View>
      ),
    },
    {
      title: "Bring any puzzle",
      body: "Paste a SudokuPad or f-puzzles link, or share one to Cellmates from any app. Your puzzles wait in the library, just as you left them. Not sure where to look? “Find puzzles” in the library lists good places.",
      art: (
        <View style={{ width: Math.min(pageW - 56, 340), gap: 10 }}>
          <View style={{ height: 48, borderRadius: radius.sm, borderWidth: 1, borderColor: theme.ink, backgroundColor: theme.surface, paddingHorizontal: 12, justifyContent: "center" }}>
            <Text style={{ ...font.body, color: theme.ink }} numberOfLines={1}>⧉ sudokupad.app/…</Text>
          </View>
          <Text style={{ ...font.caption, color: theme.ink3, textAlign: "center" }}>or share a link to Cellmates</Text>
          <View style={{ padding: 10, borderRadius: radius.md, borderWidth: 1, borderColor: theme.line, backgroundColor: theme.surface }}>
            <View style={{ alignSelf: "center", borderRadius: radius.xs, overflow: "hidden" }}>
              <MiniBoard puzzle={demo} theme={theme} size={cardBoard} entered={placed} selection={empty.length > 30 ? [empty[30]!] : []} />
            </View>
            <Text style={{ ...font.body, fontWeight: "700", color: theme.ink, marginTop: 8 }} numberOfLines={1}>{demo.meta.title ?? "A variant sudoku"}</Text>
            <View style={{ height: 4, borderRadius: radius.pill, backgroundColor: theme.line, marginTop: 6, marginBottom: 4 }}>
              <View style={{ height: 4, borderRadius: radius.pill, backgroundColor: theme.ink, width: `${(100 * Object.keys(placed).length) / Math.max(1, empty.length)}%` }} />
            </View>
            <Text style={{ ...font.caption, color: theme.ink2 }}>{Object.keys(placed).length} of {empty.length} · yesterday</Text>
          </View>
        </View>
      ),
    },
    {
      title: "Invite a friend",
      body: "Tap Invite on any puzzle and send the link. You'll see where your friend is looking and the digits they place, and you can talk while you solve.",
      art: (
        <View style={{ alignItems: "center", gap: 12 }}>
          <MiniBoard
            puzzle={demo}
            theme={theme}
            size={boardSize}
            selection={[cell(3, 1)]}
            partnerSelection={[cell(5, 5), cell(5, 6)]}
            partnerEntered={empty.length > 40 ? { [empty[40]!]: 8 } : {}}
          />
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <View style={{ width: 28, height: 28, borderRadius: radius.pill, backgroundColor: theme.me }} />
            <View style={{ width: 28, height: 28, borderRadius: radius.pill, backgroundColor: theme.partner, marginLeft: -12, borderWidth: 2, borderColor: theme.bg }} />
            <Text style={{ ...font.footnote, color: theme.ink2 }}>on a call</Text>
          </View>
        </View>
      ),
    },
  ]
  const last = page === cards.length - 1

  const go = (i: number) => {
    const next = Math.max(0, Math.min(cards.length - 1, i))
    setPage(next)
    scroll.current?.scrollTo({ x: next * pageW, animated: !reduced })
  }

  useEffect(() => {
    if (Platform.OS === "web") return
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (page === 0) return false
      go(page - 1)
      return true
    })
    return () => sub.remove()
    // go is stable enough: it reads page through the closure re-created here
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page])

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg, paddingTop: insets.top, paddingBottom: insets.bottom + 16, alignItems: "center" }}>
      <View style={{ height: 52, alignSelf: "stretch", flexDirection: "row", justifyContent: "flex-end", paddingHorizontal: 8 }}>
        {!last && (
          <Pressable onPress={onDone} style={({ pressed }) => [{ minWidth: 64, height: 48, alignItems: "center", justifyContent: "center", borderRadius: radius.md }, pressed && { backgroundColor: theme.surface2 }]} accessibilityRole="button" accessibilityLabel="Skip the guide">
            <Text style={{ ...font.body, fontWeight: "600", color: theme.ink2 }}>Skip</Text>
          </Pressable>
        )}
      </View>
      <ScrollView
        ref={scroll}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        style={{ width: pageW, flex: 1 }}
        onMomentumScrollEnd={(e) => setPage(Math.round(e.nativeEvent.contentOffset.x / pageW))}
        scrollEventThrottle={16}
      >
        {cards.map((c, i) => (
          <View key={i} style={{ width: pageW }} accessibilityElementsHidden={i !== page} importantForAccessibility={i === page ? "auto" : "no-hide-descendants"}>
            <View style={{ height: artH, alignItems: "center", justifyContent: "center" }}>{c.art}</View>
            <View style={{ paddingHorizontal: 28, paddingTop: 8 }}>
              <Text style={{ ...font.h1, color: theme.ink, letterSpacing: -0.2 }} accessibilityRole="header">
                {c.title}
              </Text>
              <Text style={{ ...font.bodyL, lineHeight: 24, color: theme.ink2, marginTop: 10 }}>{c.body}</Text>
            </View>
          </View>
        ))}
      </ScrollView>
      <View style={{ width: pageW, paddingHorizontal: 20, gap: 18 }}>
        <View style={{ flexDirection: "row", gap: 6, justifyContent: "center" }} accessibilityLabel={`Card ${page + 1} of ${cards.length}`}>
          {cards.map((_, i) => (
            <View key={i} style={{ width: i === page ? 20 : 6, height: 6, borderRadius: radius.pill, backgroundColor: i === page ? theme.ink : theme.line }} />
          ))}
        </View>
        <Button theme={theme} label={last ? "Start solving" : "Next"} onPress={() => (last ? onDone() : go(page + 1))} />
      </View>
    </View>
  )
}
