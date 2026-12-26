import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Dimensions, View } from "react-native";

// ↔ v77: متحكّم معاينات الكروت — معاينة واحدة فقط فى أى لحظة.
//   • التلقائى: الكارت الأقرب لمنتصف الشاشة (بعد التمرير). الكارت الذى انتهت معاينته لا يتكرر تلقائيًا ما دام هو المتمركز.
//   • اللمس/التركيز: play(id) يحوّل المعاينة لهذا الكارت فورًا. الفتح: stop(id). فقدان التركيز/الخلفية/فتح المشغّل: enabled=false.
export function usePreviewController(enabled: boolean) {
  const [active, setActive] = useState<{ id: string; run: number } | null>(null);
  const cards = useRef(new Map<string, { node: View; order: number }>());
  const lastAuto = useRef<string | null>(null);
  const run = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;

  const evaluate = useCallback(() => {
    timer.current = null;
    if (!enabledRef.current) return;
    const screenH = Dimensions.get("window").height;
    const entries = [...cards.current.entries()];
    if (!entries.length) { setActive(null); return; }
    let best: { id: string; d: number; order: number } | null = null;
    let left = entries.length;
    for (const [id, c] of entries) {
      c.node.measureInWindow((_x, y, _w, h) => {
        const visible = h > 0 ? (Math.min(y + h, screenH) - Math.max(y, 0)) / h : 0;
        if (visible >= 0.6) {
          const d = Math.abs(y + h / 2 - screenH / 2);
          if (!best || d < best.d - 1 || (Math.abs(d - best.d) <= 1 && c.order < best.order)) best = { id, d, order: c.order };
        }
        left -= 1;
        if (left > 0 || !enabledRef.current) return;
        const pick = best?.id ?? null;
        if (!pick) { setActive(null); return; }
        if (pick === lastAuto.current) { setActive((a) => (a && a.id === pick ? a : null)); return; }
        lastAuto.current = pick;
        run.current += 1;
        setActive({ id: pick, run: run.current });
      });
    }
  }, []);

  // يُستدعى مع كل حدث تمرير: تقييم واحد كل 180ms على الأكثر.
  const schedule = useCallback((delay = 180) => {
    if (!timer.current) timer.current = setTimeout(evaluate, delay);
  }, [evaluate]);

  const register = useCallback((id: string, order: number, node: View | null) => {
    if (node) cards.current.set(id, { node, order });
    else cards.current.delete(id);
  }, []);
  const play = useCallback((id: string) => {
    if (!enabledRef.current) return;
    lastAuto.current = id;
    run.current += 1;
    setActive({ id, run: run.current });
  }, []);
  const stop = useCallback((openedId?: string) => {
    if (openedId) lastAuto.current = openedId;
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    setActive(null);
  }, []);
  const finish = useCallback(() => setActive(null), []);

  useEffect(() => {
    if (!enabled) stop();
    else schedule(600);
  }, [enabled, schedule, stop]);
  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => { if (s !== "active") stop(); else schedule(600); });
    return () => { sub.remove(); if (timer.current) clearTimeout(timer.current); };
  }, [schedule, stop]);

  return { active, register, play, stop, finish, schedule };
}
