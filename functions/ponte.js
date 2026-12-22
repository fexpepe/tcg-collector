// A ponte entre os dois endereços (2026-12-22, Fase 4A do plano de robustez).
//
// Até aqui o www.sleevu.app servia o site inteiro como se fosse outro site: a
// mesma pessoa tinha DUAS coleções, uma por endereço, porque o localStorage é
// por origem. O www passa a redirecionar tudo pro sleevu.app MENOS esta página,
// a única que ainda consegue ler o que ficou guardado lá. O sleevu.app a abre
// num iframe invisível, uma vez por navegador (src/junta-www.js), e pede as
// chaves que quer.
//
// Ela só LÊ: a cópia do www fica onde está. E só fala com o sleevu.app: o
// frame-ancestors não deixa outro site abri-la, a mensagem de outra origem é
// ignorada e a resposta leva o destino exato. Sessão de login não sai daqui (a
// lista de chaves permitidas não a inclui); ela já é um cookie dos dois.
//
// É uma Function e não um .html porque precisa de cabeçalhos próprios: o site
// inteiro responde X-Frame-Options: DENY, e o _headers valeria pros dois
// endereços. A regra do Cloudflare que redireciona o www TEM que deixar /ponte
// de fora (docs/SEO.md, "Fora do repositório").
import { nonceNovo } from "./_vitrine-csp.js";

// Roda no navegador da pessoa, em www.sleevu.app/ponte. É TEXTO, e não uma
// função com .toString(): o empacotador das Functions injeta um ajudante
// (__name) dentro das funções, que não existe na página.
const SCRIPT = `(function () {
  var PAI = location.origin.replace("//www.", "//");
  if (window.parent === window) { location.replace(PAI); return; }
  var PODE = /^(tcg-collector-|tcg-sync-(visto|pendente)-v1$|sleevu-consent-v1$)/;

  // As fotos dos bolsos de fichário moram no IndexedDB. Abrir um banco que não
  // existe o CRIA: desiste antes, pra não deixar um vazio aqui.
  function fotos() {
    return new Promise(function (fim, falha) {
      var pedido = indexedDB.open("tcg-collector");
      pedido.onupgradeneeded = function () { pedido.transaction.abort(); };
      pedido.onerror = function (e) { e.preventDefault(); if (pedido.error && pedido.error.name === "AbortError") fim([]); else falha(pedido.error); };
      pedido.onsuccess = function () {
        var db = pedido.result, achadas = [];
        if (!db.objectStoreNames.contains("binderPhotos")) { db.close(); fim(achadas); return; }
        var tx = db.transaction("binderPhotos", "readonly");
        tx.objectStore("binderPhotos").openCursor().onsuccess = function (e) {
          var c = e.target.result;
          if (c) { achadas.push([c.key, c.value]); c.continue(); }
        };
        tx.oncomplete = function () { db.close(); fim(achadas); };
        tx.onerror = tx.onabort = function () { db.close(); falha(tx.error); };
      };
    });
  }

  window.addEventListener("message", function (e) {
    if (e.origin !== PAI || e.source !== window.parent || !e.data || !Array.isArray(e.data.sleevuPede)) return;
    var chaves = {}, comFoto = false;
    try {
      e.data.sleevuPede.forEach(function (k) {
        var v = PODE.test(k) ? localStorage.getItem(k) : null;
        if (v === null) return;
        chaves[k] = v;
        if (/"photoId":"/.test(v)) comFoto = true;
      });
    } catch (erro) { /* armazenamento bloqueado: não há o que levar */ }
    // fotos nulo = existem e não deu pra ler. Quem recebe tenta outro dia.
    (comFoto ? fotos().catch(function () { return null; }) : Promise.resolve([])).then(function (f) {
      window.parent.postMessage({ sleevuPonte: chaves, fotos: f }, PAI);
    });
  });
})()`;

export function onRequestGet({ request }) {
  const url = new URL(request.url);
  // No endereço principal não há o que buscar: a ponte é só do www.
  if (!url.hostname.startsWith("www.")) return Response.redirect(url.origin + "/", 302);
  const pai = url.origin.replace("//www.", "//");
  const nonce = nonceNovo();
  return new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><title>Sleevu</title><script nonce="${nonce}">${SCRIPT}</script></html>`, {
    headers: {
      "content-type": "text/html; charset=utf-8",
      "content-security-policy": `default-src 'none'; script-src 'nonce-${nonce}'; frame-ancestors ${pai}; base-uri 'none'; form-action 'none'`,
      "cache-control": "no-store",
      "x-robots-tag": "noindex",
      "x-content-type-options": "nosniff",
      "referrer-policy": "no-referrer",
      "strict-transport-security": "max-age=31536000; includeSubDomains"
    }
  });
}
