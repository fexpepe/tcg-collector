// Service worker do coletor de vendas: a aba de cada loja, o computador
// acordado e a vigia que reabre aba parada. Não busca nada (isso é o
// loja.js + pagina.js, dentro da aba da loja).
importScripts("nucleo.js");
const N = self.SLVNucleo;
const FONTES = Object.keys(N.LOJAS);
const ST = chrome.storage.local;

// --- A aba de cada loja ---
// É a que a extensão abriu (ou a primeira que pediu, se nenhuma foi aberta),
// guardada no storage.session: id de aba não vale depois de reabrir o Chrome.
// Só ela roda; outra aba da mesma loja fica quieta (souEu = false).
const kAba = (f) => "aba:" + f;
async function abaDe(fonte) {
  const id = (await chrome.storage.session.get(kAba(fonte)))[kAba(fonte)];
  if (id == null) return null;
  try { return await chrome.tabs.get(id); } catch (e) { return null; }
}
async function souEu(fonte, tabId) {
  if (tabId == null || !N.LOJAS[fonte]) return false;
  const aba = await abaDe(fonte);
  if (aba) return aba.id === tabId;
  await chrome.storage.session.set({ [kAba(fonte)]: tabId });
  return true;
}
// Abre a aba da loja, ou devolve ela ao endereço da coleta se saiu dele (o
// Mercari já foi parar em "/" sozinho). recarrega: a vigia achou a aba sem
// sinal (congelou ou o laço morreu) e recarregar faz o laço voltar.
async function abre(fonte, { foco = false, recarrega = false } = {}) {
  const url = N.LOJAS[fonte].url;
  let aba = await abaDe(fonte);
  if (aba) {
    if (!(aba.url || aba.pendingUrl || "").startsWith(url)) await chrome.tabs.update(aba.id, { url });
    else if (recarrega) await chrome.tabs.reload(aba.id);
    if (foco) {
      await chrome.tabs.update(aba.id, { active: true });
      await chrome.windows.update(aba.windowId, { focused: true });
    }
    return aba.id;
  }
  aba = await chrome.tabs.create({ url, active: foco });
  await chrome.storage.session.set({ [kAba(fonte)]: aba.id });
  return aba.id;
}

// --- Acordado, ícone e vigia ---
// Enquanto alguma loja roda, o computador não dorme (a tela pode apagar).
// O ícone mostra quantas lojas rodam, ou "!" se uma espera alguém (a
// verificação do Cloudflare pedindo clique) ou parou com erro.
// Recarregar não pode virar laço (2026-12-08: a verificação do Cloudflare
// presa com a janela atrás de outra; cada recarga só trazia a verificação de
// novo). A vigia recarrega uma vez por sumiço de sinal: só recarrega de novo
// depois que a aba deu sinal desde a última recarga. Em "desafio" (a aba
// esperando uma pessoa) ela nunca recarrega; só reabre a aba se ela fechou.
const kRecarga = (f) => "recarga:" + f;
async function atualiza({ vigiar = false } = {}) {
  const t = await ST.get(FONTES.flatMap((f) => ["quer:" + f, "estado:" + f]));
  const r = await chrome.storage.session.get(FONTES.map(kRecarga));
  let rodando = 0, alerta = false;
  for (const f of FONTES) {
    const q = t["quer:" + f] || {}, e = t["estado:" + f] || {};
    if (e.fase === "erro" && !q.rodar) alerta = true;
    if (!q.rodar) continue;
    rodando++;
    const sinal = Math.max(e.vivo || 0, q.desde || 0);
    if (e.fase === "esperando" && Date.now() - (e.faseDesde || sinal) > 3 * 60000) alerta = true;
    if (e.fase === "desafio") alerta = true;
    // Sem sinal há 5 min: a aba fechou, saiu do endereço, congelou ou o laço
    // morreu. O laço manda sinal a cada minuto, até nas pausas de 10 min.
    if (vigiar && Date.now() - sinal > 5 * 60000) {
      const ultima = r[kRecarga(f)] || 0;
      const pode = e.fase !== "desafio" && (!ultima || sinal > ultima);
      if (!pode) alerta = true;
      try {
        if (pode) await chrome.storage.session.set({ [kRecarga(f)]: Date.now() });
        await abre(f, { recarrega: pode });
      } catch (x) { /* tenta na próxima volta */ }
    }
  }
  if (rodando) chrome.power.requestKeepAwake("system");
  else chrome.power.releaseKeepAwake();
  await chrome.action.setBadgeBackgroundColor({ color: alerta ? "#b3261e" : "#2e6b3f" });
  await chrome.action.setBadgeText({ text: alerta ? "!" : rodando ? String(rodando) : "" });
}

chrome.storage.onChanged.addListener((mud, area) => {
  if (area === "local" && Object.keys(mud).some((k) => k.startsWith("quer:") || k.startsWith("estado:"))) atualiza();
});
chrome.alarms.onAlarm.addListener((a) => { if (a.name === "vigia") atualiza({ vigiar: true }); });
chrome.alarms.get("vigia").then((a) => { if (!a) chrome.alarms.create("vigia", { periodInMinutes: 1 }); });
chrome.runtime.onStartup.addListener(() => atualiza());
chrome.runtime.onInstalled.addListener(() => atualiza());

chrome.runtime.onMessage.addListener((m, sender, responde) => {
  if (!m || !N.LOJAS[m.fonte]) return false;
  if (m.op === "souEu") {
    souEu(m.fonte, sender.tab && sender.tab.id).then(responde, () => responde(false));
    return true;
  }
  if (m.op === "abre") {
    abre(m.fonte, { foco: !!m.foco }).then(() => responde(true), () => responde(false));
    return true;
  }
  return false;
});
