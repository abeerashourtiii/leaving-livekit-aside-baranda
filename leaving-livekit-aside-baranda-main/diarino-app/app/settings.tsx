import { router } from "expo-router";
import { SettingsPanel } from "../components/settings/SettingsPanel";

// ↔ صفحة الإعدادات بملء الشاشة (تبقى لأى رابط/مسار قديم). المحتوى كله فى components/settings/SettingsPanel.tsx
//   ويُستعمل أيضًا داخل القائمة الجانبية ☰ فى صفحة القائمة.
export default function SettingsScreen() {
  return <SettingsPanel onClose={() => router.back()} />;
}
