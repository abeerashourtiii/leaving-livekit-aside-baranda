import { ReactNode } from "react";
import { View, Text, Pressable, StyleSheet, ActivityIndicator } from "react-native";
import { useThemeColors, ThemeColors } from "../../lib/hooks/useThemeColors";
import { AnalyticsRange, RANGE_OPTIONS } from "../../lib/hooks/useAdminAnalytics";
import { pctChange, fmtNum, fmtPct, shortLabel } from "../../lib/analyticsFormat";

// ↔ مكوّنات لوحة القيادة (RTL): شريط الفترة، بطاقة مؤشر مع نسبة التغيير ↑/↓، بطاقة قسم قابلة للطى بحالتى التحميل/الخطأ، قوائم أعمدة أفقية،
//   أعمدة مزدوجة (طلب/عرض)، أعمدة متراكبة (إيراد حسب المصدر)، ومسار تحويل. تُكمّل SimpleBarChart/SimpleDonutChart ولا تستبدلهما.

export function RangeBar({ value, onChange }: { value: AnalyticsRange; onChange: (r: AnalyticsRange) => void }) {
  const c = useThemeColors();
  const s = createStyles(c);
  return (
    <View style={s.rangeRow}>
      {RANGE_OPTIONS.map((o) => (
        <Pressable key={o.key} style={[s.chip, value === o.key && s.chipActive]} onPress={() => onChange(o.key)} accessibilityRole="button" accessibilityState={{ selected: value === o.key }}>
          <Text style={[s.chipText, value === o.key && s.chipTextActive]}>{o.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

export function Delta({ cur, prev, invert }: { cur: number | null | undefined; prev: number | null | undefined; invert?: boolean }) {
  const p = pctChange(cur, prev);
  if (p === null) return null;
  const up = p > 0;
  const good = invert ? !up : up;
  const color = p === 0 ? "#9CA3AF" : good ? "#16a34a" : "#dc2626";
  return <Text style={{ fontSize: 11, fontWeight: "800", color, marginTop: 2 }}>{p === 0 ? "—" : `${up ? "↑" : "↓"} ${Math.abs(p).toLocaleString("ar-EG")}٪`}</Text>;
}

export function Kpi({ label, value, cur, prev, hint, invert, tone }: {
  label: string; value: string; cur?: number | null; prev?: number | null; hint?: string; invert?: boolean; tone?: string;
}) {
  const c = useThemeColors();
  const s = createStyles(c);
  return (
    <View style={s.kpi}>
      <Text style={s.kpiLabel} numberOfLines={2}>{label}</Text>
      <Text style={[s.kpiValue, tone ? { color: tone } : null]} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
      {cur !== undefined && prev !== undefined && <Delta cur={cur} prev={prev} invert={invert} />}
      {!!hint && <Text style={s.kpiHint}>{hint}</Text>}
    </View>
  );
}

export function KpiGrid({ children }: { children: ReactNode }) {
  return <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>{children}</View>;
}

export function SectionCard({ title, subtitle, open, onToggle, loading, error, onRetry, children }: {
  title: string; subtitle?: string; open: boolean; onToggle: () => void; loading?: boolean; error?: string | null; onRetry?: () => void; children?: ReactNode;
}) {
  const c = useThemeColors();
  const s = createStyles(c);
  return (
    <View style={s.section}>
      <Pressable style={s.sectionHead} onPress={onToggle} accessibilityRole="button" accessibilityState={{ expanded: open }}>
        <View style={{ flex: 1 }}>
          <Text style={s.sectionTitle}>{title}</Text>
          {!!subtitle && <Text style={s.sectionSub}>{subtitle}</Text>}
        </View>
        <Text style={s.chev}>{open ? "▲" : "▼"}</Text>
      </Pressable>
      {open && (
        <View style={{ gap: 14, marginTop: 12 }}>
          {loading ? <ActivityIndicator style={{ marginVertical: 20 }} /> : error ? (
            <View style={{ alignItems: "center", gap: 8, paddingVertical: 10 }}>
              <Text style={{ color: "#dc2626", fontWeight: "800", fontSize: 12, textAlign: "center" }}>{error}</Text>
              {!!onRetry && (
                <Pressable style={s.retry} onPress={onRetry}><Text style={{ color: "#6366f1", fontWeight: "900", fontSize: 12 }}>إعادة المحاولة</Text></Pressable>
              )}
            </View>
          ) : children}
        </View>
      )}
    </View>
  );
}

export function SubTitle({ children }: { children: ReactNode }) {
  const c = useThemeColors();
  return <Text style={{ fontSize: 12.5, fontWeight: "900", color: c.text, marginBottom: 8 }}>{children}</Text>;
}

export function Note({ children }: { children: ReactNode }) {
  const c = useThemeColors();
  return <Text style={{ fontSize: 10.5, color: c.textSubtle, lineHeight: 16 }}>{children}</Text>;
}

// قائمة أعمدة أفقية: كل صف (الاسم + شريط بالنسبة لأكبر قيمة + القيمة).
export function HBarList({ items, color = "#6366f1", empty = "لا توجد بيانات فى هذه الفترة" }: {
  items: { label: string; value: number; sub?: string }[]; color?: string; empty?: string;
}) {
  const c = useThemeColors();
  const s = createStyles(c);
  const max = Math.max(...items.map((i) => i.value), 1);
  if (!items.length) return <Text style={s.empty}>{empty}</Text>;
  return (
    <View style={{ gap: 9 }}>
      {items.map((it, i) => (
        <View key={`${it.label}-${i}`}>
          <View style={s.hbarTop}>
            <Text style={s.hbarLabel} numberOfLines={1}>{it.label}</Text>
            <Text style={s.hbarValue}>{fmtNum(it.value)}</Text>
          </View>
          <View style={s.track}><View style={[s.fill, { width: `${Math.max((it.value / max) * 100, it.value > 0 ? 3 : 0)}%`, backgroundColor: color }]} /></View>
          {!!it.sub && <Text style={s.hbarSub}>{it.sub}</Text>}
        </View>
      ))}
    </View>
  );
}

// أعمدة مزدوجة لكل صف (مثل الطلب مقابل العرض).
export function PairBars({ items, aLabel, bLabel, aColor = "#f59e0b", bColor = "#6366f1" }: {
  items: { label: string; a: number; b: number; sub?: string }[]; aLabel: string; bLabel: string; aColor?: string; bColor?: string;
}) {
  const c = useThemeColors();
  const s = createStyles(c);
  const max = Math.max(...items.flatMap((i) => [i.a, i.b]), 1);
  if (!items.length) return <Text style={s.empty}>لا توجد بيانات فى هذه الفترة</Text>;
  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: "row", gap: 14 }}>
        <Legend color={aColor} label={aLabel} />
        <Legend color={bColor} label={bLabel} />
      </View>
      {items.map((it, i) => (
        <View key={`${it.label}-${i}`} style={{ gap: 3 }}>
          <Text style={s.hbarLabel} numberOfLines={1}>{it.label}</Text>
          <View style={s.pairRow}><View style={[s.fillThin, { width: `${Math.max((it.a / max) * 100, it.a > 0 ? 3 : 0)}%`, backgroundColor: aColor }]} /><Text style={s.pairVal}>{fmtNum(it.a)}</Text></View>
          <View style={s.pairRow}><View style={[s.fillThin, { width: `${Math.max((it.b / max) * 100, it.b > 0 ? 3 : 0)}%`, backgroundColor: bColor }]} /><Text style={s.pairVal}>{fmtNum(it.b)}</Text></View>
          {!!it.sub && <Text style={s.hbarSub}>{it.sub}</Text>}
        </View>
      ))}
    </View>
  );
}

export function Legend({ color, label }: { color: string; label: string }) {
  const c = useThemeColors();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
      <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: color }} />
      <Text style={{ fontSize: 11, color: c.textMuted, fontWeight: "700" }}>{label}</Text>
    </View>
  );
}

// أعمدة متراكبة عبر الزمن (إيراد حسب المصدر).
export function StackedColumns({ data, keys, colors, labels }: {
  data: ({ label: string } & Record<string, number | string>)[]; keys: string[]; colors: Record<string, string>; labels: Record<string, string>;
}) {
  const c = useThemeColors();
  const s = createStyles(c);
  const totals = data.map((d) => keys.reduce((a, k) => a + (Number(d[k]) || 0), 0));
  const max = Math.max(...totals, 1);
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
        {keys.map((k) => <Legend key={k} color={colors[k]} label={labels[k]} />)}
      </View>
      <View style={s.stackRow}>
        {data.map((d, i) => (
          <View key={d.label} style={s.stackCol}>
            <View style={{ height: `${(totals[i] / max) * 100}%`, minHeight: totals[i] > 0 ? 3 : 0, borderRadius: 4, overflow: "hidden", justifyContent: "flex-end" }}>
              {keys.map((k) => {
                const v = Number(d[k]) || 0;
                return v > 0 ? <View key={k} style={{ flex: v, backgroundColor: colors[k] }} /> : null;
              })}
            </View>
          </View>
        ))}
      </View>
      <View style={s.labelsRow}>
        {data.map((d, i) => (i % Math.ceil(data.length / 8) === 0 ? <Text key={d.label} style={s.axis} numberOfLines={1}>{shortLabel(d.label)}</Text> : <Text key={d.label} style={s.axis}> </Text>))}
      </View>
    </View>
  );
}

// مسار التحويل: كل خطوة بنسبتها من الخطوة الأولى.
export function FunnelBars({ steps }: { steps: { label: string; value: number }[] }) {
  const c = useThemeColors();
  const s = createStyles(c);
  const first = Math.max(steps[0]?.value ?? 0, 1);
  const colors = ["#6366f1", "#8b5cf6", "#25d366", "#f59e0b"];
  return (
    <View style={{ gap: 9 }}>
      {steps.map((st, i) => (
        <View key={st.label}>
          <View style={s.hbarTop}>
            <Text style={s.hbarLabel}>{st.label}</Text>
            <Text style={s.hbarValue}>{fmtNum(st.value)}{i > 0 ? `  (${fmtPct((st.value / first) * 100)})` : ""}</Text>
          </View>
          <View style={s.track}><View style={[s.fill, { width: `${Math.max((st.value / first) * 100, st.value > 0 ? 3 : 0)}%`, backgroundColor: colors[i % colors.length] }]} /></View>
        </View>
      ))}
    </View>
  );
}

// صفوف بسيطة (عنوان + تفصيل + قيمة جانبية).
export function RowList({ rows, empty = "لا توجد بيانات" }: { rows: { title: string; sub?: string; right?: string }[]; empty?: string }) {
  const c = useThemeColors();
  const s = createStyles(c);
  if (!rows.length) return <Text style={s.empty}>{empty}</Text>;
  return (
    <View>
      {rows.map((r, i) => (
        <View key={`${r.title}-${i}`} style={s.listRow}>
          <View style={s.rank}><Text style={s.rankText}>{(i + 1).toLocaleString("ar-EG")}</Text></View>
          <View style={{ flex: 1 }}>
            <Text style={s.rowTitle} numberOfLines={2}>{r.title}</Text>
            {!!r.sub && <Text style={s.hbarSub}>{r.sub}</Text>}
          </View>
          {!!r.right && <Text style={s.rowRight}>{r.right}</Text>}
        </View>
      ))}
    </View>
  );
}

function createStyles(c: ThemeColors) {
  return StyleSheet.create({
    rangeRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
    chip: { paddingVertical: 8, paddingHorizontal: 14, borderRadius: 999, backgroundColor: c.card, borderWidth: 1, borderColor: c.border },
    chipActive: { backgroundColor: "#6366f1", borderColor: "#6366f1" },
    chipText: { fontSize: 12, fontWeight: "800", color: c.textMuted },
    chipTextActive: { color: "white" },
    kpi: { flexGrow: 1, flexBasis: "46%", minWidth: 130, backgroundColor: c.card, borderRadius: 14, padding: 12, borderWidth: 1, borderColor: c.border },
    kpiLabel: { fontSize: 11, color: c.textSubtle, fontWeight: "700", marginBottom: 4 },
    kpiValue: { fontSize: 19, fontWeight: "900", color: c.text },
    kpiHint: { fontSize: 10, color: c.textSubtle, marginTop: 3 },
    section: { backgroundColor: c.card, borderRadius: 16, padding: 14, borderWidth: 1, borderColor: c.border },
    sectionHead: { flexDirection: "row", alignItems: "center", gap: 10 },
    sectionTitle: { fontSize: 14.5, fontWeight: "900", color: c.text },
    sectionSub: { fontSize: 10.5, color: c.textSubtle, marginTop: 2 },
    chev: { fontSize: 12, color: c.textSubtle },
    retry: { paddingVertical: 7, paddingHorizontal: 16, borderRadius: 999, backgroundColor: c.isDark ? "rgba(99,102,241,0.18)" : "#eef2ff" },
    empty: { fontSize: 12, color: c.textSubtle, textAlign: "center", paddingVertical: 8 },
    hbarTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 4 },
    hbarLabel: { flex: 1, fontSize: 12, fontWeight: "800", color: c.textMuted },
    hbarValue: { fontSize: 12, fontWeight: "900", color: c.text },
    hbarSub: { fontSize: 10, color: c.textSubtle, marginTop: 2 },
    track: { height: 8, borderRadius: 999, backgroundColor: c.surface, overflow: "hidden" },
    fill: { height: "100%", borderRadius: 999 },
    fillThin: { height: 7, borderRadius: 999 },
    pairRow: { flexDirection: "row", alignItems: "center", gap: 8 },
    pairVal: { fontSize: 10.5, fontWeight: "800", color: c.textMuted },
    stackRow: { flexDirection: "row", alignItems: "flex-end", gap: 4, height: 140, borderBottomWidth: 1, borderBottomColor: c.border, paddingBottom: 4 },
    stackCol: { flex: 1, height: "100%", justifyContent: "flex-end" },
    labelsRow: { flexDirection: "row", gap: 4 },
    axis: { flex: 1, textAlign: "center", fontSize: 9, color: c.textSubtle, fontWeight: "700" },
    listRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: c.border },
    rank: { width: 22, height: 22, borderRadius: 11, backgroundColor: c.surface, alignItems: "center", justifyContent: "center" },
    rankText: { fontSize: 10.5, fontWeight: "900", color: c.textMuted },
    rowTitle: { fontSize: 12, fontWeight: "800", color: c.textMuted },
    rowRight: { fontSize: 11.5, fontWeight: "900", color: c.text },
  });
}
