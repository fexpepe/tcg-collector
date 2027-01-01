// LABORATÓRIO (não mesclar). Registra, no logcat com a etiqueta PULO, cada pergunta
// que o SystemBars do Capacitor faz à página ("você tem viewport-fit=cover?"), de que
// página ela era, em que página caiu e o que voltou. E deixa escolher por intent qual
// endereço a casca abre, pra comparar os caminhos no mesmo emulador.
import { readFileSync, writeFileSync } from "node:fs";
const troca = (arquivo, pares) => {
  let t = readFileSync(arquivo, "utf8");
  for (const [de, para] of pares) { if (t.split(de).length !== 2) throw new Error(`${arquivo}: "${de.slice(0, 60)}" aparece ${t.split(de).length - 1}x`); t = t.replace(de, () => para); }
  writeFileSync(arquivo, t);
};
const CAP = "node_modules/@capacitor/android/capacitor/src/main/java/com/getcapacitor";
const APP = "android/app/src/main/java/app/sleevu";

troca(`${CAP}/CapConfig.java`, [
  ["    private String serverUrl;\n    private", "    public static String LAB_ENTRADA = null;\n    private String serverUrl;\n    private"],
  [`serverUrl = JSONUtils.getString(configJSON, "server.url", null);`, `serverUrl = LAB_ENTRADA != null ? LAB_ENTRADA : JSONUtils.getString(configJSON, "server.url", null);`]
]);
// A mesma pergunta, no mesmo instante e num só script: muda só o que volta junto.
troca(`${CAP}/plugin/SystemBars.java`, [
  [`    capacitorSystemBarsCheckMetaViewport();\n    """;`, `    (capacitorSystemBarsCheckMetaViewport() ? "SIM" : "NAO") + " em=" + location.pathname + " estado=" + document.readyState + " head=" + !!document.head + " body=" + !!document.body + " metas=" + document.querySelectorAll("meta[name=viewport]").length + " nos=" + document.querySelectorAll("*").length + " idade=" + Math.round(performance.now());\n    """;`],
  [`                    bridge.getWebView().evaluateJavascript(viewportMetaJSFunction, (res) -> {
                        hasViewportCover = res.equals("true");`,
   `                    final long lab0 = android.os.SystemClock.uptimeMillis();
                    android.util.Log.i("PULO", "pergunta de=" + url + " atual=" + view.getUrl());
                    bridge.getWebView().evaluateJavascript(viewportMetaJSFunction, (res) -> {
                        android.util.Log.i("PULO", "resposta de=" + url + " ms=" + (android.os.SystemClock.uptimeMillis() - lab0) + " " + res);
                        hasViewportCover = res.contains("SIM");`],
  [`            Insets systemBarsInsets = insets.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout());
            Insets imeInsets`,
   `            Insets systemBarsInsets = insets.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout());
            android.util.Log.i("PULO", "recuo passa=" + shouldPassthroughInsets + " topo=" + systemBarsInsets.top);
            Insets imeInsets`]
]);
troca(`${APP}/ClienteDoApp.java`, [
  [`        super.onPageStarted(view, url, favicon);`, `        super.onPageStarted(view, url, favicon);\n        android.util.Log.i("PULO", "comecou " + url);`],
  [`        super.onPageCommitVisible(view, url);`, `        android.util.Log.i("PULO", "visivel " + url);\n        if (!LAB_CALADO) super.onPageCommitVisible(view, url);`],
  [`    private final Activity tela;`, `    static boolean LAB_CALADO = false;\n    @Override public void doUpdateVisitedHistory(WebView view, String url, boolean r) { super.doUpdateVisitedHistory(view, url, r); android.util.Log.i("PULO", "entrou " + url); }\n    private final Activity tela;`]
]);
troca(`${APP}/MainActivity.java`, [
  [`        super.onCreate(savedInstanceState);`, `        com.getcapacitor.CapConfig.LAB_ENTRADA = getIntent().getStringExtra("entrada");\n        ClienteDoApp.LAB_CALADO = getIntent().getBooleanExtra("calado", false);\n        android.util.Log.i("PULO", "abre " + com.getcapacitor.CapConfig.LAB_ENTRADA + " calado=" + ClienteDoApp.LAB_CALADO);\n        super.onCreate(savedInstanceState);`]
]);
console.log("instrumentado");
