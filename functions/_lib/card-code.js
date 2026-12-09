// Código da carta pro BUILD e pra BORDA: o prerender escreve a página de set
// e a Function de /games/ monta a página da carta, as duas com a MESMA
// régua do cardCode/cardCodeForms do src/shared.js, que roda no navegador como
// global e não dá pra importar daqui. O teste tests/card-code.test.mjs trava as
// duas cópias no mesmo resultado — quem muda uma muda a outra.
//
// Por que o prerender precisa disto: o Google recebe o que está no <title> e
// na description. A Nymble guardada como número "9" + setTotal 94 saía como
// "Nymble 9"; quem procura digita o impresso, "Nymble 009/094" — e não achava.

export function splitNumberTotal(card) {
  const raw = String(card.number || "").trim();
  let num = raw;
  let total = String(card.setTotal || "").trim();
  if (raw.includes("/")) {
    const parts = raw.split("/");
    num = parts[0].trim();
    if (!total) total = (parts[1] || "").trim();
  }
  return { num, total };
}

// O NARUTO カードゲーム (Bandai, 2002–2006: a linha nrtcg do naruto). Os ids
// dele são os do sync vintage (nrt-N-001, nrt-nin-343, nrt-PRN-001R,
// nrt-COIN-001, nrt-atari-1…); as outras linhas do naruto têm prefixo
// minúsculo próprio (nrt-dc-, nrt-nf-, nrt-nx-, nrt-ccg-, nrt-scg-) e ficam de
// fora. Quem monta o objeto sem `vintageLine` (a borda, o prerender) passa o id.
export const narutoCardGame = (card) => Boolean(card) &&
  (card.vintageLine === "nrtcg" || /^nrt-(?:[A-Z]+|nin|jutsu|saku|irai|ki|atari)-/.test(String(card.id || "")));

// Numeração CORRIDA: o número segue de uma parte pra outra e a carta não
// imprime total, então o código é só o número. O Gundam Carddass (ids gcd-:
// "83", não "83/41"; auditoria de 15/11/2026) e o Naruto Card Game (o 忍-343
// do 拡張ファイリングシート2 saía "忍-343/126", o tamanho do set do Sleevu que
// junta os especiais; a carta imprime só "忍-343": auditoria de 09/12/2026).
// Quem chama com um objeto montado (o prerender, a página de set) passa o id
// junto. O endereço da carta (slug-carta.js) não passa por aqui: segue com o
// total (e no Naruto o número não é só dígito, então o total nunca entrou nele).
export const numeracaoCorrida = (card) => /^gcd-/.test(card && card.id) || narutoCardGame(card);

export function cardCode(card) {
  const number = String(card.number || "").trim();
  if (!number) return "";
  const total = String(card.setTotal || "").trim();
  if (number.includes("/") || !total || numeracaoCorrida(card)) return number;
  if (/^0\d+$/.test(number) && /^\d+$/.test(total)) return `${number}/${total.padStart(number.length, "0")}`;
  return `${number}/${total}`;
}

export function numberSearchForms(number, width) {
  const raw = String(number || "").trim();
  if (!raw) return [];
  const out = [raw];
  const add = (f) => { if (f && !out.includes(f)) out.push(f); };
  if (/^\d+$/.test(raw)) {
    add(String(parseInt(raw, 10)));
    add(String(parseInt(raw, 10)).padStart(Math.max(3, width || 0), "0"));
  } else {
    add(raw.replace(/([a-zA-Z]+)0+(\d)/, "$1$2"));
  }
  return out;
}

export function cardCodeForms(card) {
  const { num, total } = splitNumberTotal(card);
  const totalNum = /^\d+$/.test(total) ? String(parseInt(total, 10)) : "";
  const width = totalNum ? Math.max(3, total.length) : 3;
  const nums = numberSearchForms(num, width);
  // O Magic moderno imprime número E total a QUATRO dígitos ("0042/0321" na
  // Great Gilded Boat, guardada como "42" + total 321) — largura que a régua
  // de 3 acima não gera. "hob 0042", digitado como está na carta, não achava
  // com o catálogo carregado, enquanto a borda e a paleta (que comparam por
  // valor) achavam (2026-09-10). Entra como escrita a mais, número e fração.
  const n4 = /^\d+$/.test(num) ? String(parseInt(num, 10)).padStart(4, "0") : "";
  const out = [];
  const add = (f) => { if (f && !out.includes(f)) out.push(f); };
  add(String(card.number || "").trim());
  nums.forEach(add);
  add(n4);
  // "忍343" pro "忍-343": hífen depois de letra japonesa (2026-12-09).
  if (/[^\x00-\x7F]-\d/.test(num)) add(num.replace(/-/g, ""));
  const cauda = /\d$/.test(num) && !/^\d+$/.test(num) ? num.match(/(\d+)$/)[1] : "";
  if (cauda) numberSearchForms(cauda, 3).forEach(add);
  if (total) {
    add(cardCode(card));
    if (totalNum) {
      const totalPad = totalNum.padStart(width, "0");
      nums.forEach((n) => {
        add(`${n}/${total}`);
        add(`${n}/${totalNum}`);
        add(`${n}/${totalPad}`);
      });
      if (n4) add(`${n4}/${totalNum.padStart(4, "0")}`);
    } else {
      nums.forEach((n) => add(`${n}/${total}`));
    }
  }
  return out;
}

// Escritas ALTERNATIVAS do código com total, pra description/JSON-LD: as
// frações que diferem do cardCode e não são só zero à esquerda duplicado —
// "9/94" pra quem exibe "009/094" (e vice-versa). Ordem: do menor pro maior.
// Na numeração corrida não há fração nenhuma pra oferecer.
export function alternateCodes(card) {
  if (numeracaoCorrida(card)) return [];
  const principal = cardCode(card);
  const { num, total } = splitNumberTotal(card);
  if (!/^\d+$/.test(num) || !/^\d+$/.test(total)) return [];
  const n = parseInt(num, 10), t = parseInt(total, 10);
  const width = Math.max(3, total.length);
  const formas = [`${n}/${t}`, `${String(n).padStart(width, "0")}/${String(t).padStart(width, "0")}`];
  return [...new Set(formas)].filter((f) => f !== principal);
}
