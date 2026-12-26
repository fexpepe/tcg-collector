package app.sleevu;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.webkit.CookieManager;
import android.webkit.WebView;
import androidx.core.splashscreen.SplashScreen;
import androidx.webkit.WebSettingsCompat;
import androidx.webkit.WebViewFeature;
import com.getcapacitor.BridgeActivity;

// A casca do Sleevu: abre o https://sleevu.app (capacitor.config.json) e cuida
// do que a página não alcança. O resto (login, compartilhar, botão voltar) é do
// src/app-casca.js, que mora no site e por isso se atualiza sem passar pela loja.
public class MainActivity extends BridgeActivity {

    // Teto da tela de abertura: rede muito lenta ou página que não pinta não
    // pode deixar a pessoa olhando o ícone pra sempre.
    private static final long ABERTURA_MAXIMA_MS = 6000;

    // O que abre aqui quando o link é tocado fora do app: carta, set, perfil, deck,
    // coleção, blog. Os mesmos caminhos do AndroidManifest.xml (um teste confere).
    private static final String[] LINKS = {
        "/games", "/set/", "/card", "/artist", "/trainer", "/users/", "/deck",
        "/collection", "/binders", "/blog", "/explore", "/pokedex", "/vintage", "/hub"
    };

    private boolean pintou = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // A tela de abertura fica até a primeira página pintar. Sem segurar, o
        // Android a tirava assim que a janela existia, e o que se via até o
        // site chegar era uma tela vazia.
        SplashScreen.installSplashScreen(this).setKeepOnScreenCondition(() -> !pintou);
        new Handler(Looper.getMainLooper()).postDelayed(() -> pintou = true, ABERTURA_MAXIMA_MS);
        registerPlugin(Idade.class);
        super.onCreate(savedInstanceState);
        // Aparelho sem WebView nenhum: o Capacitor já mostrou o aviso dele.
        if (bridge == null) {
            pintou = true;
            return;
        }

        WebView web = bridge.getWebView();
        androidx.webkit.WebViewCompat.addDocumentStartJavaScript(web, "(() => { if (window.top !== window) return; const r = window.__rec = { ini: performance.timeOrigin, muda: [], load: 0 }; let ult = ''; const el = document.createElement('div'); el.style.cssText = 'position:fixed;top:0;left:0;width:0;height:env(safe-area-inset-top,0px);visibility:hidden'; const passo = () => { if (document.documentElement) { if (!el.isConnected) document.documentElement.appendChild(el); const v = el.offsetHeight + '/' + innerHeight; if (v !== ult) { ult = v; r.muda.push([Math.round(performance.now()), el.offsetHeight, innerHeight]); } } if (performance.now() < 9000) requestAnimationFrame(passo); }; requestAnimationFrame(passo); addEventListener('load', () => { r.load = Math.round(performance.now()); }); })()", java.util.Collections.singleton("*"));
        ClienteDoApp cliente = new ClienteDoApp(this, bridge, () -> pintou = true);
        bridge.setWebViewClient(cliente);

        // "Voltar" instantâneo: a página anterior fica congelada na memória, como
        // no Chrome, em vez de recarregar (medido em 2026-12-22: 65 ms contra
        // 492 ms). WebView antigo não tem, e lá o voltar recarrega.
        if (WebViewFeature.isFeatureSupported(WebViewFeature.BACK_FORWARD_CACHE)) {
            WebSettingsCompat.setBackForwardCacheEnabled(web.getSettings(), true);
        }

        // Link que é arquivo (o calendário de lançamentos, .ics): o WebView não
        // baixa nada sozinho e o toque não fazia coisa nenhuma. Entrega ao
        // navegador do aparelho. Arquivo gerado na página (blob:) não passa
        // aqui: é do src/app-casca.js.
        web.setDownloadListener((url, agente, disposicao, tipo, tamanho) -> {
            if (url == null || !url.startsWith("https://")) return;
            try {
                startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
            } catch (ActivityNotFoundException e) {
                // Sem navegador no aparelho: não há a quem entregar.
            }
        });

        // App fechado e aberto por um link: vai direto pra página, sem passar pela
        // entrada. Tela recriada pelo Android traz o mesmo link de novo, e aí não.
        String link = savedInstanceState == null ? linkDoSite(getIntent()) : null;
        if (link != null) web.loadUrl(link);

        // O CSS do site usa recursos que o WebView anterior à versão 111
        // (minWebViewVersion) não entende: a tela sairia quebrada, sem dizer o
        // porquê. O aviso manda atualizar.
        if (!bridge.isMinimumWebViewInstalled()) cliente.mostraAviso(web, "webview", null);
    }

    // Link do site com o app já aberto: a página nova entra por cima, e o "voltar"
    // devolve a que estava.
    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        String link = bridge == null ? null : linkDoSite(intent);
        if (link != null) bridge.getWebView().loadUrl(link);
    }

    // O endereço do link, se for um dos nossos; senão, null. Qualquer app pode
    // chamar esta tela com o que quiser dentro, então o endereço é remontado com o
    // nosso domínio. Barra invertida e caractere de controle o Android e o Chromium
    // leem de jeitos diferentes; ".." levaria ao /login; e o que vem depois do # sai,
    // porque por ali entraria a sessão de outra conta.
    private String linkDoSite(Intent intent) {
        Uri u = intent == null ? null : intent.getData();
        if (u == null || u.toString().matches("(?s).*[\\\\\\p{Cntrl}].*")) return null;
        Uri nosso = Uri.parse(bridge.getServerUrl());
        String caminho = u.getPath();
        if (!"https".equals(u.getScheme()) || !String.valueOf(nosso.getEncodedAuthority()).equals(u.getEncodedAuthority())) return null;
        if (caminho == null || caminho.contains("..")) return null;
        for (String inicio : LINKS) {
            if (!caminho.startsWith(inicio)) continue;
            return nosso.buildUpon().encodedPath(u.getEncodedPath()).encodedQuery(u.getEncodedQuery()).build().toString();
        }
        return null;
    }

    // A sessão mora num cookie, e o WebView só grava cookie no disco de tempos em
    // tempos. Quem entrava na conta e fechava o app logo em seguida podia abrir
    // de novo deslogado: grava sempre que o app sai da frente.
    @Override
    public void onPause() {
        super.onPause();
        CookieManager.getInstance().flush();
    }
}
