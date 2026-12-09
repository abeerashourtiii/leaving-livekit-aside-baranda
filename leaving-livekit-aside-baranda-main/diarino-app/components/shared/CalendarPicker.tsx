import { useMemo, useState } from "react";
import { View, Text, Pressable, StyleSheet } from "react-native";
import { useThemeColors } from "../../lib/hooks/useThemeColors";
import { rowStartingAt } from "../../lib/rtl";

// ↔ تقويم اختيار تاريخ البدء (Calendar Date Picker) — مكوّن RN خالص يعمل على أندرويد/آيفون/APK/الويب بلا مكتبات:
//   شهر واحد بتنقّل سابق/تالى، الأسبوع يبدأ السبت (مصر)، الأيام خارج [min, max] معطّلة، الضغط على اليوم المختار يلغى الاختيار (null) لو allowClear.
//   كل التواريخ نصوص YYYY-MM-DD (تُقارن كنص). rtl يحدد اتجاه الصفوف (العربية: السبت عند أقصى اليمين).
const pad = (n: number) => String(n).padStart(2, "0");
const ymd = (y: number, m0: number, d: number) => `${y}-${pad(m0 + 1)}-${pad(d)}`;

export function CalendarPicker({
  value, min, max, onChange, locale, rtl, allowClear = false, accent = "#22A652",
}: {
  value: string | null; min: string; max: string; onChange: (v: string | null) => void;
  locale: string; rtl: boolean; allowClear?: boolean; accent?: string;
}) {
  const colors = useThemeColors();
  const start = value && value >= min && value <= max ? value : min;
  const [view, setView] = useState<{ y: number; m: number }>({ y: Number(start.slice(0, 4)), m: Number(start.slice(5, 7)) - 1 });
  const minM = Number(min.slice(0, 4)) * 12 + Number(min.slice(5, 7)) - 1;
  const maxM = Number(max.slice(0, 4)) * 12 + Number(max.slice(5, 7)) - 1;
  const curM = view.y * 12 + view.m;
  const rowDir = rtl ? rowStartingAt("right") : rowStartingAt("left");

  const { title, weekdays, weeks } = useMemo(() => {
    const fmtMonth = new Intl.DateTimeFormat(locale, { month: "long", year: "numeric", timeZone: "UTC" });
    const fmtDay = new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: "UTC" });
    const title = fmtMonth.format(new Date(Date.UTC(view.y, view.m, 1)));
    // 2024-01-06 = سبت → أسماء الأسبوع من السبت للجمعة
    const weekdays = Array.from({ length: 7 }, (_, i) => fmtDay.format(new Date(Date.UTC(2024, 0, 6 + i))));
    const firstDow = new Date(Date.UTC(view.y, view.m, 1)).getUTCDay(); // 0=أحد … 6=سبت
    const offset = (firstDow - 6 + 7) % 7;
    const daysInMonth = new Date(Date.UTC(view.y, view.m + 1, 0)).getUTCDate();
    const cells: (number | null)[] = [...Array(offset).fill(null), ...Array.from({ length: daysInMonth }, (_, i) => i + 1)];
    while (cells.length % 7 !== 0) cells.push(null);
    const weeks: (number | null)[][] = [];
    for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
    return { title, weekdays, weeks };
  }, [view.y, view.m, locale]);

  const go = (delta: number) => {
    const n = curM + delta;
    if (n < minM || n > maxM) return;
    setView({ y: Math.floor(n / 12), m: n % 12 });
  };

  return (
    <View style={[styles.wrap, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <View style={[styles.head, { flexDirection: rowDir }]}>
        <Pressable onPress={() => go(-1)} disabled={curM <= minM} hitSlop={8} accessibilityRole="button" accessibilityLabel="prev" style={[styles.nav, curM <= minM && { opacity: 0.3 }]}>
          <Text style={[styles.navText, { color: colors.text }]}>{rtl ? "›" : "‹"}</Text>
        </Pressable>
        <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
        <Pressable onPress={() => go(1)} disabled={curM >= maxM} hitSlop={8} accessibilityRole="button" accessibilityLabel="next" style={[styles.nav, curM >= maxM && { opacity: 0.3 }]}>
          <Text style={[styles.navText, { color: colors.text }]}>{rtl ? "‹" : "›"}</Text>
        </Pressable>
      </View>
      <View style={{ flexDirection: rowDir }}>
        {weekdays.map((w, i) => (<Text key={i} style={[styles.wd, { color: colors.textSubtle }]} numberOfLines={1}>{w}</Text>))}
      </View>
      {weeks.map((wk, wi) => (
        <View key={wi} style={{ flexDirection: rowDir }}>
          {wk.map((d, di) => {
            if (d == null) return <View key={di} style={styles.cell} />;
            const key = ymd(view.y, view.m, d);
            const disabled = key < min || key > max;
            const on = key === value;
            return (
              <Pressable
                key={di}
                style={styles.cell}
                disabled={disabled}
                onPress={() => onChange(on && allowClear ? null : key)}
                accessibilityRole="button"
                accessibilityState={{ selected: on, disabled }}
              >
                <View style={[styles.day, on && { backgroundColor: accent }, key === min && !on && { borderWidth: 1.5, borderColor: accent }]}>
                  <Text style={[styles.dayText, { color: on ? "#fff" : disabled ? colors.textSubtle : colors.text }, disabled && { opacity: 0.45 }]}>{d}</Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { borderWidth: 1, borderRadius: 14, padding: 10, gap: 4 },
  head: { alignItems: "center", justifyContent: "space-between", marginBottom: 4 },
  title: { fontSize: 14.5, fontWeight: "900" },
  nav: { width: 36, height: 32, alignItems: "center", justifyContent: "center", borderRadius: 10 },
  navText: { fontSize: 24, fontWeight: "900", lineHeight: 26 },
  wd: { width: `${100 / 7}%`, textAlign: "center", fontSize: 11, fontWeight: "800" },
  cell: { width: `${100 / 7}%`, height: 40, alignItems: "center", justifyContent: "center" },
  day: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center" },
  dayText: { fontSize: 13.5, fontWeight: "800" },
});
