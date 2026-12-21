import { router, type Href } from "expo-router";
import { SponsoredAd, trackSponsoredAd } from "../../lib/hooks/useSponsoredAds";
import { openExternalUrl } from "../../lib/linking";
import { adWhatsappLink } from "../../lib/whatsapp";

// ↔ زر الإجراء للإعلان الممول: واتساب / اتصال هاتفى (tel:) / رابط خارجى / تفاصيل العقار (وتُحتسب النقرة).
export function openSponsoredCta(ad: SponsoredAd) {
  trackSponsoredAd(ad.id, "click");
  if (ad.ctaKind === "whatsapp" && ad.ctaPhone) openExternalUrl(adWhatsappLink(ad.ctaPhone, ad.title || ad.advertiserName), "تعذر فتح واتساب");
  else if (ad.ctaKind === "phone" && ad.ctaPhone) openExternalUrl(`tel:+${ad.ctaPhone.replace(/\D/g, "")}`, "تعذر فتح تطبيق الاتصال");
  else if (ad.ctaKind === "url" && ad.ctaUrl) openExternalUrl(ad.ctaUrl, "تعذر فتح الرابط");
  else if (ad.propertyId) router.push(`/property/${ad.propertyId}` as Href);
}
