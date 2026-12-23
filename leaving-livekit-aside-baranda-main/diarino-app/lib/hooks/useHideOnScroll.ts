import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Animated, Platform, type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";
import { useIsFocused } from "@react-navigation/native";
import { barsHidden, createScrollDirectionHandler, resetBars, setBarsHidden } from "../barsVisibility";

// ↔ v60 (تعميم «إخفاء الشريط العلوى وشريط المهام عند السكرول»): نفس سلوك صفحة البحث على كل صفحات التطبيق التى تحتوى سكرول.
//   - الشريط العلوى (الرأس) ينزلق للأعلى خارج الشاشة عند التمرير للأسفل ويعود فورًا عند التمرير للأعلى أو الوصول لبداية الصفحة.
//   - withTabBar=true (صفحات التبويبات: القائمة/الطلبات/حسابي): يتحرك معه الشريط السفلى العائم أيضًا عبر القيمة المشتركة barsHidden (lib/barsVisibility.ts).
//   - الصفحات الفرعية (بلا شريط سفلى): قيمة محلية للشاشة نفسها فلا تتأثر بها صفحات أخرى.
//   الاستعمال: const hide = useHideOnScroll(); <HideOnScrollHeader hide={hide}>{الرأس}</HideOnScrollHeader>
//   ثم على ScrollView/FlatList: onScroll={hide.onScroll} scrollEventThrottle={16} style={hide.scrollStyle} contentContainerStyle={[محتواك, hide.contentStyle]}.
//   الرأس يبقى فى مكانه بالتخطيط (فتعمل أزراره على أندرويد)، ويتراكب عليه الـ ScrollView بهامش سالب ويدفع محتواه بحشوة علوية بنفس الارتفاع (كما فى البحث).
export type HideOnScroll = {
  onScroll: (e: NativeSyntheticEvent<NativeScrollEvent>) => void;
  onHeaderLayout: (e: LayoutChangeEvent) => void;
  translateY: Animated.AnimatedInterpolation<number>;
  headerH: number;
  scrollStyle: { marginTop: number };
  contentStyle: { paddingTop: number };
};

const useNative = Platform.OS !== "web";

export function useHideOnScroll(opts: { withTabBar?: boolean } = {}): HideOnScroll {
  const withTabBar = !!opts.withTabBar;
  const [headerH, setHeaderH] = useState(0);
  const hRef = useRef(0);
  hRef.current = headerH;
  const local = useRef(new Animated.Value(0)).current;
  const value = withTabBar ? barsHidden : local;
  const target = useRef(0);

  const setHidden = useCallback((hidden: boolean) => {
    if (withTabBar) { setBarsHidden(hidden); return; }
    const next = hidden ? 1 : 0;
    if (target.current === next) return;
    target.current = next;
    Animated.timing(local, { toValue: next, duration: 220, useNativeDriver: useNative }).start();
  }, [withTabBar, local]);

  const handler = useMemo(() => createScrollDirectionHandler(() => hRef.current, setHidden), [setHidden]);
  const onScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => handler(e.nativeEvent.contentOffset.y), [handler]);
  const onHeaderLayout = useCallback((e: LayoutChangeEvent) => {
    const h = Math.round(e.nativeEvent.layout.height);
    if (h !== hRef.current) setHeaderH(h);
  }, []);

  const isFocused = useIsFocused();
  useEffect(() => { if (withTabBar && !isFocused) resetBars(); }, [withTabBar, isFocused]);

  // عند مغادرة الشاشة/إغلاقها نُظهر الأشرطة فورًا حتى لا تبقى مخفية فى الصفحة التالية.
  useEffect(() => () => { if (withTabBar) resetBars(); }, [withTabBar]);

  const translateY = useMemo(() => value.interpolate({ inputRange: [0, 1], outputRange: [0, -(headerH + 4)] }), [value, headerH]);
  return {
    onScroll, onHeaderLayout, translateY, headerH,
    scrollStyle: { marginTop: -headerH },
    contentStyle: { paddingTop: headerH },
  };
}
