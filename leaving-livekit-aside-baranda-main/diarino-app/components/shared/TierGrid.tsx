import { Children, createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { View, type LayoutChangeEvent } from "react-native";
import { rowStartingAt } from "../../lib/rtl";

// ↔ شبكة الباقات الموحّدة (2 + 1) لباقات الإعلانات وباقات الشركات — كل الصفحات التى تعرض الباقات تستخدمها:
//   الصف الأول: برو (يمين) + سوبر (يسار) بنصف العرض لكلٍّ منهما، والصف الثانى: إيليت بنفس عرض الكارت (نصف العرض) على اليمين تحت برو.
//   تخطيط فقط (flex) بلا أى عرض ثابت، فيعمل بنفس الشكل على أندرويد/آيفون/APK/الويب. لا يمس الأسعار ولا المزايا ولا المنطق.
//   توحيد الارتفاع: كل كارت يقيس ارتفاع محتواه الطبيعى (TierCardShell) والشبكة تطبّق أكبر ارتفاع على الكروت الثلاثة فتتطابق تمامًا.
const GRID_GAP = 10;
const BODY_FOOTER_GAP = 8;

type Ctx = { minInner: number; report: (key: string, h: number) => void };
const TierGridContext = createContext<Ctx>({ minInner: 0, report: () => {} });

export function TierGrid({ children, gap = GRID_GAP }: { children: ReactNode; gap?: number }) {
  const [heights, setHeights] = useState<Record<string, number>>({});
  const report = useCallback((key: string, h: number) => {
    setHeights((prev) => (Math.abs((prev[key] ?? -1) - h) < 0.5 ? prev : { ...prev, [key]: h }));
  }, []);
  const minInner = useMemo(() => {
    const ids = new Set(Object.keys(heights).map((k) => k.split(":")[0]));
    let max = 0;
    ids.forEach((id) => { max = Math.max(max, (heights[`${id}:b`] ?? 0) + (heights[`${id}:f`] ?? 0)); });
    return max;
  }, [heights]);

  const items = Children.toArray(children);
  const rows: ReactNode[][] = [];
  for (let i = 0; i < items.length; i += 2) rows.push(items.slice(i, i + 2));

  return (
    <TierGridContext.Provider value={{ minInner, report }}>
      <View style={{ gap }}>
        {rows.map((row, ri) => (
          <View key={ri} style={{ flexDirection: rowStartingAt("right"), gap, alignItems: "stretch" }}>
            {row.map((child, ci) => (<View key={ci} style={{ flex: 1, minWidth: 0 }}>{child}</View>))}
            {row.length < 2 && <View style={{ flex: 1, minWidth: 0 }} />}
          </View>
        ))}
      </View>
    </TierGridContext.Provider>
  );
}

// ↔ هيكل الكارت: body (الاسم/المزايا) أعلى، وfooter (الأسعار أو الزر) مثبّت أسفل الكارت؛ الارتفاع الأدنى مشترك بين الكروت الثلاثة.
export function TierCardShell({
  id, body, footer, borderColor, borderWidth = 1.5, backgroundColor, padding = 10, radius = 14, bodyGap = 6,
}: {
  id: string; body: ReactNode; footer: ReactNode; borderColor: string; borderWidth?: number; backgroundColor: string; padding?: number; radius?: number; bodyGap?: number;
}) {
  const { minInner, report } = useContext(TierGridContext);
  const onBody = (e: LayoutChangeEvent) => report(`${id}:b`, e.nativeEvent.layout.height);
  const onFooter = (e: LayoutChangeEvent) => report(`${id}:f`, e.nativeEvent.layout.height);
  const minHeight = minInner > 0 ? minInner + BODY_FOOTER_GAP + padding * 2 + borderWidth * 2 : undefined;
  return (
    <View style={{ flex: 1, minHeight, borderWidth, borderColor, borderRadius: radius, padding, backgroundColor }}>
      <View onLayout={onBody} style={{ gap: bodyGap }}>{body}</View>
      <View style={{ flex: 1, minHeight: BODY_FOOTER_GAP }} />
      <View onLayout={onFooter} style={{ gap: bodyGap }}>{footer}</View>
    </View>
  );
}
