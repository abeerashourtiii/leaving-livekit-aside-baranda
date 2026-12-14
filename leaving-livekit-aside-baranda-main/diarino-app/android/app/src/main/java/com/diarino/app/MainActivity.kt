package com.diarino.app
import expo.modules.splashscreen.SplashScreenManager

import android.os.Build
import android.content.res.Configuration
import android.os.Bundle
import androidx.lifecycle.Lifecycle

import com.facebook.react.ReactActivity
import com.facebook.react.ReactActivityDelegate
import com.facebook.react.defaults.DefaultNewArchitectureEntryPoint.fabricEnabled
import com.facebook.react.defaults.DefaultReactActivityDelegate

import expo.modules.ReactActivityDelegateWrapper

class MainActivity : ReactActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    // Set the theme to AppTheme BEFORE onCreate to support
    // coloring the background, status bar, and navigation bar.
    // This is required for expo-splash-screen.
    // setTheme(R.style.AppTheme);
    // @generated begin expo-splashscreen - expo prebuild (DO NOT MODIFY) sync-f3ff59a738c56c9a6119210cb55f0b613eb8b6af
    SplashScreenManager.registerOnActivity(this)
    // @generated end expo-splashscreen
    // ↔ نسجّل هل التشغيل ده استعادة من النظام (قائمة التطبيقات المفتوحة) ولا تشغيل جديد من الأيقونة (LaunchInfo.kt).
    LaunchInfo.capture(intent, savedInstanceState)
    super.onCreate(null)
  }

  // ↔ كل رجوع للمقدمة: نظافة الوسائط المؤقتة و`.nomedia` (MediaHygiene.kt — بحد أدنى 10 دقائق بين مرتين، على thread خلفى).
  override fun onResume() {
    super.onResume()
    MediaHygiene.apply(this)
  }

  // ↔ إغلاق نافذة الصورة العائمة (PiP) بزر ✕ مقابل «توسيع» (PiPDismiss.kt):
  //   • ✕: عند الخروج من PiP يكون الـ Activity متوقفًا (lifecycle أقل من STARTED = CREATED بعد onStop)  → نرفع علامة pipWasClosed ونبعت `onPiPDismissed`.
  //   • توسيع: الـ Activity بتبقى STARTED/RESUMED → لا شىء (الريل يكمّل).
  override fun onPictureInPictureModeChanged(isInPictureInPictureMode: Boolean, newConfig: Configuration) {
    super.onPictureInPictureModeChanged(isInPictureInPictureMode, newConfig)
    if (!isInPictureInPictureMode && !lifecycle.currentState.isAtLeast(Lifecycle.State.STARTED)) {
      PiPDismissState.markClosed(this)
    }
  }

  // ↔ على بعض الإصدارات بيوصل onStop وإحنا لسه فى وضع PiP (قبل onPictureInPictureModeChanged(false)): ده برضه إغلاق بـ ✕.
  override fun onStop() {
    super.onStop()
    if (isInPictureInPictureMode) {
      PiPDismissState.markClosed(this)
    }
  }

  /**
   * Returns the name of the main component registered from JavaScript. This is used to schedule
   * rendering of the component.
   */
  override fun getMainComponentName(): String = "main"

  /**
   * Returns the instance of the [ReactActivityDelegate]. We use [DefaultReactActivityDelegate]
   * which allows you to enable New Architecture with a single boolean flags [fabricEnabled]
   */
  override fun createReactActivityDelegate(): ReactActivityDelegate {
    return ReactActivityDelegateWrapper(
          this,
          BuildConfig.IS_NEW_ARCHITECTURE_ENABLED,
          object : DefaultReactActivityDelegate(
              this,
              mainComponentName,
              fabricEnabled
          ){})
  }

  /**
    * Align the back button behavior with Android S
    * where moving root activities to background instead of finishing activities.
    * @see <a href="https://developer.android.com/reference/android/app/Activity#onBackPressed()">onBackPressed</a>
    */
  override fun invokeDefaultOnBackPressed() {
      if (Build.VERSION.SDK_INT <= Build.VERSION_CODES.R) {
          if (!moveTaskToBack(false)) {
              // For non-root activities, use the default implementation to finish them.
              super.invokeDefaultOnBackPressed()
          }
          return
      }

      // Use the default back button implementation on Android S
      // because it's doing more than [Activity.moveTaskToBack] in fact.
      super.invokeDefaultOnBackPressed()
  }
}
