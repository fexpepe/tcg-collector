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

# A chave que leva a conta para o celular novo (Restaura.java): a biblioteca procura esta
# classe pelo nome, escrito no manifesto dela, e não traz a própria regra. Sem isto o
# pacote da loja não acha a classe, e nada avisa.
-keep class androidx.credentials.playservices.CredentialProviderPlayServicesImpl { <init>(android.content.Context); }
