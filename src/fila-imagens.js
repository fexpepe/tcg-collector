// Fila das imagens nas grades de carta (2026-12-26). O createPager do shared.js
// baixa este arquivo na PRIMEIRA ROLAGEM da página. Sem ele (não veio, navegador
// antigo) vale o loading="lazy" do navegador, como sempre foi.
//
// O defeito, medido no S10 num set grande: jogando a lista com força, o navegador
// pede a imagem de TODA carta que passa voando, na ordem em que passou. As que
// ficam na tela quando a lista para entram no fim da fila: no 4G, a tela levava de
// 2 a 3 segundos pra se completar, atrás de cartas que ninguém viu. Pedir tudo mais
// cedo, sem fila, piorava (até 6 segundos).
//
// A ideia: poucas imagens por vez, e a próxima é sempre a mais perto da tela NA
// HORA em que abre vaga. A carta que passou voando sem ser pedida vai pro fim: só
// baixa se sobrar vaga ou se a pessoa voltar.
(function () {
  "use strict";
  if (window.TCGFilaImagens || !("IntersectionObserver" in window)) return;

  // Até onde olhar, em px a partir da borda da tela. O paginador recebe o mesmo número
  // (o guarda devolve) pra pedir o próximo lote: a lista cresce antes de o dedo chegar
  // no fim dela, e o embalo não morre no meio.
  const ALCANCE = 2500;
  // Quantas de uma vez. Ajusta sozinho pelo tempo que cada uma leva: chegando rápido,
  // abre mais vagas (imagem que vem de longe demora pela distância, não pela banda);
  // demorando, fecha, porque o que já saiu na frente atrasa a carta que está na tela.
  const MINIMO = 6;
  const MAXIMO = 24;
  const RAPIDA_MS = 350;
  const LENTA_MS = 700;
  // Pedido que não responde devolve a vaga depois disto (a imagem segue tentando).
  const DESISTE_MS = 8000;

  let vagas = 12;
  let emVoo = 0;
  let rumo = 1;
  let ultimoY = window.scrollY;
  const perto = new Set(); // cartões dentro do alcance, com imagem ainda guardada

  // Segue o cartão, e não a imagem: o cartão tem caixa mesmo com o conteúdo pulado
  // pelo content-visibility.
  const olheiro = new IntersectionObserver((vistos) => {
    vistos.forEach((v) => { if (v.isIntersecting) perto.add(v.target); else perto.delete(v.target); });
    puxa();
  }, { rootMargin: `${ALCANCE}px 0px` });

  // Guarda o endereço das imagens que ainda não foram pedidas. `raiz` é o lote que o
  // paginador vai pôr na grade (ainda fora da página: guarda todas) ou a própria
  // grade, na primeira rolagem. Devolve a folga do próximo lote; numa grade que não é
  // de carta (sets, artistas) não mexe em nada e não devolve nada.
  function guarda(raiz) {
    const cartoes = Array.from(raiz ? raiz.children : []).filter((el) => el.classList.contains("card-tile"));
    if (!cartoes.length) return undefined;
    // Perto da tela o navegador já pode ter pedido sozinho (o lazy do Chrome olha de
    // 1.250 a 2.500 px, conforme a rede): tirar o endereço agora seria baixar de novo.
    const jaPedido = (cartao) => {
      const caixa = cartao.getBoundingClientRect();
      return caixa.top < window.innerHeight + ALCANCE && caixa.bottom > -ALCANCE;
    };
    cartoes.filter((cartao) => !(cartao.isConnected && jaPedido(cartao))).forEach((cartao) => {
      const imgs = cartao.querySelectorAll('img[loading="lazy"][src]:not(.is-loaded):not([src^="data:"])');
      imgs.forEach((img) => {
        ["src", "srcset"].forEach((nome) => {
          if (!img.hasAttribute(nome)) return;
          img.setAttribute("data-fila-" + nome, img.getAttribute(nome));
          img.removeAttribute(nome);
        });
      });
      if (imgs.length) olheiro.observe(cartao);
    });
    return ALCANCE;
  }

  function pede(img) {
    const inicio = performance.now();
    let naVaga = true;
    const solta = () => {
      if (!naVaga) return;
      naVaga = false;
      emVoo--;
      const levou = performance.now() - inicio;
      if (levou < RAPIDA_MS) vagas = Math.min(MAXIMO, vagas + 1);
      else if (levou > LENTA_MS) vagas = Math.max(MINIMO, vagas - 1);
      puxa();
    };
    emVoo++;
    img.addEventListener("load", solta, { once: true });
    img.addEventListener("error", solta, { once: true });
    setTimeout(solta, DESISTE_MS);
    // Sem o lazy, ela baixa mesmo com o cartão ainda pulado pelo content-visibility.
    img.loading = "eager";
    // srcset antes do src: é o par que decide a candidata.
    ["srcset", "src"].forEach((nome) => {
      const valor = img.getAttribute("data-fila-" + nome);
      if (valor === null) return;
      img.removeAttribute("data-fila-" + nome);
      img.setAttribute(nome, valor);
    });
  }

  // Quanto falta pro cartão chegar à tela: 0 = está nela. Quem ficou pra trás vem
  // depois de tudo o que está no rumo da rolagem.
  function distancia(cartao) {
    const caixa = cartao.getBoundingClientRect();
    const abaixo = caixa.top - window.innerHeight;
    const acima = -caixa.bottom;
    const falta = Math.max(abaixo, acima, 0);
    if (!falta) return 0;
    return (rumo > 0 ? abaixo : acima) > 0 ? falta : falta + ALCANCE;
  }

  function puxa() {
    const y = window.scrollY;
    if (y !== ultimoY) { rumo = y > ultimoY ? 1 : -1; ultimoY = y; }
    if (emVoo >= vagas || !perto.size) return;
    // Cartão que saiu da grade (filtro, ordem nova) fica de fora: o olheiro o tira daqui.
    const fila = Array.from(perto).filter((cartao) => cartao.isConnected)
      .map((cartao) => ({ cartao, falta: distancia(cartao) }))
      .sort((a, b) => a.falta - b.falta);
    for (const { cartao } of fila) {
      if (emVoo >= vagas) return;
      perto.delete(cartao);
      olheiro.unobserve(cartao);
      cartao.querySelectorAll("img[data-fila-src]").forEach(pede);
    }
  }

  window.TCGFilaImagens = { guarda };
})();
