// Aparelho com o armazenamento cheio: a edição daqui SOMA à conta (2027-01-01).
//
// No sync, pastas, vendas, slabs, selados, tags, favoritos e o "já tenho" da
// Pokédex são um bloco cada, e o mais novo vence inteiro. Vale pra duas cópias da
// mesma coisa. Quando o bloco da nuvem não cabe aqui, o que fica no disco é só um
// pedaço dele, e uma pasta criada nesse pedaço trocava todas as da conta.
//
// O shared.js anota os blocos que não couberam (tcg-sync-falta-<conta>, com a data
// do pedaço que ficou aqui) e só baixa este arquivo se houver algum. Aparelho com
// espaço nunca passa por aqui, e a regra do sync é a mesma de sempre. Assim que o
// bloco cabe, a anotação some.
//
// Aqui a anotação ganha uma MARCA por item do pedaço, como a conta o conhece. Com
// ela a soma compara três lados, e cada item fica com quem mexeu nele: só aqui,
// vale o daqui; só na conta, vale o da conta; nos dois, o do bloco mais novo. A
// marca é conforto: só ocupa lugar que sobra, e o devolve quando fizer falta.
//
// E ganha a data da soma que a conta confirmou. Conta com data menor que ela andou
// pra trás: um envio que tinha saído antes chegou por último, e levou a edição.
//
// O que não sai daqui é a exclusão: item que está lá e não está aqui pode ter sido
// apagado aqui ou ser o que não coube. Fica, porque o contrário perderia dado.
// Então apagar uma pasta só vale pra conta toda quando o aparelho tiver espaço.
(function () {
  const { SYNC_KEYS, localSnapshot, mergeData } = window.TCGShared._nucleo;
  const data = (snap, n) => Number(((Array.isArray(snap[n]) ? snap[n + "Meta"] : snap[n]) || {}).updatedAt) || 0;
  const id = (x) => (x && x.id) || x;
  const obj = (x) => !!x && typeof x === "object";

  // A conversa em curso com a nuvem (ver desceu).
  let chave = "", linhas = new Set();
  let nota = {};    // { bloco: data do pedaço daqui que a conta já conhece, ou [data, marcas ou 0, data da soma confirmada] }
  let conta = {};   // { bloco: a cópia mais nova dele (e o Meta), ou null }
  let feitos = {};  // { bloco: { de, aqui, editado, para, linha } }: o daqui na hora da soma, e o resultado
  const enviados = new WeakMap(); // o envio -> os feitos que ele leva
  const leNota = () => { try { return JSON.parse(localStorage.getItem(chave)) || {}; } catch (e) { return {}; } };
  const grava = (k, v) => { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } };
  const partes = (v) => [].concat(v);
  const mesma = (v, w) => [0, 2].every((i) => (partes(v)[i] || 0) === (partes(w)[i] || 0)); // fora a marca, que sai e volta

  // 7 letras por item: é num aparelho cheio que isto mora. Chave em ordem porque o
  // banco devolve as do objeto em outra.
  const texto = (v) => (Array.isArray(v) ? "[" + v.map(texto) + "]" : obj(v) ? "{" + Object.keys(v).sort().map((k) => k + ":" + texto(v[k])) + "}" : JSON.stringify(v));
  function marca(campo, qual, item) {
    const s = campo + "|" + qual + "|" + (item === undefined ? "" : texto(item));
    let h = 0x811c9dc5;
    for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
    h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
    return ((h ^ (h >>> 13)) >>> 0).toString(36).padStart(7, "0");
  }
  // Favoritos são a própria lista; os outros blocos são campos com uma lista ou um
  // mapa. Item de lista que é objeto (pasta, tag) leva também a marca do id.
  const campos = (bloco) => (Array.isArray(bloco) ? [["", bloco]] : Object.entries(bloco).filter(([k]) => k !== "updatedAt"));
  const marcas = (bloco) => campos(bloco).map(([k, v]) => (Array.isArray(v) ? v.map((x) => marca(k, id(x), x) + (obj(x) ? marca(k, id(x)) : "")).join("")
    : obj(v) ? Object.keys(v).map((x) => marca(k, x, v[x])).join("") : marca(k, "", v))).join("");

  // Anota o que a conta conhece do pedaço. A marca leva no máximo metade do lugar que
  // há: pasta e venda gravam na hora, e não têm como pedir o dela (ver cabe). Nem a
  // data coube: fica a anotação de antes, e a edição soma de novo.
  function anota(n, de, bloco, somada) {
    const falta = leNota();
    const poe = (m, sobra) => { falta[n] = somada ? [de, m, somada] : m === 0 ? de : [de, m]; return grava(chave, JSON.stringify(falta) + " ".repeat(sobra)); };
    const m = marcas(bloco);
    if (!poe(m, m.length) || !poe(m, 0)) poe(0, 0);
  }

  // `tinha(campo, qual, item)`: a conta conhecia esse item assim? `novo`: o bloco
  // daqui é o mais novo dos dois.
  function junta(aqui, la, tinha, novo) {
    const out = Array.isArray(la) ? null : { ...la };
    const escolhe = (k, i, a, l) => (tinha(k, i, l) ? a : tinha(k, i, a) ? l : novo ? a : l);
    function campo(k, a, l) {
      if (Array.isArray(a) && Array.isArray(l)) {
        const meus = new Map(a.map((x) => [id(x), x])), dela = new Map(l.map((x) => [id(x), x]));
        // Pasta que a conta também tem e que não estava no pedaço nasceu aqui de
        // novo, com o nome de fábrica (a de venda padrão): vale a da conta.
        const item = (i) => (!meus.has(i) || (obj(dela.get(i)) && !tinha(k, i)) ? dela.get(i) : escolhe(k, i, meus.get(i), dela.get(i)));
        const fila = [...meus.keys()].filter((i) => dela.has(i)); // a ordem dada aqui, nos lugares que eles têm lá
        return [...dela.keys()].map((i) => item(novo && meus.has(i) ? fila.shift() : i))
          .concat([...meus].filter(([i, x]) => !dela.has(i) && (!tinha(k, i, x) || (!obj(x) && vive(x)))).map(([, x]) => x)); // conhecido e fora da conta: apagaram lá
      }
      if (!obj(a) || !obj(l) || Array.isArray(a) || Array.isArray(l)) return escolhe(k, "", a, l);
      const mapa = { ...l };
      Object.keys(a).forEach((i) => { if (i in l) mapa[i] = escolhe(k, i, a[i], l[i]); else if (!tinha(k, i, a[i])) mapa[i] = a[i]; });
      return mapa;
    }
    if (!out) return campo("", aqui, la);
    // Venda e slab moram no mapa, e a lista é só a ordem das chaves. Apagada lá e
    // mudada aqui, a venda fica: a chave dela também, senão nenhuma tela a mostra.
    const vive = (i) => Object.values(out).some((v) => obj(v) && !Array.isArray(v) && i in v);
    const lista = (x) => Array.isArray(x[1]);
    campos(aqui).sort((x, y) => lista(x) - lista(y)).forEach(([k, v]) => { out[k] = k in la ? campo(k, v, la[k]) : v; });
    return out;
  }

  // O que já estava aqui, como ficou na nuvem, sem o que é novo lá (foi o que não
  // coube). O novo que um item daqui cita vem junto: sem a pasta pra onde a venda
  // foi movida, a tela de Vendas a punha de volta na primeira. A data segue a
  // daqui: um pedaço não é o bloco inteiro.
  function recorta(novo, daqui) {
    const lista = (l, tinha, citados) => {
      const tem = new Set((Array.isArray(tinha) ? tinha : []).map(id));
      return l.filter((x) => tem.has(id(x)) || citados.includes(JSON.stringify(id(x))));
    };
    if (Array.isArray(novo)) return lista(novo, daqui, "");
    const out = {};
    Object.keys(novo).forEach((k) => {
      if (Array.isArray(novo[k]) || !(k in daqui)) return;
      out[k] = obj(novo[k]) && obj(daqui[k]) ? Object.fromEntries(Object.entries(novo[k]).filter(([x]) => x in daqui[k])) : novo[k];
    });
    const citados = JSON.stringify(out);
    Object.keys(novo).forEach((k) => {
      if (!Array.isArray(novo[k])) return;
      const l = lista(novo[k], daqui[k], citados);
      if (k in daqui || l.length) out[k] = l;
    });
    if (daqui.updatedAt) out.updatedAt = daqui.updatedAt; else delete out.updatedAt;
    return out;
  }

  window.TCGSemEspaco = {
    // As linhas acabaram de descer. Cada uma traz uma cópia dos blocos, e um envio
    // pela metade deixa uma delas pra trás: a soma parte sempre da mais nova. Quem
    // escolhe é o mergeData, que já troca os ids de carta aposentados.
    desceu(uid, baixadas, falta) {
      const todas = Object.values(baixadas), nomes = Object.keys(falta || {});
      const so = (l) => Object.fromEntries(nomes.flatMap((n) => [n, n + "Meta"]).filter((k) => l[k]).map((k) => [k, l[k]]));
      const nova = nomes.length ? todas.reduce((m, l) => mergeData(m, so(l)), {}) : {};
      chave = "tcg-sync-falta-" + uid;
      nota = falta || {};
      linhas = new Set(todas);
      feitos = {};
      conta = Object.fromEntries(nomes.map((n) => [n, nova[n] ? nova : null]));
    },
    // `saida` é o que o mergeData decidiu entre este aparelho e uma linha da conta.
    // Nos blocos anotados quem decide é aqui: editado desde a anotação, soma; senão,
    // vale o da conta. Não importa qual é o mais novo: o outro aparelho pode ter
    // mexido depois, ou o relógio daqui estar atrasado. A data fica maior que as
    // duas, pra soma vencer nos outros aparelhos.
    soma(saida, aqui, linha) {
      if (!linhas.has(linha)) return;
      Object.keys(conta).forEach((n) => {
        const la = conta[n];
        if (!la) return;
        const de = data(aqui, n), deLa = data(la, n), [antes, m, somada = 0] = partes(nota[n]);
        let f = feitos[n];
        if (!f || (de !== f.de && de !== f.para)) { // f.para: a soma coube e já está no disco
          // Favorito antigo, sem data nos dois lados, o sync une: aqui também.
          const semData = !de && !deLa && Array.isArray(la[n]);
          const voltou = deLa < somada;
          const editado = aqui[n] && (de !== antes || semData || voltou);
          const tem = typeof m === "string" && !voltou && new Set(m.match(/.{7}/g));
          // Sem as marcas (não couberam, ou o arquivo não tinha baixado), ou com a
          // conta mais velha que elas: havia pedaço aqui, e no item dos dois fica o
          // do bloco mais novo.
          const tinha = (k, i, x) => (tem ? tem.has(marca(k, i, x)) : x === undefined && antes > 0);
          const bloco = editado ? junta(aqui[n], la[n], tinha, voltou || de > deLa) : la[n];
          // A conta já tem tudo isto: a data fica. Subindo a cada soma, quem confere
          // antes de sair da conta nunca veria os dois lados iguais.
          const mudou = editado && texto(bloco) !== texto(la[n]);
          const para = !semData && (mudou || deLa <= de) ? Math.max(de, deLa, somada) + 1 : deLa;
          f = feitos[n] = { de, aqui: aqui[n], editado, para, linha: Array.isArray(bloco)
            ? { [n]: bloco, ...(para && { [n + "Meta"]: { ...la[n + "Meta"], updatedAt: para } }) } : { [n]: { ...bloco, updatedAt: para } } };
        }
        Object.assign(saida, f.linha);
      });
    },
    // Toda linha que sobe leva o bloco inteiro. A de um jogo que a conta ainda não
    // tem é montada com o que está no disco, e levaria só o pedaço.
    completa(sobem) {
      const falta = leNota();
      Object.keys(feitos).forEach((n) => { if (n in falta) Object.values(sobem).forEach((l) => Object.assign(l, feitos[n].linha)); });
      enviados.set(sobem, { nota, feitos });
    },
    // Envio confirmado: a conta já conhece o que foi editado aqui até a hora da soma
    // que ELE levou. Se a anotação mudou de lá pra cá, outra conversa (ou outra aba)
    // confirmou coisa mais nova, e é a dela que vale.
    subiu(sobem) {
      const envio = enviados.get(sobem), falta = leNota();
      if (envio) Object.entries(envio.feitos).forEach(([n, f]) => { if (f.editado && n in falta && mesma(falta[n], envio.nota[n])) anota(n, f.de, f.aqui, f.para); });
    },
    // Não coube no armazenamento: cabe no lugar das marcas? Se nem assim, elas voltam.
    cabe(k, v) {
      const cheia = chave && localStorage.getItem(chave);
      if (!cheia) return false;
      const falta = leNota();
      Object.keys(falta).forEach((n) => { if (falta[n][1]) falta[n][1] = 0; });
      return grava(chave, JSON.stringify(falta)) && (grava(k, v) || !grava(chave, cheia));
    },
    // Põe em dia o pedaço que ninguém editou desde a soma, e as marcas dele.
    recorta(uid, falta) {
      chave = "tcg-sync-falta-" + uid;
      const daqui = localSnapshot(), anotado = leNota();
      falta.forEach((novo, n) => {
        const tinha = daqui[n], de = data(daqui, n), antes = anotado[n];
        if (antes === undefined) return;
        if (!tinha) { grava(chave, JSON.stringify({ ...leNota(), [n]: 0 })); return; } // o pedaço saiu do aparelho (troca de conta)
        // Lista sem data não tem como mostrar que mudou: só o envio confirmado a marca.
        if (de !== partes(antes)[0] || (!de && Array.isArray(tinha))) return;
        // Conversa atrasada: outra já pôs na conta uma edição que esta não viu.
        if (data(novo, n) < (partes(antes)[2] || 0)) return;
        const pedaco = recorta(novo[n], tinha);
        anota(n, de, grava(SYNC_KEYS[n], JSON.stringify(pedaco)) ? pedaco : tinha, partes(antes)[2]);
      });
    }
  };
})();
