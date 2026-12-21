import { useEffect, useRef, useState } from "react";
import { router, useLocalSearchParams, usePathname } from "expo-router";
import {
  View, Text, Pressable, StyleSheet, ActivityIndicator, Animated, Easing, Alert, Platform, useWindowDimensions,
} from "react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Rect, Path } from "react-native-svg";
import { completeOAuthCallback, signInWithGoogle, signInAsGuest, signOut, lookupIsAdmin } from "../lib/hooks/useAuth";
import { getAuthSnapshot, subscribeAuthState, useCurrentUser } from "../lib/hooks/useCurrentUser";
import { useThemeColors, ThemeColors } from "../lib/hooks/useThemeColors";
import { useLanguage } from "../lib/hooks/useLanguage";
import { GUEST_PUBLISH_NOTICE } from "../lib/guestGate";
import { clearPostLoginRedirect } from "../lib/postLoginRedirect";
import { PolicyNotice } from "../components/shared/PolicyNotice";
import { peekResumeRoute, shouldRestoreRouteNow } from "../lib/sessionRestore";

const SKIP_KEY = "diarino:skip_auth";

// ↔ نسبة عرض ÷ ارتفاع صورة شاشة الدخول (assets/onboarding-bg.jpg = 704×1082).
// الصورة بتتعرض *كاملة* بنفس نسبتها (contentFit="contain") من غير أي اقتصاص.
const LOGIN_IMAGE_ASPECT = 704 / 1082;
// ارتفاع محتوى الجزء السفلي الثابت بالـ dp (حشو علوي 12 + 3 أزرار × 44 + 3 فواصل
// × 10 + صف "تخطي" 36) — بيتحجز دايمًا قبل ما الصورة تاخد الباقي، فالأزرار
// مبتتقصّش ولا بتتداخل مع الصورة على أي شاشة. (الحشو السفلي ورسالة الخطأ
// بيتضافوا وقت الحساب.)
const LOGIN_PANEL_CONTENT_HEIGHT = 12 + 44 * 3 + 10 * 3 + 36;
const LOGIN_ERROR_LINE_HEIGHT = 30;
// ↔ صندوق رسالة الضيف (سطرين + حشو + فاصل) — بيتحجز فى حساب ارتفاع الصورة عشان الأزرار ما تتقصّش.
const LOGIN_NOTICE_HEIGHT = 64;
// ↔ عبارة الموافقة الضمنية (سطرين) أسفل الأزرار + الفاصل — تُحجَز ضمن ارتفاع اللوحة السفلية.
const LOGIN_POLICY_NOTICE_HEIGHT = 48;

function hasOAuthCallbackParams(): boolean {
  if (Platform.OS !== "web" || typeof window === "undefined") return false;
  const url = new URL(window.location.href);
  const hashParams = new URLSearchParams(url.hash.slice(1));
  return ["access_token", "refresh_token", "code", "error", "error_description"].some(
    (key) => url.searchParams.has(key) || hashParams.has(key),
  );
}

export default function AuthGateScreen() {
  const [loading, setLoading] = useState(true);
  const [hasSession, setHasSession] = useState(false);
  const [skipped, setSkipped] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [signingInGuest, setSigningInGuest] = useState(false);
  const [isCompletingOAuth, setIsCompletingOAuth] = useState(hasOAuthCallbackParams);
  const [error, setError] = useState<string | null>(null);
  // ↔ لو التوجيه بعد الدخول اتأخر أكتر من 9 ثوانٍ نعرض أزرار «المتابعة / تسجيل الخروج» بدل شاشة فاضية بلا تفاصيل.
  const [stuck, setStuck] = useState(false);
  // ↔ رسالة الضيف: لما ضيف يحاول ينشر عقار/يطلب عقار (lib/guestGate.ts) بيجي هنا
  // بـ ?notice=guest_publish ونعرض إن لازم تسجيل دخول.
  const { notice: noticeParam } = useLocalSearchParams<{ notice?: string }>();
  // ↔ الويب فقط — إصلاح «تسجيل الدخول يحوّل للريلز»: التطبيق يفتح جلسة ضيف (anonymous) تلقائيًا لكل زائر (useEnsureSession)، وكانت الشاشة تعتبرها «مسجّل دخوله»
  //   فتحوّل فورًا للريلز عند فتح /login (ولو كان فى الرابط code/access_token من جوجل كانت تتحوّل قبل إتمام تبادل الجلسة). على مسار /login الصريح
  //   (المستخدم قاصد يسجّل دخوله) لا نعتدّ بجلسة الضيف ولا بعلامة «تخطي» المحفوظة؛ ننتظر جلسة حقيقية (بريد/جوجل). المسار "/" وأندرويد/آيفون/APK بلا تغيير.
  const pathname = usePathname();
  const webExplicitLogin = Platform.OS === "web" && pathname === "/login";
  const { user: currentUser, loading: authLoading } = useCurrentUser();
  const themeColors = useThemeColors();
  // ↔ اللغة: t() بتترجم لو اللغة المحفوظة إنجليزي (وبتفضل عربي غير كده). هنا كمان
  // (مش فى LoginScreen بس) عشان hydrate اللغة من التخزين يبدأ فورًا مع أول رسم
  // (أثناء فيديو الإقلاع)، فلما شاشة الدخول تظهر تكون اللغة الصح اتطبّقت.
  const { t } = useLanguage();
  const styles = createStyles(themeColors);

  useEffect(() => {
    let mounted = true;

    AsyncStorage.getItem(SKIP_KEY).then(async (v) => {
      if (!mounted || v !== "1" || webExplicitLogin) return;
      if (!getAuthSnapshot().user) {
        await signInAsGuest().catch(() => {});
      }
      if (mounted) setSkipped(true);
    });

    const unsubscribe = subscribeAuthState(() => {
      const session = getAuthSnapshot();
      if (!mounted) return;
      if (session.user && !(webExplicitLogin && session.user.is_anonymous)) {
        setHasSession(true);
        setSkipped(false);
        AsyncStorage.removeItem(SKIP_KEY);
      } else {
        setHasSession(false);
      }
    });

    setHasSession(!!currentUser && !(webExplicitLogin && currentUser.is_anonymous));
    setLoading(authLoading);

    return () => { mounted = false; unsubscribe(); };
  }, [authLoading, currentUser, webExplicitLogin]);

  useEffect(() => {
    if (!isCompletingOAuth || Platform.OS !== "web" || typeof window === "undefined") return;

    let mounted = true;
    const callbackUrl = window.location.href;
    window.history.replaceState({}, document.title, window.location.pathname);

    completeOAuthCallback(callbackUrl)
      .then(({ error: callbackError }) => {
        if (mounted && callbackError) setError(callbackError);
      })
      .catch((callbackError: unknown) => {
        if (!mounted) return;
        setError(callbackError instanceof Error ? callbackError.message : t("تعذر إكمال تسجيل الدخول."));
      })
      .finally(() => {
        if (mounted) setIsCompletingOAuth(false);
      });

    return () => { mounted = false; };
  }, [isCompletingOAuth]);

  useEffect(() => {
    // ↔ لا توجيه أثناء إتمام تسجيل جوجل على الويب (isCompletingOAuth): جلسة الضيف الموجودة كانت تُحوّل للريلز قبل أن تكتمل الجلسة الحقيقية.
    if (loading || isCompletingOAuth || (!hasSession && !skipped)) return;

    let mounted = true;
    async function routeAuthenticatedUser() {
      // ↔ إصلاح «تعليق شاشة الدخول / شاشة بيضاء»: الاستعلام عن دور الأدمن كان بلا مهلة وبدون معالجة أخطاء، فأى تعليق/فشل فيه كان
      // بيمنع التوجيه نهائيًا والمستخدم يفضل على شاشة فاضية (فيضطر يعيد الدخول). دلوقتي: الضيف يدخل فورًا، والمسجَّل بيتفحص دوره بمهلة
      // وإعادة محاولة، وأى فشل = دخول عادى للتطبيق. وأى خطأ فى التنقل نفسه بيتجرّب تانى.
      let target: "/admin" | "/(tabs)/search" = "/(tabs)/search";
      if (hasSession && !skipped && currentUser?.id && !currentUser.is_anonymous) {
        target = (await lookupIsAdmin(currentUser.id)) ? "/admin" : "/(tabs)/search";
      }
      if (!mounted) return;
      // ↔ الأدمن يدخل لوحته مباشرة: لا وجهة عودة (أضف شركتك/نشر/طلب) تُنفَّذ لاحقًا بالخطأ.
      if (target === "/admin") void clearPostLoginRedirect();
      // ↔ استئناف من حيث توقف: لو التطبيق اتفتح من جديد بعد ما اتقتل فى الخلفية (خلال المدة المحددة) نفتح آخر صفحة كان فيها
      // المستخدم بدل الرئيسية (مرة واحدة لكل تشغيل). الأدمن: نستأنف بس لو الصفحة داخل لوحة الأدمن.
      try {
        if (shouldRestoreRouteNow()) {
          const resume = await peekResumeRoute();
          const ok = resume && (target === "/admin" ? resume.startsWith("/admin") : !resume.startsWith("/admin"));
          if (ok && mounted) {
            if (resume.startsWith("/(tabs)") || resume.startsWith("/admin")) {
              router.replace(resume as never);
            } else {
              router.replace(target);
              setTimeout(() => { try { router.push(resume as never); } catch { /* نفضل على الرئيسية */ } }, 60);
            }
            return;
          }
        }
      } catch { /* أى خطأ فى الاستئناف = دخول عادى */ }
      try {
        router.replace(target);
      } catch (navError) {
        console.warn("[AuthGateScreen] navigation failed, retrying:", navError);
        setTimeout(() => { if (mounted) { try { router.replace(target); } catch { /* آخر محاولة */ } } }, 400);
      }
    }

    routeAuthenticatedUser();
    return () => { mounted = false; };
  }, [loading, hasSession, skipped, isCompletingOAuth]);

  useEffect(() => {
    if (loading || !(hasSession || skipped)) {
      setStuck(false);
      return;
    }
    const timer = setTimeout(() => setStuck(true), 9000);
    return () => clearTimeout(timer);
  }, [loading, hasSession, skipped]);

  async function handleGoogleSignIn() {
    setSigningIn(true);
    setError(null);
    console.log("[AuthGateScreen] Google Sign-In Button Pressed");

    try {
      const res = await signInWithGoogle();
      const err = res?.error;

      if (err) {
        console.error("[AuthGateScreen] Google Sign-In returned error:", err);
        
        let errorMsg = t("حدث خطأ أثناء تسجيل الدخول");
        if (typeof err === "string") {
          errorMsg = err;
        } else if (typeof err === "object" && err !== null && "message" in err) {
          errorMsg = String((err as { message?: unknown }).message);
        } else {
          errorMsg = JSON.stringify(err);
        }

        setError(errorMsg);
        
        if (Platform.OS === "web") {
          console.warn("[AuthGateScreen] Error Alert:", errorMsg);
        } else {
          Alert.alert(t("خطأ في تسجيل الدخول"), errorMsg);
        }
      } else {
        console.log("[AuthGateScreen] Google Sign-In initiated successfully");
      }
    } catch (err: unknown) {
      console.error("[AuthGateScreen] Exception in handleGoogleSignIn:", err);
      const errorMsg = err instanceof Error ? err.message : String(err);
      setError(errorMsg);
      
      if (Platform.OS === "web") {
        console.warn("[AuthGateScreen] Exception Alert:", errorMsg);
      } else {
        Alert.alert(t("خطأ في تسجيل الدخول"), errorMsg);
      }
    } finally {
      setSigningIn(false);
    }
  }

  // ↔ التسجيل بالإيميل وتسجيل الدخول بالإيميل مستقلّان تمامًا عن جوجل —
  // كل واحد بيوديك لنفس شاشة app/auth-email.tsx بس بوضع مختلف
  function handleEmailSignup() {
    router.push("/auth-email?mode=signup");
  }

  function handleEmailLogin() {
    router.push("/auth-email?mode=login");
  }

  async function handleSkip() {
    setSigningInGuest(true);
    setError(null);
    console.log("[AuthGateScreen] Guest Sign-In Pressed");

    try {
      const { error: err } = await signInAsGuest();
      if (err) {
        console.error("[AuthGateScreen] Guest Sign-In Error:", err);
        setError(String(err));
        return;
      }
      await AsyncStorage.setItem(SKIP_KEY, "1");
      // ↔ اختار «تخطي»: لا عودة تلقائية لوجهة قديمة (أضف شركتك/نشر/طلب) لو سجّل دخوله لاحقًا من الإعدادات.
      void clearPostLoginRedirect();
      setSkipped(true);
    } catch (err: unknown) {
      console.error("[AuthGateScreen] Guest Sign-In Exception:", err);
    } finally {
      setSigningInGuest(false);
    }
  }

  if (loading || isCompletingOAuth) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator color="#22A652" size="large" />
      </View>
    );
  }

  if (hasSession || skipped) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator color="#22A652" size="large" />
        <Text style={styles.stuckText}>{t("جاري تسجيل الدخول...")}</Text>
        {stuck && (
          <View style={styles.stuckBox}>
            <Text style={styles.stuckHint}>{t("الأمر يستغرق وقتًا أطول من المعتاد. تحقق من الإنترنت أو تابع إلى التطبيق.")}</Text>
            <Pressable style={styles.stuckBtn} onPress={() => router.replace("/(tabs)/search")}>
              <Text style={styles.stuckBtnText}>{t("المتابعة إلى التطبيق")}</Text>
            </Pressable>
            <Pressable style={styles.stuckBtnGhost} onPress={() => { void signOut(); }}>
              <Text style={styles.stuckBtnGhostText}>{t("تسجيل الخروج وإعادة المحاولة")}</Text>
            </Pressable>
          </View>
        )}
      </View>
    );
  }

  return (
    <LoginScreen
      onGoogle={handleGoogleSignIn}
      onSkip={handleSkip}
      onEmailSignup={handleEmailSignup}
      onEmailLogin={handleEmailLogin}
      signingIn={signingIn}
      signingInGuest={signingInGuest}
      error={error}
      notice={noticeParam === GUEST_PUBLISH_NOTICE ? t("يجب تسجيل الدخول لنشر عقار أو طلب عقار") : null}
    />
  );
}

function LoginScreen({
  onGoogle, onSkip, onEmailSignup, onEmailLogin, signingIn, signingInGuest, error, notice,
}: {
  onGoogle: () => void; onSkip: () => void; onEmailSignup: () => void; onEmailLogin: () => void;
  signingIn: boolean; signingInGuest: boolean; error: string | null; notice: string | null;
}) {
  const bgOpacity = useRef(new Animated.Value(0)).current;
  const themeColors = useThemeColors();
  const insets = useSafeAreaInsets();
  const { width: winW, height: winH } = useWindowDimensions();
  const { t } = useLanguage();
  const styles = createStyles(themeColors);
  const busy = signingIn || signingInGuest;

  // ↔ تقسيم الشاشة: الصورة فوق *كاملة بدون اقتصاص*، والأزرار تحتها على خلفية
  // خضرا بنفس لون الصورة. ارتفاع الصورة = الأصغر بين (ارتفاعها الطبيعي بعرض
  // الشاشة) و(الباقي بعد ما نحجز مكان الأزرار):
  //   * شاشة طويلة: الصورة بعرض الشاشة بالظبط ومفيش فراغ على الجوانب.
  //   * شاشة أقصر / ويب عريض: الصورة بتصغّر بنفس النسبة (contain) وبيظهر
  //     شريط أخضر على الجانبين بدل ما تتقصّ — والأزرار تفضل كاملة.
  // نفس الحساب على أندرويد/آيفون/ويب/APK.
  const panelBottomPad = Math.max(insets.bottom, 10) + 8;
  const panelMin = LOGIN_PANEL_CONTENT_HEIGHT + LOGIN_POLICY_NOTICE_HEIGHT + panelBottomPad + (error ? LOGIN_ERROR_LINE_HEIGHT : 0) + (notice ? LOGIN_NOTICE_HEIGHT : 0);
  const imageHeight = Math.max(0, Math.min(winW / LOGIN_IMAGE_ASPECT, winH - panelMin));

  useEffect(() => {
    Animated.timing(bgOpacity, {
      toValue: 1, duration: 700, easing: Easing.out(Easing.cubic), useNativeDriver: Platform.OS !== "web",
    }).start();
  }, []);

  return (
    <View style={styles.container}>
      <Animated.View style={[styles.imageBox, { height: imageHeight, opacity: bgOpacity }]}>
        <Image
          source={require("../assets/onboarding-bg.jpg")}
          style={StyleSheet.absoluteFill}
          contentFit="contain"
          contentPosition="top"
        />
      </Animated.View>

      <LinearGradient
        colors={["#7A8F56", "#637E4B", "#60774D", "#5E6D50"]}
        locations={[0, 0.25, 0.55, 1]}
        style={[styles.panel, { paddingBottom: panelBottomPad }]}
      >
        <View style={styles.panelInner}>
          {!!notice && <Text style={styles.noticeText}>{notice}</Text>}
          {!!error && <Text style={styles.errorText}>{t(error)}</Text>}

          <Pressable style={styles.googleBtn} onPress={onGoogle} disabled={busy}>
            {signingIn ? (
              <ActivityIndicator color="#14293C" size="small" />
            ) : (
              <>
                <GoogleIcon />
                <Text style={styles.googleBtnText}>{t("المتابعة باستخدام جوجل")}</Text>
              </>
            )}
          </Pressable>

          <Pressable style={styles.emailBtn} onPress={onEmailSignup} disabled={busy}>
            <MailIcon />
            <Text style={styles.emailBtnText}>{t("إنشاء حساب بالبريد الإلكتروني")}</Text>
          </Pressable>

          <Pressable style={styles.loginBtn} onPress={onEmailLogin} disabled={busy}>
            <Text style={styles.loginBtnText}>{t("تسجيل الدخول")}</Text>
          </Pressable>

          <View style={styles.skipRow}>
            <Pressable style={styles.skipBtn} onPress={onSkip} disabled={busy}>
              {signingInGuest ? (
                <ActivityIndicator color="#fff" size="small" />
              ) : (
                <Text style={styles.skipBtnText}>{t("تخطي")}</Text>
              )}
            </Pressable>
          </View>

          {/* ↔ الموافقة الضمنية بالاستمرار: عبارة بروابط (الشروط والأحكام / سياسات العمل والخصوصية) أسفل أزرار الدخول والتسجيل. */}
          <PolicyNotice tone="onDark" />
        </View>
      </LinearGradient>
    </View>
  );
}

function GoogleIcon() {
  return (
    <Svg width={18} height={18} viewBox="0 0 18 18">
      <Path fill="#4285F4" d="M17.64 9.2045c0-.6381-.0573-1.2518-.1636-1.8409H9v3.4814h4.8436c-.2086 1.125-.8427 2.0782-1.7959 2.7164v2.2581h2.9087c1.7018-1.5668 2.6836-3.874 2.6836-6.615z" />
      <Path fill="#34A853" d="M9 18c2.43 0 4.4673-.806 5.9564-2.1805l-2.9087-2.2581c-.8059.54-1.8368.8618-3.0477.8618-2.3436 0-4.3282-1.5831-5.0359-3.7104H.9573v2.3318C2.4382 15.9832 5.4818 18 9 18z" />
      <Path fill="#FBBC05" d="M3.9641 10.71c-.18-.54-.2823-1.1168-.2823-1.71s.1023-1.17.2823-1.71V4.9582H.9573C.3477 6.1732 0 7.5477 0 9s.3477 2.8268.9573 4.0418L3.9641 10.71z" />
      <Path fill="#EA4335" d="M9 3.5795c1.3214 0 2.5077.4541 3.4405 1.346l2.5813-2.5814C13.4632.8918 11.4259 0 9 0 5.4818 0 2.4382 2.0168.9573 4.9582L3.9641 7.29C4.6718 5.1627 6.6564 3.5795 9 3.5795z" />
    </Svg>
  );
}

function MailIcon() {
  return (
    <Svg width={17} height={17} viewBox="0 0 24 24" fill="none" stroke="#E7EBDD" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <Rect x={3} y={5} width={18} height={14} rx={2} />
      <Path d="M3 7l9 6 9-6" />
    </Svg>
  );
}

function createStyles(themeColors: ThemeColors) {
  return StyleSheet.create({
    loadingContainer: { flex: 1, backgroundColor: themeColors.isDark ? "#0F1B28" : "#EFEBE3", alignItems: "center", justifyContent: "center", paddingHorizontal: 28 },
    stuckText: { marginTop: 14, fontSize: 13, fontWeight: "700", color: themeColors.isDark ? "#E5E7EB" : "#374151", textAlign: "center" },
    stuckBox: { marginTop: 18, alignItems: "center", gap: 10, width: "100%", maxWidth: 360 },
    stuckHint: { fontSize: 12, color: themeColors.isDark ? "#9CA3AF" : "#6B7280", textAlign: "center", lineHeight: 19 },
    stuckBtn: { backgroundColor: "#22A652", borderRadius: 999, paddingVertical: 12, paddingHorizontal: 22, alignSelf: "stretch", alignItems: "center" },
    stuckBtnText: { color: "white", fontSize: 13.5, fontWeight: "900" },
    stuckBtnGhost: { borderRadius: 999, paddingVertical: 11, paddingHorizontal: 22, alignSelf: "stretch", alignItems: "center", borderWidth: 1, borderColor: themeColors.isDark ? "#374151" : "#D1D5DB" },
    stuckBtnGhostText: { color: themeColors.isDark ? "#E5E7EB" : "#374151", fontSize: 13, fontWeight: "800" },
    // ↔ لون الخلفية = أعلى لون فى الجزء السفلي (#7A8F56) فأي فراغ جنب الصورة
    // على الشاشات القصيرة/الويب بيندمج معاه.
    container: { flex: 1, backgroundColor: "#7A8F56" },
    imageBox: { width: "100%", overflow: "hidden", backgroundColor: "#7A8F56" },
    // الجزء السفلي: تدرّج أخضر بألوان التصميم المرجعي، بيملا الباقي من الشاشة،
    // والأزرار ملزوقة فى آخره (فوق شريط تنقّل النظام عبر paddingBottom).
    panel: { flex: 1, paddingHorizontal: 18, paddingTop: 12, justifyContent: "flex-end", alignItems: "center" },
    panelInner: { width: "100%", maxWidth: 480, gap: 10 },
    noticeText: {
      color: "#FFF4D6", fontSize: 12.5, textAlign: "center", fontWeight: "800", lineHeight: 18,
      backgroundColor: "rgba(32,38,24,0.55)", borderRadius: 12, paddingVertical: 8, paddingHorizontal: 14, overflow: "hidden",
    },
    errorText: { color: "#FCA5A5", fontSize: 12, textAlign: "center", fontWeight: "700" },
    googleBtn: {
      flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10,
      backgroundColor: "#ECEDE7", borderRadius: 26, height: 44,
      shadowColor: "#000", shadowOpacity: 0.15, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 2,
    },
    googleBtnText: { color: "#1F2421", fontSize: 15, fontWeight: "700" },
    emailBtn: {
      flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10,
      backgroundColor: "#202618", borderRadius: 26, height: 44,
    },
    emailBtnText: { color: "#E6E8DE", fontSize: 15, fontWeight: "700" },
    loginBtn: {
      alignItems: "center", justifyContent: "center",
      backgroundColor: "#36382D", borderRadius: 26, height: 44,
    },
    loginBtnText: { color: "#C0C1B9", fontSize: 15, fontWeight: "700" },
    // "تخطي": فى آخر الصف (نهاية الاتجاه: يمين فى LTR / يسار فى RTL) زي المرجع.
    skipRow: { alignItems: "flex-end" },
    skipBtn: {
      alignItems: "center", justifyContent: "center", minWidth: 84,
      paddingVertical: 8, paddingHorizontal: 28, borderRadius: 22, height: 36,
      backgroundColor: "#2C2E23", borderWidth: 2, borderColor: "#15190F",
    },
    skipBtnText: { color: "#D5D8CB", fontSize: 14, fontWeight: "700" },
  });
}