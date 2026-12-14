package com.diarino.app

import android.content.Context
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.modules.core.DeviceEventManagerModule
import java.lang.ref.WeakReference

/**
 * ↔ إغلاق نافذة الصورة العائمة (PiP) بزر ✕ = إنهاء جلسة المشاهدة (أندرويد).
 *
 * الاكتشاف يتم هنا (طبقة native) لأنه لا يعتمد على مؤقّت JS: بعد ضغط ✕ الـ Activity بتتوقف (onStop) فممكن JS يتجمّد قبل ما يلحق يقرر.
 *  • ✕ (إغلاق): عند onPictureInPictureModeChanged(false) حالة الـ lifecycle أقل من STARTED (CREATED بعد onStop)، أو onStop نفسه بيحصل وإحنا لسه فى PiP.
 *  • «توسيع»: الـ Activity بترجع STARTED/RESUMED فلا تُرفع العلامة.
 * بنحفظ علامة دائمة (SharedPreferences: pipWasClosed) بحيث تعيش حتى لو العملية اتقتلت، وبنبعت حدث `onPiPDismissed` لـ JS لو شغّال.
 * JS بيقرا العلامة ويمسحها عبر BarandaPiP.consumeDismissed() (lib/pipDismissNative.ts) عند الرجوع للتطبيق أو عند الإقلاع.
 */
object PiPDismissState {
  private const val PREFS = "baranda_pip"
  private const val KEY_CLOSED = "pipWasClosed"
  const val EVENT_NAME = "onPiPDismissed"

  @Volatile private var reactContextRef: WeakReference<ReactApplicationContext>? = null

  fun attach(context: ReactApplicationContext) {
    reactContextRef = WeakReference(context)
  }

  fun markClosed(context: Context) {
    try {
      // commit() (متزامن) عشان العلامة تتكتب على القرص قبل ما العملية تتجمّد/تتقتل بعد الإغلاق.
      context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putBoolean(KEY_CLOSED, true).commit()
    } catch (_: Throwable) { /* مفيش حاجة نعملها — JS هيكمّل بمنطقه الاحتياطى */ }
    emit()
  }

  fun consume(context: Context): Boolean {
    return try {
      val prefs = context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
      val was = prefs.getBoolean(KEY_CLOSED, false)
      if (was) prefs.edit().putBoolean(KEY_CLOSED, false).commit()
      was
    } catch (_: Throwable) {
      false
    }
  }

  private fun emit() {
    try {
      val ctx = reactContextRef?.get() ?: return
      if (!ctx.hasActiveReactInstance()) return
      ctx.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java).emit(EVENT_NAME, Arguments.createMap())
    } catch (_: Throwable) { /* JS مش جاهز — العلامة الدائمة كافية */ }
  }
}

class PiPDismissModule(context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
  init {
    PiPDismissState.attach(context)
  }

  override fun getName(): String = "BarandaPiP"

  /** هل أُغلقت نافذة PiP بـ ✕ من آخر مرة؟ (تُمسح العلامة عند القراءة.) */
  @ReactMethod
  fun consumeDismissed(promise: Promise) {
    promise.resolve(PiPDismissState.consume(reactApplicationContext))
  }
}
