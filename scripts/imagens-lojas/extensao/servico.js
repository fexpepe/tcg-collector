// Service worker do coletor de imagens: a aba do Mercari, o computador
// acordado e a vigia que recarrega aba parada. Não busca nada (isso é o
// loja.js + pagina.js, dentro da aba). Versão enxuta do servico.js do
// coletor de vendas: aqui é uma loja só e sem verificação do Cloudflare.
importScripts("nucleo.js");
const N = self.SLVImagens;
const ST = chrome.storage.local;

// A aba é a que a extensão abriu, guardada no storage.session (id de aba não
// vale depois de reabrir o Chrome). Outra aba do Mercari fica quieta.
async function aba() {
  const { aba: id } = await chrome.storage.session.get("aba");
  if (id == null) return null;
  try { return await chrome.tabs.get(id); } catch (e) { return null; }
}
async function souEu(tabId) {
  if (tabId == null) return false;
  const a = await aba();
  if (a) return a.id === tabId;
  await chrome.storage.session.set({ aba: tabId });
  return true;
}
async function abre({ foco = false, recarrega = false } = {}) {
  let a = await aba();
  if (a) {
    if (!(a.url || a.pendingUrl || "").startsWith(N.MERCARI)) await chrome.tabs.update(a.id, { url: N.MERCARI });
    else if (recarrega) await chrome.tabs.reload(a.id);
    if (foco) {
      await chrome.tabs.update(a.id, { active: true });
      await chrome.windows.update(a.windowId, { focused: true });
    }
    return a.id;
  }
  a = await chrome.tabs.create({ url: N.MERCARI, active: foco });
  await chrome.storage.session.set({ aba: a.id });
  return a.id;
}

// Enquanto roda, o computador não dorme (a tela pode apagar). Sem sinal da
// aba há 5 min (fechou, saiu do endereço, congelou): reabre ou recarrega,
// uma vez por sumiço de sinal (recarregar em laço não ajuda ninguém).
async function atualiza({ vigiar = false } = {}) {
  const { quer = {}, estado = {} } = await ST.get(["quer", "estado"]);
  const { recarga = 0 } = await chrome.storage.session.get("recarga");
  let alerta = estado.fase === "erro" && !quer.rodar;
  if (quer.rodar) {
    const sinal = Math.max(estado.vivo || 0, quer.desde || 0);
    if (vigiar && Date.now() - sinal > 5 * 60000) {
      const pode = !recarga || sinal > recarga;
      if (!pode) alerta = true;
      try {
        if (pode) await chrome.storage.session.set({ recarga: Date.now() });
        await abre({ recarrega: pode });
      } catch (x) { /* tenta na próxima volta */ }
    }
  }
  if (quer.rodar) chrome.power.requestKeepAwake("system");
  else chrome.power.releaseKeepAwake();
  await chrome.action.setBadgeBackgroundColor({ color: alerta ? "#b3261e" : "#2e6b3f" });
  await chrome.action.setBadgeText({ text: alerta ? "!" : quer.rodar ? "1" : "" });
}

chrome.storage.onChanged.addListener((mud, area) => {
  if (area === "local" && (mud.quer || mud.estado)) atualiza();
});
chrome.alarms.onAlarm.addListener((a) => { if (a.name === "vigia") atualiza({ vigiar: true }); });
chrome.alarms.get("vigia").then((a) => { if (!a) chrome.alarms.create("vigia", { periodInMinutes: 1 }); });
chrome.runtime.onStartup.addListener(() => atualiza());
chrome.runtime.onInstalled.addListener(() => atualiza());

chrome.runtime.onMessage.addListener((m, sender, responde) => {
  if (!m) return false;
  if (m.op === "souEu") {
    souEu(sender.tab && sender.tab.id).then(responde, () => responde(false));
    return true;
  }
  if (m.op === "abre") {
    abre({ foco: !!m.foco }).then(() => responde(true), () => responde(false));
    return true;
  }
  return false;
});
