import { useSyncExternalStore } from "react";

// ↔ حالة «قائمة الإعدادات الجانبية» (☰ فى الشريط العلوى لصفحة القائمة): مخزن بسيط على مستوى التطبيق يفتحه PageTopBar
//   ويرسم المحتوى مضيفٌ واحد فى app/_layout.tsx (components/settings/SettingsDrawerHost.tsx) فيغطى الشاشة كلها فوق شريط التبويبات.
let isOpen = false;
const listeners = new Set<() => void>();
function emit() { listeners.forEach((l) => l()); }
function subscribe(l: () => void) { listeners.add(l); return () => { listeners.delete(l); }; }

export function openSettingsDrawer() { if (!isOpen) { isOpen = true; emit(); } }
export function closeSettingsDrawer() { if (isOpen) { isOpen = false; emit(); } }
export function useSettingsDrawerOpen(): boolean {
  return useSyncExternalStore(subscribe, () => isOpen, () => false);
}
