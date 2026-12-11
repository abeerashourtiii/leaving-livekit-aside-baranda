// ↔ طبقة خرائط (Tile Layer) حسب لغة التطبيق — تُستعمل فى كل الخرائط (البحث/الرسم/تحديد الموقع/معاينة العقار) على الويب (Leaflet) وأندرويد/آيفون (WebView Leaflet).
//   AR: OpenStreetMap القياسية (الأسماء بالعربية كما هى). EN: CARTO Voyager (أسماء المناطق والمحافظات والطرق بحروف لاتينية/إنجليزية) بدون مفتاح API.
//   الإسناد (attribution) مطلوب من OSM وCARTO. الملف بلا اعتماديات ليُستعمل من كود الويب ومن قوالب HTML للـ WebView.
export type MapTileLang = "ar" | "en";

export type MapTileConfig = { url: string; attribution: string; maxZoom: number };

const OSM_ATTR = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

export function mapTileConfig(lang: string | null | undefined): MapTileConfig {
  if (lang === "en") {
    return {
      url: "https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png",
      attribution: `${OSM_ATTR} &copy; <a href="https://carto.com/attributions">CARTO</a>`,
      maxZoom: 19,
    };
  }
  return { url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png", attribution: OSM_ATTR, maxZoom: 19 };
}

// ↔ علامة رأس (Vertex) مرقّمة لأداة رسم المنطقة: دائرة خضراء داكنة بحد أبيض وظل خفيف ورقم النقطة بداخلها.
export function vertexMarkerHtml(n: number): string {
  return `<div style="width:24px;height:24px;border-radius:50%;background:#15803d;border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.45);color:#fff;font:700 12px/20px Arial,sans-serif;text-align:center;">${n}</div>`;
}
