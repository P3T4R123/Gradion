import { useEffect, useRef, useState } from "react";
import { Modal, Platform, Pressable, SafeAreaView, ScrollView, StyleSheet, Text, View } from "react-native";
import { colors, radius, spacing } from "../theme";
import { formatWorkDuration, getWorkDuration } from "../lib/work-time";
import { PrimaryButton } from "./components";

const ROW_HEIGHT = 48;
const pad = (value: number) => String(value).padStart(2, "0");
type Range = { start: string; end: string };

function Wheel({ label, value, count, onChange }: { label: string; value: number; count: number; onChange: (value: number) => void }) {
  const scrollRef = useRef<ScrollView>(null);
  const currentRef = useRef(value);
  const [visibleValue, setVisibleValue] = useState(value);
  const gestureRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  useEffect(() => {
    const node = Platform.OS === "web" ? scrollRef.current?.getScrollableNode() : null;
    const startGesture = () => { gestureRef.current = true; };
    node?.addEventListener?.("wheel", startGesture, { passive: true });
    return () => { node?.removeEventListener?.("wheel", startGesture); if (timerRef.current) clearTimeout(timerRef.current); };
  }, []);
  useEffect(() => {
    if (currentRef.current !== value) {
      gestureRef.current = false;
      currentRef.current = value;
      setVisibleValue(value);
      scrollRef.current?.scrollTo({ y: value * ROW_HEIGHT, animated: false });
    }
  }, [value]);

  function commit(next: number) {
    const clamped = Math.max(0, Math.min(count - 1, next));
    currentRef.current = clamped;
    setVisibleValue(clamped);
    onChangeRef.current(clamped);
  }
  function select(next: number) {
    gestureRef.current = false;
    if (timerRef.current) clearTimeout(timerRef.current);
    const clamped = Math.max(0, Math.min(count - 1, next));
    commit(clamped);
    scrollRef.current?.scrollTo({ y: clamped * ROW_HEIGHT, animated: false });
  }

  return <View style={styles.column}>
    <Text style={styles.wheelLabel}>{label}</Text>
    <View style={styles.wheelFrame} accessible accessibilityRole="adjustable" accessibilityLabel={label} accessibilityValue={{ min: 0, max: count - 1, now: value, text: pad(value) }} accessibilityActions={[{ name: "increment" }, { name: "decrement" }]} onAccessibilityAction={(event) => select(value + (event.nativeEvent.actionName === "increment" ? 1 : -1))}>
      <View pointerEvents="none" style={styles.selection} />
      <ScrollView ref={scrollRef} nestedScrollEnabled showsVerticalScrollIndicator={false} snapToInterval={ROW_HEIGHT} decelerationRate="fast" contentContainerStyle={styles.wheelContent} onLayout={() => scrollRef.current?.scrollTo({ y: currentRef.current * ROW_HEIGHT, animated: false })} onTouchStart={() => { gestureRef.current = true; }} onScrollBeginDrag={() => { gestureRef.current = true; }} onScrollEndDrag={(event) => commit(Math.round(event.nativeEvent.contentOffset.y / ROW_HEIGHT))} onMomentumScrollEnd={(event) => { gestureRef.current = false; if (timerRef.current) clearTimeout(timerRef.current); commit(Math.round(event.nativeEvent.contentOffset.y / ROW_HEIGHT)); }} scrollEventThrottle={16} onScroll={(event) => {
        const next = Math.max(0, Math.min(count - 1, Math.round(event.nativeEvent.contentOffset.y / ROW_HEIGHT)));
        setVisibleValue(next);
        if (gestureRef.current) {
          if (timerRef.current) clearTimeout(timerRef.current);
          timerRef.current = setTimeout(() => { gestureRef.current = false; commit(next); }, 150);
        }
      }}>
        {Array.from({ length: count }, (_, index) => <Pressable key={index} accessible={false} onPress={() => select(index)} style={styles.wheelItem}><Text style={[styles.wheelNumber, { opacity: Math.max(.15, 1 - Math.abs(index - visibleValue) * .3) }, index === visibleValue ? styles.selectedNumber : null]}>{pad(index)}</Text></Pressable>)}
      </ScrollView>
    </View>
  </View>;
}

export function WorkTimePicker({ start, end, disabled, onChange }: { start: string; end: string; disabled?: boolean; onChange: (range: Range) => void }) {
  const [target, setTarget] = useState<"start" | "end">("start");
  const [draft, setDraft] = useState<Range>({ start, end });
  const [open, setOpen] = useState(false);
  const duration = getWorkDuration(start, end);
  const draftDuration = getWorkDuration(draft.start, draft.end);
  const time = draft[target];
  const hour = Number(time.slice(0, 2));
  const minute = Number(time.slice(3));
  function update(next: string) { setDraft((previous) => ({ ...previous, [target]: next })); }
  function show(part: "start" | "end") { setDraft({ start, end }); setTarget(part); setOpen(true); }

  return <View style={styles.range}>
    <Text style={styles.fieldLabel}>Working hours</Text>
    <View style={styles.fields}>
      {(["start", "end"] as const).map((part) => <Pressable key={part} accessibilityRole="button" accessibilityLabel={`${part === "start" ? "Start of work" : "End of work"}: ${part === "start" ? start : end}`} disabled={disabled} onPress={() => show(part)} style={styles.timeField}>
        <View style={styles.labelRow}><View style={[styles.dot, part === "end" ? styles.endDot : null]} /><Text style={styles.mutedLabel}>{part === "start" ? "Start of work" : "End of work"}</Text></View>
        <Text style={styles.timeValue}>{part === "start" ? start : end}</Text>
      </Pressable>)}
    </View>
    <View style={styles.summary}><Text style={styles.mutedLabel}>Total work{duration?.overnight ? " · the next day" : ""}</Text><Text style={styles.total}>{duration ? formatWorkDuration(duration.minutes) : "Choose an ending"}</Text></View>
    {open ? <Modal visible transparent animationType="slide" onRequestClose={() => setOpen(false)}>
      <View style={styles.overlay}>
        <Pressable style={StyleSheet.absoluteFill} accessibilityRole="button" accessibilityLabel="Close the time picker" onPress={() => setOpen(false)} />
        <SafeAreaView style={styles.sheet} accessibilityViewIsModal>
          <ScrollView bounces={false} contentContainerStyle={styles.sheetContent}>
            <View style={styles.handle} />
            <View style={styles.header}><View><Text style={styles.eyebrow}>WORKING HOURS · 24 H</Text><Text style={styles.title}>Choose a time</Text></View><Pressable accessibilityRole="button" accessibilityLabel="Close the time picker" style={styles.close} onPress={() => setOpen(false)}><Text style={styles.closeText}>×</Text></Pressable></View>
            <View style={styles.fields}>{(["start", "end"] as const).map((part) => <Pressable key={part} accessibilityRole="button" accessibilityState={{ selected: target === part }} onPress={() => setTarget(part)} style={[styles.tab, target === part ? styles.activeTab : null]}><Text style={styles.mutedLabel}>{part === "start" ? "Start of work" : "End of work"}</Text><Text style={styles.tabTime}>{draft[part]}</Text></Pressable>)}</View>
            <View key={target} style={styles.wheels}><Wheel label="Hour" value={hour} count={24} onChange={(next) => update(`${pad(next)}:${pad(minute)}`)} /><Text style={styles.colon}>:</Text><Wheel label="Minute" value={minute} count={60} onChange={(next) => update(`${pad(hour)}:${pad(next)}`)} /></View>
            <View style={styles.shortcuts}>{[0, 15, 30, 45].map((next) => <Pressable key={next} accessibilityRole="button" accessibilityLabel={`${next} minuta`} accessibilityState={{ selected: minute === next }} style={[styles.shortcut, minute === next ? styles.activeTab : null]} onPress={() => update(`${pad(hour)}:${pad(next)}`)}><Text style={styles.shortcutText}>{pad(next)}</Text></Pressable>)}</View>
            <View style={styles.duration}><Text style={styles.total}>{draftDuration ? formatWorkDuration(draftDuration.minutes) : "The beginning and the end must be different"}</Text>{draftDuration?.overnight ? <Text style={styles.overnight}>End next day</Text> : null}</View>
            <PrimaryButton label="Confirm time" disabled={!draftDuration} onPress={() => { onChange(draft); setOpen(false); }} />
          </ScrollView>
        </SafeAreaView>
      </View>
    </Modal> : null}
  </View>;
}

const styles = StyleSheet.create({
  range: { gap: 10 }, fieldLabel: { color: colors.textStrong, fontSize: 14, fontWeight: "600" },
  fields: { flexDirection: "row", gap: 10 }, timeField: { flex: 1, padding: 14, gap: 8, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, backgroundColor: colors.surface },
  labelRow: { flexDirection: "row", alignItems: "center", gap: 6 }, dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.success }, endDot: { backgroundColor: colors.accentSoft },
  mutedLabel: { fontSize: 12, color: colors.textMuted }, timeValue: { fontSize: 30, fontWeight: "600", color: colors.textStrong, fontVariant: ["tabular-nums"] },
  summary: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 }, total: { color: colors.textStrong, fontSize: 14, fontWeight: "600" },
  overlay: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(16, 22, 20, .48)" }, sheet: { width: "100%", maxWidth: 480, alignSelf: "center", maxHeight: "94%", backgroundColor: colors.surface, borderTopLeftRadius: 20, borderTopRightRadius: 20, overflow: "hidden" },
  sheetContent: { padding: spacing.lg, paddingTop: 10, gap: 20 }, handle: { width: 36, height: 4, backgroundColor: colors.border, borderRadius: 2, alignSelf: "center" },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" }, eyebrow: { fontSize: 10, letterSpacing: 1.2, fontWeight: "600", color: colors.textMuted, marginBottom: 4 }, title: { fontSize: 20, fontWeight: "600", color: colors.textStrong },
  close: { width: 44, height: 44, alignItems: "center", justifyContent: "center", backgroundColor: colors.input, borderRadius: radius.md }, closeText: { fontSize: 28, color: colors.textMuted },
  tab: { flex: 1, padding: 14, gap: 4, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.input, borderRadius: radius.md }, activeTab: { backgroundColor: colors.accentTint, borderColor: colors.accentSoft }, tabTime: { fontSize: 27, fontWeight: "600", color: colors.textStrong, fontVariant: ["tabular-nums"] },
  wheels: { flexDirection: "row", alignItems: "center", alignSelf: "center", width: "100%", maxWidth: 300, gap: 12 }, column: { flex: 1 }, wheelLabel: { textAlign: "center", fontSize: 11, color: colors.textMuted, marginBottom: 8 },
  wheelFrame: { height: 240, overflow: "hidden", borderRadius: radius.sm }, wheelContent: { paddingVertical: 96 }, selection: { position: "absolute", top: 96, left: 0, right: 0, height: 48, backgroundColor: colors.input, borderColor: colors.border, borderTopWidth: 1, borderBottomWidth: 1, borderRadius: radius.sm },
  wheelItem: { height: ROW_HEIGHT, justifyContent: "center", alignItems: "center" }, wheelNumber: { fontSize: 27, color: colors.textMuted, fontVariant: ["tabular-nums"] }, selectedNumber: { color: colors.textStrong, fontWeight: "700" }, colon: { paddingTop: 20, fontSize: 28, color: colors.textMuted },
  shortcuts: { flexDirection: "row", justifyContent: "center", gap: 8 }, shortcut: { minWidth: 48, minHeight: 44, alignItems: "center", justifyContent: "center", borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border }, shortcutText: { color: colors.textStrong, fontSize: 14, fontWeight: "600" },
  duration: { padding: 14, gap: 4, alignItems: "center", backgroundColor: colors.input, borderRadius: radius.sm }, overnight: { fontSize: 11, color: colors.warning },
});
