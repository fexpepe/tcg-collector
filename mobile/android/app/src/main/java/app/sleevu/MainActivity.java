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

        // O CSS do site usa recursos que o WebView anterior à versão 111
        // (minWebViewVersion) não entende: a tela sairia quebrada, sem dizer o
        // porquê. O aviso manda atualizar.
        if (!bridge.isMinimumWebViewInstalled()) cliente.mostraAviso(web, "webview", null);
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
