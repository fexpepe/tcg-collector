// A cola entre o site e o app (Capacitor, mobile/README.md). O app é uma casca
// que abre ESTE site; aqui fica o que a página só consegue fazer pedindo ao
// nativo: entrar na conta, compartilhar, salvar arquivo, o botão "voltar" do
// Android e a cor das barras do sistema.
//
// Mora no site, e não dentro do app, de propósito: conserto aqui chega em todo
// aparelho no próximo deploy, sem passar pela loja. A contrapartida é que o app
// instalado pode ser mais velho que este arquivo, então todo plugin é conferido
// antes de usar (plugin que falta = o comportamento de site).
//
// Quem carrega é o theme.js, só dentro do app (html[data-iab="app"]).
(function () {
  "use strict";
  const cap = window.Capacitor;
  if (!cap || typeof cap.isNativePlatform !== "function" || !cap.isNativePlatform()) return;
  const plugins = cap.Plugins || {};
  const tem = (nome, metodo) => !!(plugins[nome] && typeof plugins[nome][metodo] === "function");
  const plataforma = typeof cap.getPlatform === "function" ? cap.getPlatform() : "android";

  // ── Login ──────────────────────────────────────────────────────────────────
  // O Google recusa login em WebView embutido, e o link mágico do e-mail abre no
  // navegador, não aqui. Então o botão da página de login chama entrar(), que
  // abre o login do SITE no navegador do sistema (Custom Tab no Android, Safari
  // no iOS) com um desafio PKCE. Os dois caminhos voltam pra
  // app.sleevu://login?code=… (shared.js, voltaDoLogin), e aqui o código vira
  // sessão com o SEGREDO que só o app guarda: quem interceptar o link não entra.
  // Com a sessão em mãos, /login#access_token=… e o caminho de sempre do site.
  const SUPABASE_URL = "https://dlnalopazitfdgnmdguu.supabase.co";
  const SUPABASE_KEY = "sb_publishable_0Qlei5ZvRcEsr18QRdWfGg_N3aR1zyL";
  const VOLTA = "app.sleevu://login";
  const CHAVE_PKCE = "sleevu-app-pkce";
  const VALIDADE_PKCE = 30 * 60 * 1000;
  const base64url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

  // Idade informada pela loja (docs/ECA-DIGITAL.md). Onde a lei obriga a Google
  // Play a informar (Brasil e Califórnia, a partir de janeiro de 2027), quem tem
  // menos de 13 anos não abre o login: os termos já dizem isso. É o único uso do
  // dado, que não é guardado nem enviado (o Google proíbe usá-lo em anúncio, perfil
  // e medição). Sem resposta, com demora ou no app mais velho, vale o de todos.
  let faixa = null;
  function menorDe13() {
    if (!tem("Idade", "faixa")) return Promise.resolve(false);
    if (!faixa) faixa = Promise.resolve(plugins.Idade.faixa()).catch(() => null);
    const demora = new Promise((ok) => setTimeout(ok, 3000));
    // "18 ou mais" vem sem max, e null < 13 é verdadeiro: só número conta.
    return Promise.race([faixa, demora]).then((f) => !!f && typeof f.max === "number" && f.max < 13);
  }
  // Pergunta na abertura da tela de entrar, pra a resposta já estar aqui no toque.
  const noLogin = () => /^\/login(\.html)?\/?$/.test(location.pathname);
  if (noLogin()) menorDe13();

  async function entrar() {
    if (!tem("Browser", "open")) return false;
    if (await menorDe13()) return "idade";
    const segredo = base64url(crypto.getRandomValues(new Uint8Array(32)));
    const desafio = base64url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(segredo))));
    // localStorage (e não sessionStorage): o Android pode fechar o app enquanto
    // a pessoa está no navegador; a volta reabre o app do zero.
    localStorage.setItem(CHAVE_PKCE, JSON.stringify({ v: segredo, t: Date.now() }));
    await plugins.Browser.open({ url: `${location.origin}/login?app=${encodeURIComponent(desafio)}&m=s256&p=${plataforma === "ios" ? "ios" : "android"}` });
    return true;
  }

  // Já na página de login, trocar só o #hash não recarrega nada: força.
  function vaiProLogin(campos) {
    const hash = `#${new URLSearchParams(campos)}`;
    const aqui = noLogin();
    location.replace(`/login${hash}`);
    if (aqui) location.reload();
  }

  const entraCom = (s) => vaiProLogin({ access_token: s.access_token, refresh_token: s.refresh_token || "", expires_in: String(s.expires_in || ""), token_type: "bearer", type: "pkce" });

  async function trataVolta(endereco) {
    if (typeof endereco !== "string" || !endereco.startsWith(VOLTA)) return false;
    // A mesma volta chega mais de uma vez: pelo evento e pelo getLaunchUrl de
    // cada página da mesma abertura do app. Só a 1ª conta.
    if (sessionStorage.getItem("sleevu-app-volta") === endereco) return false;
    sessionStorage.setItem("sleevu-app-volta", endereco);
    if (tem("Browser", "close")) Promise.resolve(plugins.Browser.close()).catch(() => { /* Android: a aba some sozinha */ });
    const p = new URLSearchParams(endereco.slice(VOLTA.length).replace(/^[?#]/, "").replace("#", "&"));
    let guardado = null;
    try { guardado = JSON.parse(localStorage.getItem(CHAVE_PKCE) || "null"); } catch (e) { /* gravação pela metade */ }
    localStorage.removeItem(CHAVE_PKCE);
    // Recusa do Supabase (link vencido, consentimento negado): o login.js
    // mostra o motivo, como no site.
    if (p.get("error")) {
      vaiProLogin({ error: p.get("error"), error_code: p.get("error_code") || "", error_description: p.get("error_description") || "" });
      return true;
    }
    const falhou = (porque) => { vaiProLogin({ error: "app_login", error_description: porque }); return true; };
    const codigo = p.get("code");
    if (!codigo || !guardado || !guardado.v || !(Date.now() - guardado.t < VALIDADE_PKCE)) return falhou("sem código ou sem segredo");
    let s = null;
    try {
      const r = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=pkce`, {
        method: "POST",
        headers: { apikey: SUPABASE_KEY, "Content-Type": "application/json" },
        body: JSON.stringify({ auth_code: codigo, code_verifier: guardado.v })
      });
      if (r.ok) s = await r.json();
    } catch (e) { return falhou("rede"); }
    if (!s || !s.access_token) return falhou("troca recusada");
    entraCom(s);
    return true;
  }

  // Conta de revisão das lojas (login.js, #loginRevisao): e-mail e senha, aqui
  // dentro mesmo. O Supabase cobra o anti-bot também neste caminho.
  async function entrarComSenha(email, senha, captcha) {
    try {
      const corpo = { email, password: senha };
      if (captcha) corpo.gotrue_meta_security = { captcha_token: captcha };
      const r = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
        method: "POST",
        headers: { apikey: SUPABASE_KEY, "Content-Type": "application/json" },
        body: JSON.stringify(corpo)
      });
      const s = await r.json();
      if (!r.ok || !s.access_token) return { ok: false, code: s.error_code || "" };
      entraCom(s);
      return { ok: true };
    } catch (e) { return { ok: false, code: "rede" }; }
  }

  // ── A conta vai junto para o celular novo ──────────────────────────────────
  // O Google Play exige, a partir de abril de 2027, que quem troca de aparelho abra o app
  // já na conta (docs/PLANO-APP.md, Fase 5). O Google Play Services guarda UMA chave deste
  // app e a leva na cópia do aparelho (Restaura.java); a metade pública fica no Supabase,
  // como passkey. Nada aparece na tela. Sem o plugin (app mais velho, iPhone), sem o Play
  // Services ou com as passkeys desligadas no Supabase, a pessoa entra como sempre.
  const CHAVE = "sleevu-app-chave"; // { conta, id, volta }: de quem é a chave daqui e quando mexer nela
  const DIA = 864e5;
  const anota = (m) => localStorage.setItem(CHAVE, JSON.stringify(m));

  async function passkeys(rota, { method = "POST", token, ...corpo } = {}) {
    const r = await fetch(`${SUPABASE_URL}/auth/v1/passkeys${rota}`, {
      method,
      headers: { apikey: SUPABASE_KEY, "Content-Type": "application/json", ...(token && { Authorization: `Bearer ${token}` }) },
      body: method === "POST" ? JSON.stringify(corpo) : undefined
    });
    if (r.ok) return method === "DELETE" ? null : r.json();
    const { error_code: codigo } = await r.json().catch(() => ({}));
    throw Object.assign(new Error(`passkeys${rota}: ${r.status}`), { codigo });
  }

  // Num celular recém-configurado o Play Services se atualiza e se reinicia sozinho, e a
  // chamada cai no meio (visto no emulador): são três tentativas.
  async function noAparelho(metodo, pedido) {
    for (let vez = 1; ; vez++) {
      try { return await plugins.Restaura[metodo]({ pedido: JSON.stringify(pedido) }); } catch (e) {
        if (vez === 3) throw e;
        await new Promise((ok) => setTimeout(ok, 3000));
      }
    }
  }

  // Com a conta aberta: cria a chave deste aparelho.
  async function criaChave(token, conta, anterior) {
    const apaga = (id) => passkeys(`/${id}`, { method: "DELETE", token });
    // O Supabase aceita 10 por conta, e desinstalar o app deixa uma para trás. Ficam as 8
    // mais recentes: a de um aparelho em uso nunca passa de 90 dias.
    const uso = (k) => Date.parse(k.last_used_at || k.created_at);
    const todas = await passkeys("", { method: "GET", token });
    for (const k of todas.sort((a, b) => uso(b) - uso(a)).slice(8)) await apaga(k.id);
    const { challenge_id, options } = await passkeys("/registration/options", { token });
    delete options.excludeCredentials; // o Google pede sem: a que já está no aparelho vai ser trocada
    const { resposta, nuvem } = await noAparelho("cria", options);
    const { id } = await passkeys("/registration/verify", { token, challenge_id, credential: JSON.parse(resposta) });
    // Sem bloqueio de tela ou com a cópia do Google desligada, a chave não vai pra nuvem:
    // em uma semana tenta de novo.
    anota({ conta, id, volta: Date.now() + (nuvem ? 90 : 7) * DIA });
    // A nova tomou o lugar da anterior no aparelho. Se ela era de outra conta, o Supabase
    // não deixa apagar, e tudo bem.
    if (anterior) await apaga(anterior).catch(() => {});
  }

  // Sem conta aberta: se o aparelho trouxe uma chave, ela entra.
  async function trazConta() {
    // Primeiro só pergunta se há chave, com um desafio inventado: o de verdade custa um
    // captcha, e quase todo mundo que passa por aqui não tem chave nenhuma.
    const inventado = { challenge: base64url(crypto.getRandomValues(new Uint8Array(32))), rpId: "sleevu.app", userVerification: "preferred" };
    // A regra dos 13 anos vale aqui também: é um login como outro qualquer.
    if (!(await noAparelho("le", inventado)).resposta || await menorDe13()) return;
    const { challenge_id, options } = await passkeys("/authentication/options", { gotrue_meta_security: { captcha_token: await captcha() } });
    const { resposta } = await noAparelho("le", options);
    let sessao;
    try {
      sessao = await passkeys("/authentication/verify", { challenge_id, credential: JSON.parse(resposta) });
    } catch (e) {
      // Conta apagada, ou chave que o Supabase não tem mais: ela não serve pra mais nada.
      // Qualquer outro erro passa (o desafio vence em 5 minutos, com o app em segundo
      // plano), e a chave fica pra próxima abertura.
      if (e.codigo === "webauthn_verification_failed") await plugins.Restaura.apaga();
      throw e;
    }
    // Volta pra tela que a pessoa abriu. A de entrar já tem o destino de quem foi barrado.
    if (!noLogin()) try { localStorage.setItem("tcg-login-return", location.pathname + location.search); } catch (e) { /* cheio: volta pro início */ }
    entraCom(sessao);
  }

  // O Turnstile, que o Supabase cobra antes de dar o desafio. Quase sempre passa sozinho;
  // quando pede um toque, vira um cartão no pé da tela dizendo o que está acontecendo.
  function captcha() {
    const cartao = document.createElement("div");
    cartao.style.cssText = "position:fixed;left:0;right:0;bottom:calc(104px + env(safe-area-inset-bottom,0px));margin:auto;width:max-content;z-index:300";
    document.body.append(cartao);
    return new Promise((ok, no) => {
      const pede = () => window.turnstile.render(cartao, {
        sitekey: "0x4AAAAAAD5d9S3IBkZHZ2-G", action: "turnstile-spin-v2", appearance: "interaction-only",
        theme: document.documentElement.getAttribute("data-theme") || "dark",
        callback: ok, "error-callback": no, "timeout-callback": no, "unsupported-callback": no,
        "before-interactive-callback": () => {
          sessionStorage.setItem(CHAVE, "1"); // quem deixar o cartão pra lá não o vê de novo a cada tela
          // 300 px é a largura fixa da caixa da Cloudflare: com esta borda cabe até em 320.
          cartao.style.cssText += ";display:grid;gap:10px;padding:12px 8px;border:1px solid var(--line);border-radius:14px;background:var(--panel);box-shadow:var(--shadow-pop);color:var(--text);font-weight:600;text-align:center";
          cartao.prepend(window.TCGShared.t("login.entering"));
        }
      });
      setTimeout(no, 6e4); // sem resposta, ou com a pessoa deixando pra lá, desiste
      if (window.turnstile) return pede(); // a tela de entrar já o carregou
      const s = document.createElement("script");
      s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      s.onerror = no; s.onload = pede;
      document.body.append(s);
    }).finally(() => {
      // Sem avisar o Turnstile, o reset() da tela de entrar procuraria esta caixa, e não a dela.
      if (window.turnstile) window.turnstile.remove(cartao);
      cartao.remove();
    });
  }

  async function cuidaDaChave(denovo) {
    if (!window.TCGShared) return; // página sem o shared.js não sabe se há conta
    const s = window.TCGShared.getSession();
    let m = {};
    try { m = JSON.parse(localStorage.getItem(CHAVE)) || {}; } catch (e) { /* gravação pela metade */ }
    if (s && s.user) {
      // A chave que está aqui pode ser de outra conta: sai já, antes de qualquer outra
      // coisa falhar, senão o próximo celular desta pessoa abriria na conta da outra. E só
      // há chave com a marca gravada: sem ela (armazenamento cheio), sair não a apagaria.
      if (m.conta !== s.user.id) {
        await plugins.Restaura.apaga();
        anota(m = { conta: s.user.id, id: m.id });
      }
      // Criar leva uns segundos, e a tela de entrar troca de página assim que a conta abre.
      if (noLogin() || Date.now() < m.volta) return;
      // Token perto de vencer: o shared.js o renova logo depois do load. Olha mais uma vez.
      if (Date.now() - s.ts > 50 * 6e4) { if (!denovo) setTimeout(() => cuida(true), 5000); return; }
      // A marca vai antes, curta: se a pessoa trocar de tela no meio, a tela de daqui a um
      // minuto recomeça. Só a que falhou mesmo fica pro dia seguinte.
      anota({ ...m, volta: Date.now() + 6e4 });
      try { await criaChave(s.access_token, s.user.id, m.id); } catch (e) { anota({ ...m, volta: Date.now() + DIA }); }
    } else if (m.conta) {
      // Saiu da conta: a chave sai do aparelho e da cópia do Google, e ninguém volta
      // sozinho. O id fica, pro Supabase esquecer a dele na próxima vez que entrar.
      await plugins.Restaura.apaga();
      anota({ id: m.id });
    } else if (!sessionStorage.getItem(CHAVE) && !document.documentElement.getAttribute("data-entering")) {
      // Uma vez por abertura do app, até na tela de entrar (um link da Coleção cai nela),
      // menos com um login chegando: quem manda é ele. A marca vem depois: se a pessoa
      // trocar de tela no meio, a próxima página recomeça.
      try { await trazConta(); } finally { sessionStorage.setItem(CHAVE, "1"); }
    }
  }
  const cuida = (denovo) => cuidaDaChave(denovo).catch(() => { /* a pessoa entra como sempre */ });
  if (tem("Restaura", "le")) {
    if (document.readyState === "complete") cuida(); else window.addEventListener("load", () => cuida());
  }

  // ── Voltar do Android ──────────────────────────────────────────────────────
  // Com uma janela ou um menu aberto, o "voltar" fecha só ele. Até 2026-12-25 a
  // carta era a única que fazia isso (ela tem entrada no histórico): com o scanner
  // aberto, o voltar trocava a página por baixo da câmera (S10, app da loja).
  // O site já fecha tudo no Escape, então o voltar vira um Escape na janela de
  // cima. Fechou algo se a página mudou DE VERDADE: menu que já estava fechado
  // regrava o aria-expanded="false" que tinha, e isso não conta.
  function fechaAberto() {
    // A busca em página inteira (/search) tem cara de diálogo, mas é a própria tela.
    const janela = Array.from(document.querySelectorAll('[aria-modal="true"]'))
      .filter((el) => !el.closest(".cmdk-page") && el.getClientRects().length > 0).pop();
    const foco = document.activeElement || document.body;
    const alvo = janela && !janela.contains(foco) ? janela : foco;
    const olho = new MutationObserver(() => {});
    olho.observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeOldValue: true });
    const livre = alvo.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    const mudou = olho.takeRecords().some((m) => m.type === "childList" || m.target.getAttribute(m.attributeName) !== m.oldValue);
    olho.disconnect();
    // Janela que não aceita Escape (a troca de conta exige uma escolha) também
    // segura o voltar: a página não some por baixo dela.
    return mudou || !livre || !!janela;
  }

  // ── Ouvintes do nativo ─────────────────────────────────────────────────────
  // "Voltar" sem nada aberto: tem pra onde voltar, volta; não tem, minimiza,
  // como qualquer app.
  //
  // A cada página o Capacitor apaga os ouvintes da anterior, e faz isso numa
  // fila diferente da que registra os novos: com o aparelho ocupado, a limpeza
  // chega DEPOIS e leva os desta página junto. O login voltava pro app e nada
  // acontecia (4 em 90 na bancada, 2026-12-22, Android 14 e 17). Por isso quem
  // manda registrar de novo é o próprio nativo, logo depois da limpeza
  // (ClienteDoApp.java) — também na volta instantânea (bfcache), em que a página
  // renasce sem rodar script nenhum. Tira os que houver antes: dois ouvintes de
  // "voltar" voltariam duas telas.
  function religa() {
    if (!tem("App", "addListener")) return;
    if (tem("App", "removeAllListeners")) plugins.App.removeAllListeners();
    plugins.App.addListener("backButton", (e) => {
      if (fechaAberto()) return;
      if (e && e.canGoBack) history.back();
      else if (tem("App", "minimizeApp")) plugins.App.minimizeApp();
    });
    plugins.App.addListener("appUrlOpen", (e) => { trataVolta(e && e.url); });
  }
  religa();
  window.addEventListener("pageshow", (e) => { if (e.persisted) pintaBarras(true); });
  // App fechado e aberto PELO link: a volta vem como o endereço de abertura.
  if (tem("App", "getLaunchUrl")) Promise.resolve(plugins.App.getLaunchUrl()).then((r) => trataVolta(r && r.url)).catch(() => { /* sem link */ });

  // ── Barras do sistema ──────────────────────────────────────────────────────
  // Hora, bateria e os botões do Android têm de contrastar com o tema DO SITE:
  // o do celular pode ser outro. No SystemBars, "DARK" é fundo escuro com ícone
  // claro. WebView anterior ao 140 não desenha a página atrás das barras (o
  // env() dá zero) e ali o fundo é o da casca, escuro nos dois temas.
  // Quatro telas não seguem o tema: são sempre escuras e ocupam a tela inteira, barras
  // inclusive. No tema claro, a hora e a bateria ficavam escuras em cima delas (2026-12-25).
  // São o scanner, a câmera do /scanner-fotos, a carta ampliada (abreZoom, no shared.js)
  // e, no celular, o editor de centralização. Fechado, o editor continua na página e com
  // a classe da tela cheia: o que diz que ele está aberto é o aria-modal (imersivo, no
  // centering.js).
  const TELA_ESCURA = '.scan-modal, .sfo-cam, .cs-lightbox, .ctr-editor[aria-modal="true"]';
  let estiloBarras = "", noEscuro = false;
  const telaEscura = () => !!document.querySelector(TELA_ESCURA);
  // A medida mora na página e avisa quando muda: na abertura do app, o Android só informa
  // o recuo DEPOIS do load. Lida só na chegada, dava zero, e a hora e os botões ficavam
  // brancos sobre a página clara até a troca de tela (Android 17, 2026-12-26). Soma os
  // dois lados porque, na metade de baixo da tela dividida, só os botões ficam sobre a página.
  const medida = document.createElement("div");
  medida.style.cssText = "position:fixed;top:0;left:0;width:0;height:calc(env(safe-area-inset-top,0px) + env(safe-area-inset-bottom,0px));visibility:hidden;pointer-events:none";
  document.documentElement.appendChild(medida);
  function pintaBarras(forca) {
    if (!tem("SystemBars", "setStyle")) return;
    const paginaAtras = medida.offsetHeight > 0;
    noEscuro = telaEscura();
    const fundoClaro = !noEscuro && document.documentElement.getAttribute("data-theme") === "light";
    const estilo = paginaAtras && fundoClaro ? "LIGHT" : "DARK";
    if (estilo === estiloBarras && forca !== true) return;
    estiloBarras = estilo;
    Promise.resolve(plugins.SystemBars.setStyle({ style: estilo })).catch(() => { /* segue como está */ });
  }
  pintaBarras();
  new ResizeObserver(() => pintaBarras()).observe(medida);
  new MutationObserver(() => pintaBarras()).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  // Quem avisa que uma delas abriu ou fechou, por qualquer caminho, é a própria página:
  // o scanner e a câmera entram e saem do <body>, e o editor, que mora no <main>, ganha e
  // perde o aria-modal. A theme-color não serve de sinal: a câmera não mexe nela, e a do
  // scanner some se o celular muda de tema com ele aberto (applyTheme, no shared.js).
  // Aviso, menu e janela também passam pelo <body>, e ali nada é medido.
  // A carta ampliada entra e sai de DENTRO da tela da carta, que é filha do <main> (a
  // carta como página) ou do <body> (a folha por cima da lista) e nasce de novo a cada
  // abertura: por isso cada aviso confere outra vez quem olhar (repetir não duplica).
  // São só os filhos diretos dos três: olhar a árvore toda acordaria a cola a cada leva
  // de cartas da grade.
  const olhaTelas = new MutationObserver(() => { olhaFilhos(); if (telaEscura() !== noEscuro) pintaBarras(); });
  function olhaFilhos() {
    for (const el of [document.body, document.querySelector("main"), document.getElementById("cardPreviewModal")]) if (el) olhaTelas.observe(el, { childList: true });
  }
  olhaTelas.observe(document.documentElement, { subtree: true, attributes: true, attributeFilter: ["aria-modal"] });
  olhaFilhos();
  document.addEventListener("DOMContentLoaded", olhaFilhos);

  // ── Compartilhar e salvar ──────────────────────────────────────────────────
  // O WebView não tem navigator.share nem baixa arquivo: "Compartilhar" caía no
  // copiar link, e exportar CSV, imagem ou backup não fazia nada. Os dois saem
  // pela folha de compartilhar do sistema, que também salva no aparelho.
  const emBase64 = (blob) => new Promise((ok, no) => {
    const l = new FileReader();
    l.onload = () => ok(String(l.result).split(",")[1] || "");
    l.onerror = () => no(l.error);
    l.readAsDataURL(blob);
  });
  const podeArquivo = () => tem("Filesystem", "writeFile") && tem("Share", "share");
  async function compartilhaArquivos(arquivos, extra) {
    const uris = [];
    for (const { nome, blob } of arquivos) {
      const limpo = String(nome || "sleevu").replace(/[\\/:*?"<>|\x00-\x1f]+/g, "_");
      const r = await plugins.Filesystem.writeFile({ path: `exportados/${limpo}`, data: await emBase64(blob), directory: "CACHE", recursive: true });
      uris.push(r.uri);
    }
    return plugins.Share.share({ ...extra, files: uris });
  }
  // Fechar a folha sem escolher não é erro: quem chama o navigator.share com
  // arquivo trata a recusa como "não deu" e abre o download, e a folha voltava.
  const semCancelar = (e) => { if (!/cancel/i.test(String(e && e.message || e))) throw e; };

  if (tem("Share", "share")) {
    const share = async (d) => {
      const { title, text, url, files } = d || {};
      const extra = {};
      if (title) extra.title = title;
      if (text) extra.text = text;
      if (url) extra.url = new URL(url, location.href).href;
      try {
        if (files && files.length) await compartilhaArquivos([...files].map((f) => ({ nome: f.name, blob: f })), extra);
        else await plugins.Share.share(extra);
      } catch (e) { semCancelar(e); }
    };
    const canShare = (d) => !!d && (d.files && d.files.length ? podeArquivo() : !!(d.url || d.text || d.title));
    Object.defineProperty(navigator, "share", { value: share, configurable: true });
    Object.defineProperty(navigator, "canShare", { value: canShare, configurable: true });
  }

  // Download gerado na página: <a download href="blob:…">. O blob é guardado
  // quando o endereço nasce, porque ler um blob: de volta por fetch esbarra na
  // CSP do site (connect-src).
  if (podeArquivo()) {
    const blobs = new Map();
    const cria = URL.createObjectURL.bind(URL), solta = URL.revokeObjectURL.bind(URL);
    URL.createObjectURL = (o) => { const u = cria(o); if (o instanceof Blob) blobs.set(u, o); return u; };
    URL.revokeObjectURL = (u) => { blobs.delete(u); solta(u); };
    const blobDe = (href) => {
      if (blobs.has(href)) return blobs.get(href);
      const m = /^data:([^;,]*)(;base64)?,(.*)$/s.exec(href);
      if (!m) return null;
      const cru = m[2] ? atob(m[3]) : decodeURIComponent(m[3]);
      return new Blob([m[2] ? Uint8Array.from(cru, (c) => c.charCodeAt(0)) : cru], { type: m[1] || "text/plain" });
    };
    const salva = (a) => {
      const blob = a.hasAttribute("download") && blobDe(a.href);
      if (!blob) return false;
      compartilhaArquivos([{ nome: a.getAttribute("download"), blob }], {}).catch(semCancelar).catch((e) => console.error("app: não salvou o arquivo", e));
      return true;
    };
    document.addEventListener("click", (e) => {
      const a = e.target && e.target.closest && e.target.closest("a[download]");
      if (a && salva(a)) e.preventDefault();
    }, true);
    // Link criado só pra clicar e jogar fora não está na página: o clique dele
    // não passa pelo document.
    const clica = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () { if (this.isConnected || !salva(this)) clica.call(this); };
  }

  window.SLEEVU_APP = { plataforma, entrar, entrarComSenha, religa, _trataVolta: trataVolta };
})();
