package app.sleevu;

import android.app.Activity;
import android.graphics.Bitmap;
import android.net.Uri;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeWebViewClient;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import org.json.JSONObject;

// O que a casca faz quando a página não abre.
//
// O Capacitor tem uma tela de erro pronta (server.errorPath), e ela não serve
// aqui por dois motivos, vistos no laboratório em 2026-12-22:
//   - sem rede, o service worker do site abre a cópia guardada no aparelho, mas
//     o WebView avisa "erro" do mesmo jeito (o pedido que ele fez em paralelo
//     falhou), e a tela pronta cobria a página que tinha acabado de abrir;
//   - ela também entra em qualquer 404 ou 503, no lugar da página do site.
// Aqui a decisão espera a página terminar e olha o que ficou na tela: só a
// página de erro do próprio WebView é trocada pela nossa.
final class ClienteDoApp extends BridgeWebViewClient {

    // Se a resposta não vier, mostra o que houver: tela apagada é pior.
    private static final long ESPERA_MAXIMA_MS = 8000;

    private final Activity tela;
    private final Runnable aoPintar;
    private final String entrada; // server.url do capacitor.config.json
    private String falhou = null; // endereço da página que deu erro, até conferir

    ClienteDoApp(Activity tela, Bridge bridge, Runnable aoPintar) {
        super(bridge);
        this.tela = tela;
        this.aoPintar = aoPintar;
        this.entrada = bridge.getServerUrl();
    }

    @Override
    public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
        super.onReceivedError(view, request, error);
        if (!request.isForMainFrame()) return;
        final String endereco = request.getUrl().toString();
        falhou = endereco;
        view.setAlpha(0f); // o fundo escuro da janela, sem piscar a página de erro do WebView
        view.postDelayed(() -> {
            if (endereco.equals(falhou)) solta(view);
        }, ESPERA_MAXIMA_MS);
    }

    // O super apaga os ouvintes da página anterior (botão voltar, volta do login).
    // Os da página nova podem já estar registrados e ir junto: pede de novo, agora
    // que a limpeza passou. Se o app-casca.js ainda não rodou, não há o que
    // chamar, e ele registra quando rodar.
    @Override
    public void onPageStarted(WebView view, String url, Bitmap favicon) {
        super.onPageStarted(view, url, favicon);
        view.evaluateJavascript("window.SLEEVU_APP && SLEEVU_APP.religa && SLEEVU_APP.religa()", null);
    }

    @Override
    public void onPageFinished(WebView view, String url) {
        super.onPageFinished(view, url);
        if (falhou == null) return;
        view.evaluateJavascript("location.protocol", (protocolo) -> {
            if (falhou == null) return;
            String endereco = falhou;
            if (protocolo != null && protocolo.contains("chrome-error")) mostraAviso(view, "rede", endereco);
            else solta(view);
        });
    }

    private void solta(WebView view) {
        falhou = null;
        view.setAlpha(1f);
        aoPintar.run();
    }

    // SEM o super, de propósito. Nele o Capacitor pergunta à página se ela tem
    // viewport-fit=cover, e quem responde é a que estiver lá NA HORA. Com duas
    // navegações seguidas, a pergunta da primeira caía na segunda ainda sem <head>:
    // vinha "não", a página encolhia pra fora das barras, e até quase 9 s depois a
    // tela pulava de volta (6 de 80 aberturas no Android 17, 2027-01-01). Toda
    // página nossa tem o cover, o aviso.html também, e é o que o
    // capacitor.config.json já diz (initialViewportFitValueHint): não há o que perguntar.
    @Override
    public void onPageCommitVisible(WebView view, String url) {
        if (falhou == null) aoPintar.run();
    }

    // O processo que desenha a página pode morrer: falta de memória (o scanner,
    // com câmera e OCR, é o que mais pesa) ou o Android recolhendo memória. Sem
    // ninguém tratar, o Android ENCERRA o app inteiro — foi o "o app morreu e
    // fechou" do teste no Galaxy S10 (2026-10-10). Aqui o app recria a tela.
    @Override
    public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
        super.onRenderProcessGone(view, detail);
        tela.recreate();
        return true;
    }

    // res/raw/aviso.html: "sem internet" ou "atualize o WebView". Vai no app
    // porque é a tela de quando não se alcança o site.
    void mostraAviso(WebView view, String tipo, String endereco) {
        // Só volta pra página do próprio site; qualquer outra coisa, a entrada.
        Uri u = endereco == null ? null : Uri.parse(endereco);
        boolean nosso = u != null && "https".equals(u.getScheme()) && String.valueOf(Uri.parse(entrada).getHost()).equals(u.getHost());
        String destino = nosso ? endereco : entrada;
        // JSON dentro de <script>: "</" fecharia a tag.
        String dados = "{\"tipo\":" + JSONObject.quote(tipo) + ",\"destino\":" + JSONObject.quote(destino).replace("</", "<\\/") + "}";
        String html = le(R.raw.aviso).replace("/*DADOS*/null", dados);
        falhou = null;
        view.loadDataWithBaseURL("https://localhost/", html, "text/html", "utf-8", null);
        view.setAlpha(1f);
        aoPintar.run();
    }

    private String le(int recurso) {
        try (InputStream in = tela.getResources().openRawResource(recurso)) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] pedaco = new byte[8192];
            for (int n; (n = in.read(pedaco)) > 0; ) out.write(pedaco, 0, n);
            return new String(out.toByteArray(), StandardCharsets.UTF_8);
        } catch (IOException e) {
            return "<!doctype html><meta charset=utf-8><body style='background:#101218;color:#fff'>Sleevu";
        }
    }
}
