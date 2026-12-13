# Add project specific ProGuard rules here.
# You can control the set of applied configuration files using the
# proguardFiles setting in build.gradle.
#
# For more details, see
#   http://developer.android.com/guide/developing/tools/proguard.html

# If your project uses WebView with JS, uncomment the following
# and specify the fully qualified class name to the JavaScript interface
# class:
#-keepclassmembers class fqcn.of.javascript.interface.for.webview {
#   public *;
#}

# Uncomment this to preserve the line number information for
# debugging stack traces.
#-keepattributes SourceFile,LineNumberTable

# If you keep the line number information, uncomment this to
# hide the original source file name.
#-renamesourcefileattribute SourceFile

# Keep source file and line numbers for readable crash reports
-keepattributes SourceFile,LineNumberTable,*Annotation*,Signature,InnerClasses,EnclosingMethod

# Keep app entry point and custom Capacitor plugins
-keep class com.yds.sorufiltreleme.MainActivity { *; }
-keep class com.yds.sorufiltreleme.GooglePlayBillingPlugin { *; }
-keep class com.yds.sorufiltreleme.InAppReviewPlugin { *; }

# Keep all Capacitor plugins and bridge annotations/methods
-keep @com.getcapacitor.annotation.CapacitorPlugin class * { *; }
-keepclassmembers class * extends com.getcapacitor.Plugin {
    @com.getcapacitor.PluginMethod <methods>;
    @com.getcapacitor.annotation.PermissionCallback <methods>;
    @com.getcapacitor.annotation.ActivityCallback <methods>;
}
-keep class com.getcapacitor.** { *; }
-keep class com.capacitorjs.plugins.** { *; }
-keep class com.getcapacitor.community.admob.** { *; }
-keep class io.capawesome.capacitorjs.plugins.firebase.analytics.** { *; }

# Keep JavaScript interfaces used by WebView
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
