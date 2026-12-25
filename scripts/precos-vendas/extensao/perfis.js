// Perfis de set do coletor de vendas (2026-12-08). O nucleo.js nasceu pro
// One Piece Carddass Hyper Battle: número com letra (C04, S75, FP31), termo
// ハイパーバトル e o classificador dos Stages/Grand Box. Outro jogo vintage
// tem outro jeito de escrever o título; em vez de encher o nucleo.js de
// "se for tal jogo", cada jogo ganha um PERFIL aqui, e a lista do
// scripts/precos-vendas/lista.mjs diz qual usar ({ perfil: "dbc", ... }).
// Lista sem perfil (Hyper Battle) segue exatamente como antes.
//
// Um perfil tem:
//   numero              regex do número impresso (o leLista confere a lista)
//   consulta(fonte, c)  a busca de UMA carta no 130point e no Mercari
//   termo(fonte, cards) o termo da varredura do Yahoo (LOJAS.varre) e das
//                       fatias de data do 130point (LOJAS.datas)
//   ajusta(S)           troca o que precisar da coleta (criaColeta): o
//                       classificador, o achador de números etc.
//
// Script clássico, carregado DEPOIS do nucleo.js (manifest, popup.html e os
// testes), pelo mesmo motivo do nucleo.js: content script não carrega módulo.
(function (raiz) {
  "use strict";
  const N = raiz.SLVNucleo;
  if (!N || !N.PERFIS) return;

  // --- Dragon Ball Carddass 本弾 (Bandai, 1988–1997): jogo dbc ---
  // Medido em 2026-12-08 no 第1弾 (dbc-h01, 1988), com as notas na pasta da
  // sessão "COLETOR PREÇOS" (dbc-h01-medicao.md):
  //   - O número vem de mil jeitos: "No.2", "No2", "NO.1", "⑤" (o NFKC vira
  //     "5"), "36番", ou solto junto do nome ("39 ランチ", "ランチ 30",
  //     "4ピッコロ大魔王"). Número solto só vale colado no nome de uma carta da
  //     lista: senão "1弾", "24枚" e "42種" virariam carta.
  //   - O número sozinho NÃO diz o set: o 第17弾 (1993), o 第26弾 (1996, GT) e
  //     o 特別弾 (1997) recomeçam do 1, e o 孫悟空 repete até o nome no mesmo
  //     número. Super Battle, Visual Adventure e Barcode Wars também começam
  //     do 1. E o próprio 第1弾 foi reeditado: 1990 (リメイク90), 1995,
  //     2008 (Complete Box), REMIX, Premium set, 30th (ミニ台紙). As Prism
  //     ainda têm o 究極博版, com "1988" impresso: sai pelo nome.
  //   - O que separa o original de tudo isso é o ANO impresso, que o anúncio
  //     quase sempre põe no título ("1988年製 初版"). Por isso a busca de
  //     toda loja leva o ano do set, e título com OUTRO ano é descartado.
  //     Título sem ano nenhum só fica se disser o 弾 ou o nome da carta (no
  //     Mercari a busca casa também na descrição, então o ano está lá).
  //   - O 本弾 INTEIRO (h01 a h31, 2026-12-25) vai numa lista só: o número sai
  //     do título, e o set, do 弾 ou do ano escritos nele. Os sets que repetem
  //     um número estão separados por três anos ou mais (menos o 特別弾, de
  //     1997, contra o GT de 1996), então o ano do anúncio aponta um só; vale
  //     um ano de folga, porque o copyright impresso é o do ano anterior nos
  //     sets do começo do ano. Sem 弾 nem ano, o título não diz a carta.
  //   - Spam de busca no fim do título ("★検索★ カードダス PPカード",
  //     "(検索用:1988年 …)") sai antes de classificar.
  const KANJI = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
  // "一" → 1, "十二" → 12, "二十一" → 21: o que aparece em "第N弾".
  const kanjiNum = (s) => {
    if (/^\d+$/.test(s)) return +s;
    const i = s.indexOf("十");
    if (i < 0) return s.length === 1 && KANJI[s] ? KANJI[s] : NaN;
    const dez = i === 0 ? 1 : KANJI[s.slice(0, i)];
    const un = i + 1 < s.length ? KANJI[s.slice(i + 1)] : 0;
    return dez && un !== undefined ? dez * 10 + un : NaN;
  };
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  // Ordem do 弾 pela etiqueta do set (h01 → 1, h17 → 17).
  const ordemDo = (c) => +String(c.s || "").replace(/\D/g, "") || 0;

  N.PERFIS.dbc = {
    numero: /^\d{1,3}$/,
    // Uma busca por NOME + ano (o Mercari devolve 120 por página, ordem do
    // anúncio: "ドラゴンボール カードダス 1988 ヤムチャ" cobre o ano inteiro,
    // e o termo sem nome cobre só ~8 semanas). Cartas com o mesmo nome
    // (seis 孫悟空 no 第1弾) dividem a busca: o laço reaproveita.
    consulta(fonte, c) {
      if (fonte === "mercari") return "ドラゴンボール カードダス " + c.ano + " " + (c.jp || "No." + c.n);
      return "dragon ball carddass " + c.ano;
    },
    // Yahoo: varre o termo com o ano (第1弾: 392 vendas em 180 dias, 4
    // páginas). O "本弾" no lugar do ano daria o 本弾 inteiro (5.185, 52
    // páginas) e perderia o título que não escreve "本弾".
    // 130point (fatias de data, 2026-12-08): o termo em inglês da busca por
    // carta. É no eBay; o termo em japonês quase não acha nada lá.
    termo(fonte, cards) {
      const anos = {};
      for (const c of cards) anos[c.ano] = (anos[c.ano] || 0) + 1;
      const ano = Object.keys(anos).sort((a, b) => anos[b] - anos[a])[0];
      if (fonte === "130point") return "dragon ball carddass " + ano;
      return "ドラゴンボール カードダス " + ano;
    },
    ajusta(S) {
      // NFKC + maiúsculas, sem o spam de busca do fim do título.
      S.N = (s) => (s || "").normalize("NFKC").toUpperCase().replace(/[\s(（【\[★☆]*検索.*$/, "");
      S.pad = (n) => String(+n);
      // Nome em inglês só como palavra inteira ("NAM" não é o "NAMEK"); o
      // japonês não tem espaço entre as palavras, vale como está.
      const reNome = (jp, en) => [jp && esc(S.N(jp)), en && "(?<![A-Z])" + esc(S.N(en)) + "(?![A-Z])"].filter(Boolean);
      const nomes = [...new Set(S.cards.flatMap((c) => reNome(c.jp, c.en)))].sort((a, b) => b.length - a.length);
      const varios = new Set(S.cards.map((c) => c.s)).size > 1;
      const especial = (c) => ordemDo(c) === 31, eGt = (c) => ordemDo(c) >= 26;
      S.serie = (c) => c.s;
      // Medido em 500 vendas (2026-12-25): a foto acerta menos que no Naruto
      // (muito prisma, muito 孫悟空); com este corte, sobra 1 erro em ~270.
      S.corteFoto = { nota: 0.5, folga: 0.13 };
      // O 第1弾 voltou em 1990 e em 1995 com a mesma arte: a foto não separa, só
      // o título que diz 1988, 初版 ou 第1弾 (fotos.mjs).
      S.fotoServe = (c, t) => ordemDo(c) !== 1 || /1988|初版|初弾|(?<![0-9])1\s*弾|第一弾/.test(S.N(t));
      S.escreve = (c) => (especial(c) ? "特別弾" : "第" + ordemDo(c) + "弾") + " No." + c.n;
      // O ano escrito no título é o deste set? O mais perto entre os sets que têm
      // o mesmo número, com um ano de folga; no 第1弾, reeditado em 1990 e 1995,
      // só o ano dele.
      const anoServe = (y, c) => {
        if (!varios || ordemDo(c) === 1) return y === c.ano;
        // 1995 com número até 42 é a reedição do 第1弾, e não o GT de 1996.
        if (y === 1995 && ordemDo(c) >= 26) return false;
        const d = Math.abs(y - c.ano);
        return d <= 1 && !S.cards.some((x) => x !== c && S.pad(x.n) === S.pad(c.n) && x.s !== c.s && Math.abs(x.ano - y) <= d);
      };
      // Sem 弾 nem ano, o número ainda pode dizer o set: do 1 ao 650 a contagem é
      // corrida, e o 454 só existe no 第11弾. Número que se repete precisa do
      // "本弾" e do nome desta carta, sem o nome de nenhuma das homônimas. Vale
      // fora do 第1弾, que tem reedição.
      const porNumero = new Map();
      for (const c of S.cards) porNumero.set(S.pad(c.n), [...(porNumero.get(S.pad(c.n)) || []), c]);
      // Medido contra a foto (2026-12-25): 867 de 890 vendas batem, e os erros
      // eram a dupla pelo solo ("No.43 悟空＆悟飯＆悟天" pela No.43 悟空); por isso
      // o título não pode citar personagem que a carta não tem.
      const citados = [...new Set(S.cards.flatMap((c) => S.N(c.jp || "").split(/[&・\s]|VS/)))].filter((n) => n.length > 1);
      const soOsDela = (t, c) => citados.every((n) => !t.includes(n) || S.N(c.jp).includes(n) || n.includes(S.N(c.jp)));
      const numeroDizOSet = (t, c, nome) => {
        if (!varios || ordemDo(c) === 1) return false;
        const outras = porNumero.get(S.pad(c.n)).filter((x) => x.s !== c.s), hondan = /本弾/.test(t);
        return outras.length ? hondan && nome && soOsDela(t, c) && !outras.some((x) => S.temNome(t, x)) : hondan || nome;
      };
      const nomeRe = nomes.length ? nomes.join("|") : "(?!)";
      S.temNome = (t, c) => reNome(c.jp, c.en).some((r) => new RegExp(r).test(t));
      // Número solto ANTES do nome: sem dígito, letra ou ponto colado na
      // frente ("ARS9 孫悟空" é a nota, "NO.6" já foi pego acima). A barra é
      // o separador de um vendedor do Yahoo ("本弾/6/神龍/第1弾"). O número
      // da PARTE não conta: "Part 1 Shenron #6" no eBay é a carta 6 (2026-12-08).
      const antes = new RegExp("(?<![0-9A-Z.])(?<!(?:PART|VOL|VOLUME|SERIES|パート)\\s*\\.?\\s*)(\\d{1,3})\\s*[:./、]?\\s*(?:" + nomeRe + ")", "g");
      const depois = new RegExp("(?:" + nomeRe + ")\\s*/?\\s*(\\d{1,3})(?![0-9])", "g");
      // Todos os números de carta do título (já normalizado), sem repetir.
      S.nums = (t) => {
        const out = [];
        for (const m of t.matchAll(/(?<![A-Z])(?:NO|#)\s*\.?\s*(\d{1,3}(?:\s*[.,、・&/]\s*\d{1,3})*)(?![0-9])/g)) out.push(...m[1].split(/\s*[.,、・&/]\s*/));
        for (const m of t.matchAll(/(?<![0-9])(\d{1,3})\s*番/g)) out.push(m[1]);
        for (const m of t.matchAll(antes)) out.push(m[1]);
        for (const m of t.matchAll(depois)) out.push(m[1]);
        return [...new Set(out.map((x) => String(+x)))];
      };
      S.alvo = (n) => ({ test: (t) => S.nums(t).includes(S.pad(n)) });

      // Outro produto, outra linha ou outro 弾 no título.
      S.outroSet = (t, c) => {
        const carddass = /カードダス|CARDDASS/.test(t);
        if (/スーパーバトル|SUPER ?BATTLE|ビジュアルアドベンチャー|VISUAL ?ADVENTURE|バーコード|BAR ?CODE|PP ?カード|P\.P\.? ?カード|PP ?CARD|ミニカード|MINI ?CARD|ハーフ|ジャンボ|JUMBO|シール|STICKER|森永|MORINAGA|ウエハース|WAFER|ナガサキヤ|旅カード|エポック|EPOCH|ヒーローズ|HEROES|フュージョンワールド|FUSION ?WORLD|カードゲーム|データカードダス|DATA ?CARDDASS|ICカードダス|IC ?CARDDASS|爆裂|ブースター|BOOSTER|めちゃんこ/.test(t)) return true;
        // "67 クウラ ... アマダ 551" (Yahoo): junto vem uma PP Card da Amada.
        if (/アマダ\s*(?:NO\.?\s*)?\d/.test(t)) return true;
        if (/特別弾/.test(t) !== especial(c) && (/特別弾/.test(t) || varios)) return true;
        if (!eGt(c) && /(?<![A-Z])GT(?![A-Z])/.test(t)) return true;
        if (/アマダ|AMADA/.test(t) && !carddass) return true;
        // "Card Game" em inglês com Carddass do lado é só descrição do vendedor
        // ("... 初版 Dragon Ball Card Game Carddass", No.2 no Yahoo, 2026-12-08).
        if (/CARD ?GAME/.test(t) && !carddass) return true;
        const ordem = ordemDo(c);
        for (const m of t.matchAll(/(\d{1,2}|[一二三四五六七八九十]+)\s*弾/g)) if (kanjiNum(m[1]) !== ordem) return true;
        for (const m of t.matchAll(/(?:PART|パート|VOL|SERIES)\s*\.?\s*(\d{1,2})(?![0-9])/g)) if (+m[1] !== ordem) return true;
        return false;
      };

      S.classifica = (titulo, c) => {
        const t = S.N(titulo);
        const ns = S.nums(t);
        if (!ns.includes(S.pad(c.n))) return { b: "x", w: "sem-numero" };
        const nome = S.temNome(t, c);
        const anos = [...t.matchAll(/(?<![0-9])(19[89]\d|20[0-2]\d)(?![0-9円])/g)].map((m) => +m[1]);
        const anoNoTitulo = !!c.ano && anos.some((y) => anoServe(y, c));
        // Sem "Dragon Ball" no título, vale o nome da carta junto de
        // "Carddass" ou do ano: "1988 初版 カードダス No.2 孫悟空",
        // "1988年製 当時もの！No.41 カリン様（エラーカード）" (Mercari).
        if (!/DRAGON ?BALL|ドラゴンボール|(?<![A-Z])DBZ?(?![A-Z])/.test(t) && !((/カードダス|CARDDASS/.test(t) || anoNoTitulo) && nome)) return { b: "x", w: "outro-jogo" };
        if (ns.length > 1 || /(?:NO|#)\s*\.?\s*1000(?!\d)/.test(t)) return { b: "x", w: "varios-numeros" };
        // Ano, o 弾 do set ou o nome da carta: sem nenhum dos três, o
        // anúncio pode ser de qualquer set que repete o número.
        const ordem = ordemDo(c);
        const doSet = (especial(c) && /特別弾/.test(t)) || [...t.matchAll(/(\d{1,2}|[一二三四五六七八九十]+)\s*弾|初弾|(?:PART|パート|VOL|SERIES)\s*\.?\s*(\d{1,2})(?![0-9])/g)]
          .some((m) => (m[0] === "初弾" ? 1 : kanjiNum(m[1] || m[2])) === ordem);
        // Lista de um set só veio de uma busca com o ano dele: o nome basta.
        // Do 第26弾 em diante (GT) o ano não basta: "カードダス No.25 フリーザ 1996"
        // era o Super Battle reeditado. Precisa dizer GT ou 弾 (ou a foto).
        if (varios && eGt(c) && !doSet && !/(?<![A-Z])GT(?![A-Z])|弾/.test(t)) return { b: "x", w: "sem-contexto" };
        // "1995年 本弾 No.132 全員集合！" é a do 第4弾 com o ano errado: o nome no
        // título é o de outra carta de mesmo número, e não o desta.
        if (varios && !doSet && !nome && porNumero.get(S.pad(c.n)).some((x) => x.s !== c.s && S.temNome(t, x))) return { b: "x", w: "sem-contexto" };
        if (!anoNoTitulo && !doSet && (varios ? !numeroDizOSet(t, c, nome) : !nome)) return { b: "x", w: "sem-contexto" };
        const q = t.match(/(?<![A-Z0-9])(\d+)\s*-?\s*(枚|点|CARDS?\b|PCS\b)/);
        if (/\bLOTS?\b|SET OF|COMPLETE SET|FULL SET|BUNDLE|まとめ|セット|コンプ|全\s*\d*\s*種/.test(t) || (q && +q[1] >= 2 && +q[1] < 1900)
          || /(?:NO|#)\s*\.?\s*\d{1,3}\s*[〜~-]\s*(?:NO\s*\.?\s*)?\d{1,3}/.test(t)) return { b: "x", w: "lote" };
        if (S.outroSet(t, c)) return { b: "x", w: "outro-set" };
        // Ano que não é o do set: reedição (1990, 1995, 2008) ou outro set.
        if (anos.some((a) => !anoServe(a, c))) return { b: "x", w: "ano-diferente" };
        // 究極博版 (Ultimate Expo): as Prism do 第1弾 tiradas de novo pro evento,
        // com "1988" impresso. Outra tiragem com valor próprio, fora do preço
        // da original (decisão de 2026-12-08; saíram No.2 $934, No.3 $187 e $234).
        if (/リメイク|REMAKE|復刻|REPRINT|REMIX|リミックス|COMPLETE ?BOX|コンプリート ?ボックス|PREMIUM|プレミアム|30TH|ミニ台紙|ベスト ?セレクション|BEST ?SELECTION|リバイバル|REVIVAL|再販|香港|萬變咭|台湾版|韓国版|究極博|ULTIMATE ?EXPO/.test(t)) return { b: "x", w: "reedicao" };
        if (/PROXY|FAKE|REPLICA|オリカ|レプリカ|CUSTOM|複製/.test(t)) return { b: "x", w: "replica" };
        const g = t.match(/(PSA|BGS|CGC|SGC|TAG|ARS|AGS|BECKETT)\s*-?\s*(10|[1-9](?:\.5)?)(?![0-9])/);
        if (g) return { b: "g", g: (g[1] === "BECKETT" ? "BGS" : g[1]) + g[2] };
        if (/PSA|BGS|CGC|SGC|ARS|鑑定|GRADED|SLAB/.test(t)) return { b: "x", w: "graduada-sem-nota" };
        // "折れ・白欠けなし" é o contrário de dano.
        if (/ジャンク|傷あり|キズあり|打痕|DAMAGED|\bPOOR\b|HEAVILY|\bHP\b|CREASE|折れ(?!.{0,6}なし)/.test(t)) return { b: "x", w: "danificada" };
        // "製造線なし": tiragem sem a linha do fabricante no verso. As duas que
        // saíram foram ¥147 e ¥172 mil, contra ¥10 mil da comum (Mercari, 2026).
        if (/ERROR|ERRATA|MISPRINT|エラー|誤植|ミスプリ|製造線/.test(t)) return { b: "e" };
        return { b: "r" };
      };
    },
  };

  // --- SDガンダム カードダス 本弾 (Bandai, 1988–1992): jogo gcd ---
  // Medido em 2026-12-09 no 第1弾 (gcd-wd01, 1988), com as notas na pasta da
  // sessão "COLETOR PREÇOS" (gcd-wd01-medicao.md):
  //   - O número do 本弾 é ÚNICO do 第1弾 ao 第13弾 (1–537; o 第2弾 começa no
  //     42). Quem recomeça do 1 são as OUTRAS linhas (外伝, 戦国伝, 聖伝,
  //     Gガンダム), outros produtos da mesma época ("SD戦国武将列伝 パート1
  //     No.2", 1988) e as cartas novas que os vendedores marcam com "本弾" no
  //     título (Gジェネ エターナル, セレクション). Por isso número de 1 a 41
  //     só vale com o NOME daquela carta no título, ou com o 第1弾 do lado.
  //   - O número vem como "No.1", "№502", "①" (o NFKC resolve), "❷"/"❻" (o
  //     círculo NEGATIVO, que o NFKC não resolve: tabela abaixo), "4’ サザビー"
  //     (apóstrofo de um vendedor do Mercari), "/4/" (barra de um do Yahoo)
  //     ou solto junto do nome ("18 アムロ", "νガンダム①"). O círculo vira
  //     "No.N" na normalização: "νガンダム 当時物 プリズム ②" é a carta 2.
  //   - O código do modelo vem no título o tempo todo ("MSN-02 ジオング",
  //     "RX-93 νガンダム", "MS-06R-2", "HP150"): sai ANTES de ler o número,
  //     senão "MSN-02" vira a carta 2.
  //   - νガンダム (1 e 2) e ジオング (5 e 6) repetem o nome no mesmo set: sem
  //     o número, não dá pra saber qual, e o anúncio fica de fora.
  //   - Reedição do 本弾: 20th, 30th com ミニ台紙, LIMITED3000, コンプリート
  //     ボックス. "カードダス20" é o nome da máquina de 20 ienes, não o 20th.
  // [primeiro código, número dele, quantos]: ①–⑳, ❶–❿, ➀–➉, ➊–➓, ⓫–⓴.
  const CIRC = [[0x2460, 1, 20], [0x2776, 1, 10], [0x2780, 1, 10], [0x278a, 1, 10], [0x24eb, 11, 10]];
  const circulos = (s) => s.replace(/[①-⑳❶-➓⓫-⓴]/g, (ch) => {
    const x = ch.charCodeAt(0);
    for (const [ini, base, qtd] of CIRC) if (x >= ini && x < ini + qtd) return " NO." + (x - ini + base) + " ";
    return ch;
  });
  // Grafias do nome que o anúncio usa além da do catálogo. A expressão é
  // sobre o título já normalizado (NFKC + maiúsculas: o "ν" vira "Ν").
  const APELIDOS = {
    "νガンダム": ["νガンダム", "ニューガンダム", "ν-ガンダム"],
    "シャア": ["シャア(?!専用)"],
    "ジム": ["ジム", "(?<![A-Z])GM(?![A-Z])"],
    "マチルダさん": ["マチルダ"],
    "ホワイトベース": ["ホワイト・?ベース"],
    "フラウボウ": ["フラウ"],
    "旧ザク": ["旧ザク", "ザクI(?!I)"],
    "ザク": ["(?<!旧)ザク(?!I|2|3|改|マリン|キャノン|タンク|レロ|ウォーリア|専用)"],
    "ゴッグ": ["(?<!ズ)ゴッグ"],
    "ドダイYS": ["ドダイ"],
    "マゼラアタック": ["マゼラ"],
    "ガズR": ["ガズ・?(?:R|アール)"],
    "ガズL": ["ガズ・?(?:L|エル)"],
  };
  // A busca do Mercari leva o nome curto (o anúncio não escreve "さん").
  const BUSCA = { "マチルダさん": "マチルダ", "フラウボウ": "フラウ", "ドダイYS": "ドダイ", "ガズR": "ガズ", "ガズL": "ガズ" };
  // No gcd o nome japonês às vezes está só no `name` (ボール, ズゴッグ).
  const nomeJp = (c) => c.jp || (/[ぁ-ヿ一-龯]/.test(c.en || "") ? c.en : "");

  N.PERFIS.gcd = {
    numero: /^\d{1,3}$/,
    // Uma busca por NOME + ano: "SDガンダム カードダス 1988 νガンダム" cobre o
    // ano inteiro no Mercari (71 itens), e o termo sem nome só ~3 meses.
    consulta(fonte, c) {
      const jp = nomeJp(c);
      if (fonte === "mercari") return "SDガンダム カードダス " + c.ano + " " + (BUSCA[jp] || jp || "No." + c.n);
      return "sd gundam carddass " + c.ano;
    },
    // Yahoo: "SDガンダム カードダス 1988" (124 vendas em 180 dias, 2 páginas)
    // é o termo com mais avulsa do 第1弾 por página; o "本弾" (864) vem cheio
    // de reedição e o termo sem nada (12.445) não dá pra varrer. A coleta de
    // 2026-12-09 juntou também as buscas pelos nomes das Prism (ver notas).
    termo(fonte, cards) {
      const anos = {};
      for (const c of cards) anos[c.ano] = (anos[c.ano] || 0) + 1;
      const ano = Object.keys(anos).sort((a, b) => anos[b] - anos[a])[0];
      if (fonte === "130point") return "sd gundam carddass " + ano;
      return "SDガンダム カードダス " + ano;
    },
    ajusta(S) {
      S.N = (s) => circulos(s || "").normalize("NFKC").toUpperCase().replace(/[\s(（【\[★☆]*検索.*$/, "");
      S.pad = (n) => String(+n);
      const reNomes = (c) => {
        const jp = nomeJp(c);
        if (!jp) return [];
        return (APELIDOS[jp] || [esc(jp)]).map((r) => r.normalize("NFKC").toUpperCase());
      };
      const todos = [...new Set(S.cards.flatMap(reNomes))].sort((a, b) => b.length - a.length);
      const nomeRe = todos.length ? todos.join("|") : "(?!)";
      S.temNome = (t, c) => reNomes(c).some((r) => new RegExp(r).test(t));
      // Código do modelo e HP impressos: "MSN-02", "RX-93", "MS-06R-2",
      // "AMX-004", "FA-010B", "RX 78", "HP150", "F91", "GP03".
      const semModelo = (t) => t
        .replace(/(?<![A-Z0-9])(?!NO[.\s\d])[A-Z]{1,5}\s?[-−‐ー]\s?\d[\dA-Z]*(?:[-−‐ー]\d[\dA-Z]*)*/g, " ")
        .replace(/(?<![A-Z0-9])(?:RX|MSN|MSZ|AMX|PMX|NRX|MSA|RGM|HP|F|GP)\s?\d{2,5}[A-Z0-9]*/g, " ");
      const antes = new RegExp("(?<![0-9A-Z.])(?<!(?:PART|パート|第)\\s*)(\\d{1,3})\\s*[:./、]?\\s*(?:" + nomeRe + ")", "g");
      const depois = new RegExp("(?:" + nomeRe + ")\\s*/?\\s*(\\d{1,3})(?![0-9弾枚種])", "g");
      S.nums = (t0) => {
        const t = semModelo(t0);
        const out = [];
        for (const m of t.matchAll(/(?<![A-Z])(?:NO|#)\s*\.?\s*(\d{1,3})(?![0-9])/g)) out.push(m[1]);
        for (const m of t.matchAll(/(?<![0-9])(\d{1,3})\s*番/g)) out.push(m[1]);
        for (const m of t.matchAll(/(?<![0-9A-Z.])(\d{1,3})\s*['’′]/g)) out.push(m[1]);
        for (const m of t.matchAll(/【\s*(\d{1,3})\s*】/g)) out.push(m[1]);
        for (const m of t.matchAll(/\/\s*(\d{1,3})\s*\//g)) out.push(m[1]);
        for (const m of t.matchAll(antes)) out.push(m[1]);
        for (const m of t.matchAll(depois)) out.push(m[1]);
        return [...new Set(out.map((x) => String(+x)))];
      };
      S.alvo = (n) => ({ test: (t) => S.nums(t).includes(S.pad(n)) });

      // 弾 do título (第1弾, 1弾, パート1, PART1, G1): o 第N弾 do set.
      const dansDe = (t) => [...t.matchAll(/(?:第|パート|PART|(?<![A-Z])G)\s*(\d{1,2})(?![0-9])|(\d{1,2})\s*弾|初弾/g)]
        .map((m) => (m[0] === "初弾" ? 1 : +(m[1] || m[2])));
      // Palavra de outra linha conta só fora do nome da própria carta (o
      // 第3弾 tem o No.87 武者ガンダム, o 第11弾 o 鳳凰頑駄無).
      // "量産型νガンダム ①" (ガンダムセレクション Vol.6, 閃光のハサウェイ) contém o
      // nome da carta 1: o que sobra em volta do nome é que diz o produto.
      S.outroSet = (t, c) => {
        const proprio = reNomes(c);
        const resto = proprio.length ? t.replace(new RegExp(proprio.join("|"), "g"), " ") : t;
        if (/外伝|戦国伝|武者|頑駄無|聖伝|円卓|ナイト|騎士|(?<![A-Z])G\s?ガンダム|武将列伝|ネオバトル|カードダスW|元祖|ジャンボ|JUMBO|PP\s?カード|P\.P\.?\s?カード|アマダ|AMADA|ガンダムクロス|ガン消し|BB戦士|ガシャポン|ハーフ|ミニカード|ジージェネ|Gジェネ|ETERNAL|エターナル|ジークアクス|GQUU|バンプレ|スーパーバトル|フォース|モビルパワーズ|シール|STICKER|コラボ|ミク|量産型|法術士|装着型|ハサウェイ|クスィー|Ξ/.test(resto)) return true;
        const ordem = ordemDo(c);
        return dansDe(t).some((d) => d !== ordem);
      };

      S.classifica = (titulo, c) => {
        const t = S.N(titulo);
        const ns = S.nums(t);
        if (!ns.includes(S.pad(c.n))) return { b: "x", w: "sem-numero" };
        // "カードダス" sozinho não diz o jogo: "ドラゴンボール カードダス 本弾 1弾 No.1
        // 孫悟空" (Mercari, 03/2026) passava como a carta 1. Precisa de "ガンダム"
        // ou do nome da carta, e outro jogo nomeado no título sai.
        if (/ドラゴンボール|DRAGON ?BALL|セーラームーン|聖闘士|幽☆?遊☆?白書|スラムダンク/.test(t) || !(/ガンダム|GUNDAM/.test(t) || S.temNome(t, c))) return { b: "x", w: "outro-jogo" };
        if (ns.length > 1) return { b: "x", w: "varios-numeros" };
        // Número de 1 a 41 sozinho não diz o set: precisa do nome da carta ou
        // do 第1弾 no título. O ano não basta (戦国伝 e 武将列伝 também são de 1988).
        const nome = S.temNome(t, c);
        const doSet = dansDe(t).includes(ordemDo(c));
        if (!nome && !doSet) return { b: "x", w: "sem-contexto" };
        const q = t.match(/(?<![A-Z0-9])(\d+)\s*-?\s*(枚|点|CARDS?\b|PCS\b)/);
        if (/\bLOTS?\b|SET OF|COMPLETE SET|FULL SET|BUNDLE|まとめ|セット|コンプ|全\s*\d*\s*種|大量|(?<![0-9])\d+\s*種/.test(t) || (q && +q[1] >= 2 && +q[1] < 1900)
          || /(?:NO|#)\s*\.?\s*\d{1,3}\s*[〜~-]\s*(?:NO\s*\.?\s*)?\d{1,3}/.test(t)) return { b: "x", w: "lote" };
        if (S.outroSet(t, c)) return { b: "x", w: "outro-set" };
        // Ano que não é o do set ("1980年代" é a década, não um ano).
        const anos = [...t.matchAll(/(?<![0-9])(19[89]\d|20[0-2]\d)(?![0-9円]|年代)/g)].map((m) => +m[1]);
        if (anos.some((a) => a !== c.ano)) return { b: "x", w: "ano-diferente" };
        if (/(?<![0-9])(?:20|25|30|35|40)\s?TH|周年|ミニ台紙|LIMITED|コンプリート\s?ボックス|COMPLETE\s?BOX|復刻|REPRINT|再販|リバイバル|REVIVAL|プレミアム|PREMIUM|セレクション|SELECTION|リメイク|REMAKE/.test(t)) return { b: "x", w: "reedicao" };
        if (/PROXY|FAKE|REPLICA|オリカ|レプリカ|CUSTOM|複製/.test(t)) return { b: "x", w: "replica" };
        const g = t.match(/(PSA|BGS|CGC|SGC|TAG|ARS|AGS|BECKETT)\s*-?\s*(10|[1-9](?:\.5)?)(?![0-9])/);
        if (g) return { b: "g", g: (g[1] === "BECKETT" ? "BGS" : g[1]) + g[2] };
        if (/PSA|BGS|CGC|SGC|ARS|鑑定|GRADED|SLAB/.test(t)) return { b: "x", w: "graduada-sem-nota" };
        if (/ジャンク|傷あり|キズあり|傷有|難あり|劣品|打痕|DAMAGED|\bPOOR\b|HEAVILY|CREASE|折れ(?!.{0,6}なし)/.test(t)) return { b: "x", w: "danificada" };
        if (/ERROR|ERRATA|MISPRINT|エラー|誤植|ミスプリ/.test(t)) return { b: "e" };
        return { b: "r" };
      };
    },
  };

  // --- NARUTO カードゲーム (Bandai, 2002–2006): linha nrtcg do jogo naruto ---
  // Medido em 2026-12-08 no 巻ノ壱 (nrt-s01, Vol. 1, 2002), com as notas na
  // pasta da sessão "COLETOR PREÇOS" (naruto-vol1-medicao.md):
  //   - O número é kanji da categoria + número, e é GLOBAL: o 巻ノ壱 é 作-1…22,
  //     術-1…24 e 忍-1…24, e o 巻ノ弐 continua do 作-23/術-25/忍-25. O número
  //     sozinho já diz o volume; não precisa de ano nem de 巻 no termo.
  //   - Nos títulos vem "忍-1", "忍1", "忍ー1" (traço de katakana), "作戦-16"
  //     (o 作 por extenso) e, nas promos, "PR忍-1" / "OP忍-2" (outra carta).
  //   - O mesmo número também volta em REIMPRESSÃO: com o mesmo desenho
  //     ("BANDAI 2003") e com desenho novo (o 忍-19/20/21 do 極意忍法帖, 2003;
  //     o 忍-1 do 雪姫忍法帖, 2004), que o catálogo põe à parte no set de
  //     extras. O que separa é o ano impresso: título com outro ano que não o
  //     do volume sai como reimpressão. O ano do volume vem da lista (o ano do
  //     lançamento do set): o 巻ノ弐 (fev/2003) traz "BANDAI 2003" impresso nos
  //     scans, e as tiragens de 2004 e 2005 das mesmas cartas saem (medido em
  //     2026-12-09, notas em naruto-vol2-medicao.md).
  //   - Promo que o anúncio escreve sem o "PR" ("忍-3 プロモ", "非売品") sai.
  //   - Número de TRÊS dígitos com zero na frente ("術-024", "忍-014",
  //     "作-006") é do 疾風伝 Card Game (2007): o 術-024 é o 白眼 do Neji, e o
  //     術-24 do 巻ノ壱 é o 倍化の術. Com dois ("作-01") é vendedor deste jogo
  //     escrevendo o zero, e vale.
  //   - "劇場版" / "劇場公開記念" é o 忍-1/2/3 redesenhado da folha do filme
  //     (雪姫忍法帖, 2004), carta à parte no catálogo; "忍兵法札絵巻" /
  //     "ベストセレクション" é a reimpressão da Best Selection Booster; e
  //     "韓国版" é a edição coreana: saem mesmo quando o anúncio não traz o ano.
  //     "イラスト違い" (Mercari, 忍-19/20 a ¥3.000–4.900 contra ¥30.000+ da
  //     UR) é o desenho novo do 極意忍法帖, também à parte; e "偽物" é falsa.
  //     "背景違い" / "絵違い" (Mercari, 2026-12-09: "術-29 … 風魔手裏剣・影風車
  //     (背景違い)") é outro desenho da mesma carta que o catálogo não tem:
  //     sai junto.
  const CATS = "忍|術|作戦?|依|騎士?";
  // Uma vez por título: o número com o traço que vier, sem o "戦" do 作戦.
  // Seguido de quantidade ("お色気の術 5枚") não é número de carta; "忍-1
  // 巻ノ壱" é. A promo pode vir com hífen antes da categoria ("PR-忍14").
  // Colado ("忍3") ou com hífen ("作 -8") é número; separado só por espaço
  // não: em "お色気の術 3" o 術 é o fim do nome e o 3 é a quantidade (Mercari,
  // ¥20.000 por três cartas).
  // Jogo inteiro (2026-12-10): a promo de prêmio em folha ("PR忍-1-R", "PR作
  // -2-R", do Vol. 0 e do torneio) é outra carta que a "PR忍-1" comum (¥200
  // mil contra ¥60 mil no Yahoo), e o título escreve o "-R" ("PR忍-1-R
  // うずまきナルト 箔押し"). O "-R" só conta depois de PR/OP: "忍-1 R" é a
  // raridade.
  const numeroNrt = new RegExp("(?<![A-Z])(?:(PR|OP|SP)\\s*-?\\s*)?(" + CATS + ")(?:\\s*-\\s*)?(\\d{1,3})(?![0-9])(\\s*-\\s*R(?![A-Z])|R(?![A-Z]))?(?!\\s*(?:枚|点|種|個|円|年))", "g");
  // Promo do 食玩 ("CAN-5", "CAN-001") e as da linha Coin+ ("COIN-8 ホロ"):
  // número sem categoria de kanji, único no jogo.
  const numeroLetras = /(?<![A-Z])(CAN|COIN)\s*-?\s*0*(\d{1,3})(?![0-9])/g;

  N.PERFIS.nrtcg = {
    // Volume (忍-1), promo (PR忍-1, PR忍-1-R, OP忍-2, PR騎士-1), CAN-1 e
    // COIN-1. Fora da lista ficam, pelo lista.mjs: TR-2003-A (o número não
    // aparece nos títulos), あたり-1, os 忍-n(PS) e as "-alt" do extra que
    // repetem o número de uma carta de volume.
    numero: /^(?:(?:PR|OP)?(?:忍|術|作|依|騎士?)-\d{1,3}|(?:PR|OP)(?:忍|術|作|依|騎士?)-\d{1,3}-R|(?:CAN|COIN)-\d{1,3})$/,
    // Mercari: nome + número. Só o número ("忍-1") casa qualquer 忍 com
    // qualquer 1 e a página de 120 cobre ~5 dias; com o nome, ~6 semanas na
    // carta mais vendida (春野サクラ 忍-3).
    consulta(fonte, c) {
      if (fonte === "mercari") return "NARUTO カードゲーム " + (c.jp || "").replace(/[“”"「」]/g, " ").replace(/\s+/g, " ").trim() + " " + c.n;
      return "naruto card game " + c.n.replace(/\D/g, "");
    },
    // Yahoo: o jogo inteiro (4.136 vendas em 180 dias, 42 páginas); com o 巻
    // no termo seriam 41, porque o título quase nunca diz o volume.
    termo(fonte) {
      if (fonte === "130point") return "naruto card game bandai";
      return "NARUTO カードゲーム";
    },
    ajusta(S) {
      S.personagensDo = personagensNaruto(S);
      // O nome da carta por inteiro no título, pra foto (exporta.mjs): "月読 うち
      // はイタチ" é a 術-177, e o nome dela é curto demais pra lista de
      // personagens. Nas 術/作 vale citar um personagem (quem usa a técnica);
      // o nome de outra carta junto ("螺旋丸 千鳥") é lote, e não vale.
      const semProduto = (s) => S.N(s || "").replace(/\s/g, "").replace(/カードゲーム|CARDGAME|[・･]/g, "").replace(/\(.*$/, "");
      const nomesCurtos = [...new Set(S.cards.map((x) => semProduto(x.jp)))].filter((n) => n.length > 1);
      const ehNinja = (c) => /^(?:PR|OP)?忍|^CAN|^COIN/.test(c.n);
      const tituloLimpo = (s) => S.N(s || "").replace(/[\s・･]/g, "").replace(/カードゲーム|CARDGAME/g, "");
      // Outra técnica ou missão no título da 術/作 (¥5.200 por "螺旋丸 千鳥").
      // Na carta de ninja vale: "うちはイタチ 月読" é ele usando a técnica.
      S.citaOutra = (titulo, c) => {
        const t = tituloLimpo(titulo), nome = semProduto(c.jp);
        return !ehNinja(c) && nomesCurtos.some((n) => /^[\p{Script=Han}]{2,}$/u.test(n) && t.includes(n) && !nome.includes(n));
      };
      S.citaACarta = (titulo, c) => {
        const t = tituloLimpo(titulo), nome = semProduto(c.jp);
        if (nome.length < 2 || !t.includes(nome)) return false;
        const gente = S.personagensDo(titulo).filter((p) => curtos.some((k) => p.includes(k)) && !nome.includes(p));
        const outras = nomesCurtos.filter((n) => t.includes(n) && !nome.includes(n) && !curtos.some((k) => n.includes(k)));
        return !outras.length && gente.length <= (ehNinja(c) ? 0 : 1);
      };
      // NFKC + maiúsculas; o traço de katakana (ー) ou o tipográfico entre a
      // categoria e o número vira hífen ("忍ー1" é o 忍-1).
      S.N = (s) => (s || "").normalize("NFKC").toUpperCase()
        .replace(new RegExp("(" + CATS + ")\\s*[ー‐−–—―〜~]\\s*(?=\\d)", "g"), "$1-")
        .replace(new RegExp("(PR|OP)\\s*[ー‐−–—―]\\s*(?=" + CATS + ")", "g"), "$1-");
      S.pad = (n) => String(n).replace(/作戦/, "作").replace(/騎士/, "騎").replace(/-0*(\d)/, "-$1");
      S.nums = (t) => {
        const out = [];
        for (const m of t.matchAll(numeroNrt)) out.push((m[1] || "") + m[2].replace(/^作戦$/, "作").replace(/^騎士$/, "騎") + "-" + +m[3] + (m[1] && m[4] ? "-R" : ""));
        for (const m of t.matchAll(numeroLetras)) out.push(m[1] + "-" + +m[2]);
        return [...new Set(out)];
      };
      S.alvo = (n) => ({ test: (t) => S.nums(t).includes(S.pad(n)) });
      S.outroSet = (t) => /疾風伝|SHIPPUDEN|データカードダス|DATA ?CARDDASS|ナルティメット|NARUTIMATE|カードバトル|CARD ?BATTLE|フォーメーション|FORMATION|クロス|ミッション|MISSION|ミラクルバトル|MIRACLE ?BATTLE|BORUTO|ボルト|COLLECTIBLE|CCG|語版|ENGLISH|海外(?:版|製|限定)|韓国版|台湾版|香港版|中国版|忍伝|作伝/.test(t)
        // As promos do 疾風伝 repetem o número destas, e o título nem sempre diz
        // o jogo: "PR作-4 死の予知" (¥110.000, Yahoo, 2026-12-25) é a PR作伝-4.
        || /壮烈なる疾風|暴虐なる凶風|交差する宿命|死の予知|究極連係/.test(t)
        || /(?:忍|術|作戦?|依|騎)\s*-?\s*0\d\d(?![0-9])/.test(t)
        // "CAN-001" com três dígitos é a うずまきナルト 3D da Data Carddass
        // (nrt-dc-s16, ¥30–46 mil na Mercari); a deste jogo é "CAN-1".
        || /CAN\s*-?\s*0\d\d(?![0-9])/.test(t);

      // Nome de OUTRO ninja do volume no título, sem o desta carta: número
      // trocado ("はたけカカシ 忍-2": o 忍-2 é a サスケ). Só nos 忍, que levam
      // o nome do personagem; título de 作/術 cita personagem à vontade. Nome
      // curto ("白") casaria com qualquer coisa.
      // Jogo inteiro (2026-12-10): o nome da dupla vale por partes (o 忍-306
      // é "うずまきナルト＆サクラ" no catálogo e "うずまきナルト＆春野サクラ"
      // no anúncio), e 砂漠/砂瀑 são o mesmo nome (o catálogo escreve "砂漠の
      // 我愛羅" no 忍-58 e no 忍-295, o anúncio escreve 砂瀑, como no 忍-112).
      // Sem isso, 52 vendas do 忍-306 e as do 忍-58 saíam como outra carta.
      const nomeNrt = (s) => S.N(s).replace(/砂漠/g, "砂瀑");
      const ninjas = [...new Set(S.cards.filter((x) => /^忍-/.test(x.n) && (x.jp || "").length >= 3).map((x) => nomeNrt(x.jp)))];
      S.outroNinja = (t, c) => {
        // Promo e COIN: título com ninja, e nenhum é o da carta ("うちはイタチ
        // PR忍-7" é a PR忍伝-7 do 疾風伝; "イタチ カカシ COIN-1 5-8" é lote).
        if (/^(?:PR|OP)忍|^COIN/.test(c.n)) {
          const meus = S.personagensDo(c.jp), dele = S.personagensDo(t);
          return meus.length > 0 && dele.length > 0 && !dele.some((d) => meus.some((m) => d.includes(m) || m.includes(d)));
        }
        if (!/^忍-/.test(c.n)) return false;
        const tt = t.replace(/砂漠/g, "砂瀑"), proprio = nomeNrt(c.jp);
        if (proprio.split(/[&・]/).every((p) => tt.includes(p.trim()))) return false;
        return ninjas.some((nm) => nm !== proprio && tt.includes(nm));
      };

      // Reimpressão à venda (nucleo.js → S.reimpressoes; decisão do Fernando
      // em 2026-12-10, notas em naruto-cg-todo-regras.md). Venda de
      // reimpressão = avulsa com outro ano no título, ou com 復刻/再販/再録/
      // REPRINT mesmo sem ano (o "復刻版" do Mercari não escreve o ano). Com
      // 3 ou mais em 365 dias, somando as lojas, o título sem ano só vale com
      // 初期/当時/パック版/初版 ou com o ano do volume. Abaixo de 3 o "sem
      // ano" continua valendo: 1 ou 2 reimpressões não bastam pra dizer que
      // o anúncio sem ano é delas (o 忍-129, com uma reimpressão à venda,
      // perderia 118 das 124 vendas).
      S.corteReimpressao = 3;
      S.ehReimpressao = (titulo, c) => {
        const cl = S.classifica(titulo, c);
        return cl.w === "ano-diferente" || (cl.w === "reedicao" && /復刻|再販|再録|REPRINT/.test(S.N(titulo)));
      };
      S.temMarca = (titulo, c) => {
        const t = S.N(titulo);
        return !!(c.ano && t.includes(String(c.ano))) || /初期|当時|パック版|初版/.test(t);
      };

      S.classifica = (titulo, c) => {
        const t = S.N(titulo);
        const ns = S.nums(t);
        if (!ns.includes(S.pad(c.n))) return { b: "x", w: "sem-numero" };
        if (!/NARUTO|ナルト/.test(t)) return { b: "x", w: "outro-jogo" };
        // "忍-19,20,21,22,23" e "忍-16・17": os números seguintes vêm sem a
        // categoria (Yahoo, ¥202.000 pelos cinco UR).
        if (ns.length > 1 || /(?:忍|術|作)-?\d{1,3}\s*[.,、・〜~]\s*\d/.test(t)) return { b: "x", w: "varios-numeros" };
        const q = t.match(/(?<![A-Z0-9])(\d+)\s*-?\s*(枚|点|CARDS?\b|PCS\b)/);
        if (/\bLOTS?\b|SET OF|COMPLETE SET|FULL SET|BUNDLE|まとめ|セット|コンプ|全\s*\d*\s*種|(?<![0-9])[2-9]\s*種/.test(t) || (q && +q[1] >= 2 && +q[1] < 1900)) return { b: "x", w: "lote" };
        if (S.outroSet(t, c)) return { b: "x", w: "outro-set" };
        if (S.outroNinja(t, c)) return { b: "x", w: "outra-carta" };
        // "PR忍-1 箔押し" sem o "-R" é a de prêmio (o 忍 em folha), e não a
        // comum: ¥360.000 e ¥300.100 contra ¥50 mil (Mercari, 2026-12-25). O
        // "箔なし"/"箔無し" é o vendedor da comum dizendo que ela não é a -R.
        if (/箔(?!\s*(?:な|ナ|無))/.test(t) && S.cards.some((x) => x.n === c.n + "-R")) return { b: "x", w: "outra-carta" };
        // Produto lacrado, folha de expansão, starter e 台紙 (a cartela de
        // brinde) não são a carta avulsa. "パック" sozinho fica: "パックから
        // 出したばかり" é carta avulsa.
        // O Mercari corta o título na 40ª letra: "作-83 未開" é 未開封 (¥15.000
        // pelo pacote de wafer, contra ¥1.000 da carta). E a cartela de apoio
        // ("カードスタンド … CAN-6") não é a carta.
        if (/未開封|未開$|BOX|ボックス|台紙|シート|SHEET|ファイル|スターター|STARTER|デッキ|DECK|カードスタンド/.test(t)) return { b: "x", w: "outro-produto" };
        // A promo de verdade (PR/OP/CAN/COIN no número) é anunciada como
        // プロモ/非売品; nela isso não tira a venda.
        if (!/^(?:PR|OP|CAN|COIN)/.test(c.n) && /プロモ|PROMO|非売品|NOT FOR SALE|景品|大会/.test(t)) return { b: "x", w: "promo" };
        // Ano que não é o do volume: reimpressão (2003 de mesmo desenho, as de
        // desenho novo de 2003, 2004 e 2006) ou outra carta. Promo e extra não
        // têm ano na lista (ano 0): o ano do título é o da própria carta.
        const anos = [...t.matchAll(/(?<![0-9])(20[0-2]\d)(?![0-9円])/g)].map((m) => +m[1]);
        if (c.ano && anos.some((a) => a !== c.ano)) return { b: "x", w: "ano-diferente" };
        if (/復刻|REPRINT|再販|再録|リメイク|劇場版|劇場公開|雪姫|極意|忍法帖|忍兵法札絵巻|ベストセレクション|BEST SELECTION|イラスト違|背景違|絵違/.test(t)) return { b: "x", w: "reedicao" };
        if (/PROXY|FAKE|REPLICA|オリカ|レプリカ|CUSTOM|複製|偽物/.test(t)) return { b: "x", w: "replica" };
        // "【ARS鑑定7】" (Yahoo) e "PCG9" também são nota.
        const g = t.match(/(PSA|BGS|CGC|SGC|TAG|ARS|AGS|PCG|BECKETT)\s*(?:鑑定)?\s*-?\s*(10|[1-9](?:\.5)?)(?![0-9])/);
        if (g) return { b: "g", g: (g[1] === "BECKETT" ? "BGS" : g[1]) + g[2] };
        if (/PSA|BGS|CGC|SGC|ARS|PCG|鑑定|GRADED|SLAB/.test(t)) return { b: "x", w: "graduada-sem-nota" };
        // Além das grafias do dbc, as do Yahoo/Mercari do Naruto: "［傷有り］",
        // "【訳あり】", "【ダメージ品】", "傷多め", "目立つ傷みあり", "難あり" e, no
        // 巻ノ弐, "裏面劣化品" (verso gasto, ¥800 contra ¥1.100 da 忍-41 boa).
        if (/ジャンク|傷あり|キズあり|傷有|キズ有|傷多|傷み|劣化|難あり|難有|訳あり|訳アリ|ダメージ|打痕|DAMAGED|\bPOOR\b|HEAVILY|\bHP\b|CREASE|折れ(?!.{0,6}なし)/.test(t)) return { b: "x", w: "danificada" };
        if (/ERROR|ERRATA|MISPRINT|エラー|誤植|ミスプリ/.test(t)) return { b: "e" };
        return { b: "r" };
      };
    },
  };

  // --- データカードダス ナルティメットカードバトル (Bandai, 2005–2007): linha dc do jogo naruto ---
  // Medido em 2026-12-08 no 第3弾 (nrt-dc-s03), com as notas na pasta da
  // sessão "COLETOR PREÇOS" (naruto-dc-s03-medicao.md):
  //   - O código é "DN-066T": o T é a estreia, e a carta que volta em outro
  //     弾 ganha o 弾 no sufixo (DN-001T3, DN-066T4, DN-079T5) ou a folha de
  //     combo (DN-001TJ, DN-012TC2). No catálogo a estreia fica sem o T
  //     ("DN-066") e o retorno com o sufixo ("DN-001T3"); o DN-051T/052T do
  //     第3弾 repete até o código da estreia no 第2弾 (só o holo muda).
  //   - O título quase nunca escreve o sufixo: 0 "T3" em 300 vendas do Yahoo
  //     e no Mercari; quem escreve põe "DN-0xxT" pra tudo. O retorno tem o
  //     mesmo nome, raridade, técnica e poder da original, então o título não
  //     separa a tiragem.
  //   - Regra (decisão do Fernando, 2026-12-08, segunda rodada): a carta vale
  //     em QUALQUER tiragem do mesmo número: "DN-0xxT" sem marca, T3, T4, T5,
  //     "4弾", "第2弾"… Vale pra estreia e pro retorno, e é o padrão do Data
  //     Carddass daqui pra frente (os próximos 弾 herdam pelo perfil). Antes,
  //     no mesmo dia, a estreia só contava sem marca de outro 弾 e o retorno
  //     só com "T3"/"3弾" no título; como quase ninguém escreve o sufixo, os
  //     24 retornos do 第3弾 ficavam sem preço. Continuam fora: folha de combo
  //     (TJ/TK/TC2/TCb e "背景違い", outro produto), sample, lote, graduada,
  //     danificada, Mission/Formation/Cross e promo. Só no Data Carddass: o
  //     Naruto CG, o dbc e o Hyper Battle seguem com o set separado.
  //   - "③" (Yahoo) e "1️⃣" (Mercari) são marcas de anúncio: saem antes do
  //     NFKC, senão "DN-051T③" e "DN-081T1️⃣" viram T3 e T1.
  //   - A loja chama a série de "カードゲーム" também ("うちはイタチ DN-067T
  //     爆レア NARUTO カードゲーム", Mercari): não é o Card Game de 2002.
  //   - Marcas que a coleta viu e a regra não usa (a tiragem não importa
  //     mais): o ano ("【2005】" × "【2006】", um vendedor do Mercari) e a cor
  //     do foil ("赤箔押し仕様", "金箔").
  //
  // O jogo INTEIRO desde 25/12/2026: a numeração de cada série é própria e não
  // se repete (NM- Mission, NC- cartas de plástico, NF- Formation, NX- Cross, e
  // as promos DNP-, DMP-, NFP-, NXP-, NA-…), então o código diz sozinho a carta
  // e a série. A palavra da série no título não vale pra elas: "ナルティメット
  // カードバトル" virou o nome do jogo todo nos anúncios ("カードバトル うちは
  // イタチ NX-130"), e há quem troque ("自来也 ナルティメットクロス NF-098").
  const numeroDc = /(?<![A-Z0-9])(DN)\s*[-‐−–—―ー]?\s*(\d{1,3})(T(?:C\s?\d|CB|J|K|\d(?!\s*(?:枚|点|種|個|円|年)))?)?(?![0-9])/g;
  // As outras séries. NA, NC, CAN e JF são curtos demais pra ler sem o hífen.
  const numeroSerie = /(?<![A-Z0-9])(?:(DNP|DMP|NM|NFPF|NFP|NFF|NFC|NFM|NF|NXPF|NXP|NX|VJCF)\s*[-‐−–—―ー.]?|(NA|NC|CAN|JF)\s*[-‐−–—―ー])\s*(?:(MAC|CAM|USJ|PH|CD)\s*[-‐−–—―ー]?\s*)?0*(\d{1,4})(?:([SJ])(?![A-Z])|T(?![A-Z0-9]))?(?![0-9])/g;
  // NX-SPⅠ…Ⅲ, NXP-SPⅠ/Ⅱ e NFM-SP: sem número (o NFKC escreve Ⅱ como II).
  const numeroSp = /(?<![A-Z0-9])(?:(NXP|NX)\s*[-‐−–—―ー]?\s*SP\s*(III|II|I|[123])|(NFM)\s*[-‐−–—―ー]?\s*SP)(?![A-Z0-9])/g;
  const promoDc = /^(?:DNP|DMP|NFP|NFPF|NXP|NXPF|NA|CAN|JF|VJCF|NX-MAC|NX-CAM)(?:-|\d|$)/;
  // O mesmo personagem com outro nome: o vendedor escreve um, a carta outro.
  const mesmaPessoa = [["うずまきナルト", "九尾のナルト", "九尾ナルト"], ["はたけカカシ", "暗部のカカシ"], ["我愛羅", "砂瀑の我愛羅"], ["黄色い閃光", "波風ミナト", "四代目火影"], ["マイトガイ", "碧い魔獣"], ["ロックリー"]];
  // Personagens do Naruto citados num texto, com o nome curto que o vendedor usa
  // ("サスケ 復讐の千鳥"). "ナルト" sozinho não conta: é o nome do jogo. Quem usa é
  // a conferência da foto (exporta.mjs).
  const curtos = ["サスケ", "イタチ", "カカシ", "サクラ", "ヒナタ", "ネジ", "シカマル", "テマリ", "カンクロウ", "自来也", "綱手", "大蛇丸", "再不斬", "鬼鮫", "デイダラ", "サソリ", "我愛羅", "キバ", "シノ", "チョウジ", "テンテン", "アスマ", "カブト", "君麻呂", "ミナト", "うずまきナルト", "九尾"];
  const personagensNaruto = (S) => {
    const limpo = (s) => S.N(s || "").replace(/[・･\s]/g, "");
    const chave = (n) => (n === "九尾" ? "うずまきナルト" : n);
    const longos = [...new Set(S.cards.map((c) => limpo(c.jp).replace(/\(.*$/, "")))].filter((n) => n.length > 2 && !curtos.some((k) => n.includes(k)));
    // "カードゲーム" é o nome do produto, e não a carta 作-227 "ゲーム": com ele no
    // texto, todo título do Naruto Card Game parecia citar duas cartas, e 1.700
    // vendas que a foto reconheceu ficavam de fora (2026-12-25).
    return (texto) => { const t = limpo(texto).replace(/カードゲーム|CARDGAME/g, ""); return [...new Set([...curtos, ...longos].filter((n) => t.includes(n)).map(chave))]; };
  };
  // Outra marca de versão no título: fundo, arte, holo, foil ou cor trocados,
  // "Ver違い" e a ロケテ (cartas de teste de máquina). "背景違い" na DN-081T é a
  // da Special Combo Sheet (Yahoo: "スペシャルコンボシート仕様 背景違い",
  // ¥13.000; Mercari, ¥7.700 e ¥15.000 contra ~¥1.000). "再録" saiu da lista
  // em 2026-12-08: é a mesma carta em outra tiragem, que agora conta.
  const marcaVersao = /背景変更|背景違|背景ちがい|新イラスト|イラスト違|イラスト変更|絵柄違|ホロ柄|箔押し?柄|ホロ違|箔違|柄違|色違|アナザーカラー|VER\.?\s*違|バージョン違|ロケテ/;

  N.PERFIS.nrtdc = {
    numero: /^(?:DN-\d{3}(?:T[0-9A-Za-z]*)?|(?:DNP|DMP|NM|NC|NFPF|NFP|NFF|NFC|NFM|NF|NXpf|NXP|NX|NA|CAN|JF|VJCF)-(?:(?:MAC|CAM|USJ|PH|CD)?\d{1,4}[SJ]?|SPI{0,3}))$/,
    // Mercari: nome + número sem o sufixo ("… 白 DN-070" traz 30 vendas no
    // ano, e "DN-070" casa o "DN-070T" do título). Só o termo cobre ~5 dias.
    consulta(fonte, c) {
      // As outras séries: "ナルティメットカードバトル" não é o nome delas.
      if (!/^DN-/.test(c.n)) return fonte === "mercari" ? ["NARUTO", (c.jp || "").replace(/\(.*$/, "").trim(), c.n].filter(Boolean).join(" ") : "naruto data carddass " + c.n;
      const base = c.n.replace(/T[0-9A-Z]*$/, "");
      if (fonte === "mercari") return "ナルティメットカードバトル " + (c.jp || "").replace(/\s+/g, " ").trim() + " " + base;
      return "naruto narutimate card battle " + base;
    },
    // Yahoo: a série inteira (2.069 vendas em 180 dias, ~21 páginas); o 弾
    // no termo perderia tudo, porque o título quase nunca diz o 弾.
    termo(fonte) {
      if (fonte === "130point") return "naruto narutimate card battle";
      return "ナルティメットカードバトル";
    },
    ajusta(S) {
      // Marca de anúncio fora: número em círculo (①…⑳) e keycap (1️⃣ = dígito
      // + U+FE0F + U+20E3).
      S.N = (s) => (s || "").replace(/[\u2460-\u2473]|\d\uFE0F?\u20E3/g, " ").normalize("NFKC").toUpperCase();
      // "DN-066", "DN-001T3" → "DN-66", "DN-1": a carta pelo número, sem o
      // sufixo. "NX-MAC001" → "NX-MAC1"; "NX-SPII" fica como está.
      S.pad = (n) => String(n).toUpperCase().replace(/^([A-Z]+)-([A-Z]*?)0*(\d+)[A-Z]*\d*$/, "$1-$2$3");
      const romano = { 1: "I", 2: "II", 3: "III" };
      S.codigos = (t) => [
        ...[...t.matchAll(numeroDc)].map((m) => ({ n: m[1] + "-" + +m[2], suf: (m[3] || "").replace(/\s/g, "") })),
        ...[...t.matchAll(numeroSerie)].map((m) => ({ n: (m[1] || m[2]) + "-" + (m[3] || "") + +m[4], suf: m[5] || "" })),
        ...[...t.matchAll(numeroSp)].map((m) => ({ n: m[3] ? "NFM-SP" : m[1] + "-SP" + (romano[m[2]] || m[2]), suf: "" })),
      ];
      // O sufixo que faz da carta OUTRO produto: a folha de combo (DN-039TJ,
      // DN-022TC2) e as promos -S/-J. Só o título com o mesmo sufixo serve.
      const sufProprio = (n) => (/^DN-\d+(T[CJK]\w*)$/i.exec(n) || /^(?:DNP|DMP)-\d+([SJ])$/.exec(n) || ["", ""])[1].toUpperCase();
      S.nums = (t) => [...new Set(S.codigos(t).map((x) => x.n))];
      S.alvo = (n) => ({ test: (t) => S.nums(t).includes(S.pad(n)) });
      // Outro JOGO com o mesmo nome de personagem. O 弾 citado no título não
      // tira mais nada (2026-12-08): "第4弾【#DN071T…】" é a mesma carta.
      S.outroSet = (t) => /ナルティメットクロス|NARUTIMATE ?CROSS|ミッション|MISSION|究極任務|フォーメーション|FORMATION/.test(t);
      // Nome de OUTRA carta do set no título, sem o desta: número trocado
      // ("はたけカカシ DN-070T": a 070 é o 白). Só nome de 3+ letras conta como
      // o da outra; nome curto ("白") casaria com qualquer coisa.
      // O nome do catálogo vem com a fase entre parênteses ("うずまきナルト
      // (疾風伝)"), que o título não escreve, e o ponto do "ロック・リー" vai e vem.
      const semPonto = (s) => s.replace(/[・\s]/g, "");
      const nomeBase = (jp) => semPonto(S.N(jp).replace(/\(.*$/, ""));
      const nomes = [...new Set(S.cards.map((x) => nomeBase(x.jp)).filter((nm) => nm.length >= 3))];
      const pessoa = (nm) => mesmaPessoa.find((g) => g.includes(nm)) || [nm];
      S.personagensDo = personagensNaruto(S);
      S.outraCarta = (t, c) => {
        if (!c.jp) return false;
        const tt = semPonto(t), meus = pessoa(nomeBase(c.jp));
        return !meus.some((nm) => tt.includes(nm)) && nomes.some((nm) => tt.includes(nm));
      };

      S.classifica = (titulo, c) => {
        const t = S.N(titulo);
        const ns = S.nums(t);
        const alvo = S.pad(c.n);
        if (!ns.includes(alvo)) return { b: "x", w: "sem-numero" };
        if (!/NARUTO|ナルト|ナルティメット|NARUTIMATE|カードバトル|データカードダス|DATA ?CARDDASS/.test(t) && !(c.jp && t.includes(S.N(c.jp)))) return { b: "x", w: "outro-jogo" };
        // "DN-066T・067T", "DN-070T/074T": o segundo número vem sem o DN.
        if (ns.length > 1 || /DN\s*-?\s*\d{1,3}T?\s*[,、・〜~&/]\s*\d/.test(t)) return { b: "x", w: "varios-numeros" };
        // Além das grafias do nrtcg: "DN-052T他" / "日向ヒナタ他" (e outras),
        // "DN 052T など" e "複数枚DN-001から50まで" (Yahoo e Mercari, 2026-12-08).
        const q = t.match(/(?<![A-Z0-9])(\d+)\s*-?\s*(枚|点|CARDS?\b|PCS\b)/);
        if (/\bLOTS?\b|SET OF|COMPLETE SET|FULL SET|BUNDLE|まとめ|セット|コンプ|全\s*\d*\s*種|\d\s*種|複数|など|他(?:$|[\s★】\]、。等])/.test(t) || (q && +q[1] >= 2 && +q[1] < 1900)) return { b: "x", w: "lote" };
        const proprio = sufProprio(c.n), promo = promoDc.test(c.n);
        if (/^DN-/.test(c.n) && S.outroSet(t, c)) return { b: "x", w: "outro-set" };
        if (S.outraCarta(t, c)) return { b: "x", w: "outra-carta" };
        // Lacrado, folha de combo, pasta, cartela, sample e folheto não são a
        // carta avulsa.
        if ((!proprio && /シート|SHEET/.test(t)) || /未開封|BOX|ボックス|台紙|ファイル|バインダー|スターター|STARTER|デッキ|DECK|サンプル|SAMPLE|見本|リーフレット/.test(t)) return { b: "x", w: "outro-produto" };
        if (!promo && /プロモ|PROMO|非売品|NOT FOR SALE|景品|大会|限定|(?<![A-Z])DNP/.test(t)) return { b: "x", w: "promo" };
        // A tiragem não importa ("DN-066T", T3, T4, T5 contam), mas dois
        // sufixos do mesmo número no título ("DN-066T DN-066T4") são duas
        // cartas, e a folha de combo (TJ, TK, TC2, TCb) é outro produto.
        const sufs = [...new Set(S.codigos(t).filter((x) => x.n === alvo).map((x) => x.suf))];
        if (sufs.length > 1) return { b: "x", w: "varios-numeros" };
        if (/^(?:T[CJK]|[SJ]$)/.test(sufs[0] || "") ? sufs[0] !== proprio : proprio) return { b: "x", w: "outro-produto" };
        if (!proprio && marcaVersao.test(t)) return { b: "x", w: "reedicao" };
        if (/復刻|REPRINT|再販|リメイク/.test(t)) return { b: "x", w: "reedicao" };
        if (/PROXY|FAKE|REPLICA|オリカ|レプリカ|CUSTOM|複製|偽物/.test(t)) return { b: "x", w: "replica" };
        const g = t.match(/(PSA|BGS|CGC|SGC|TAG|ARS|AGS|PCG|BECKETT)\s*(?:鑑定)?\s*-?\s*(10|[1-9](?:\.5)?)(?![0-9])/);
        if (g) return { b: "g", g: (g[1] === "BECKETT" ? "BGS" : g[1]) + g[2] };
        if (/PSA|BGS|CGC|SGC|ARS|PCG|鑑定|GRADED|SLAB/.test(t)) return { b: "x", w: "graduada-sem-nota" };
        // "◎難あり" (Mercari) além das grafias do nrtcg.
        if (/ジャンク|傷あり|キズあり|傷有|キズ有|傷多|傷み|訳あり|訳アリ|難あり|難有|ダメージ|打痕|DAMAGED|\bPOOR\b|HEAVILY|\bHP\b|CREASE|折れ(?!.{0,6}なし)/.test(t)) return { b: "x", w: "danificada" };
        if (/ERROR|ERRATA|MISPRINT|エラー|誤植|ミスプリ/.test(t)) return { b: "e" };
        return { b: "r" };
      };
    },
  };

  // --- HUNTER×HUNTER カードダスハイパーバトル (Bandai, 1999–2001): jogo hxh ---
  // Medido em 2026-12-09 nas 6 partes e nas promos (hxh-hb-*, 291 cartas), com
  // as notas na pasta da sessão "COLETOR PREÇOS" (hxh-hb-medicao.md):
  //   - O número é o do Hyper Battle do One Piece (mesma máquina da Bandai):
  //     letra + dígitos (C10, S34, N20, E07, H01), corrido entre as partes, e
  //     as promos com C-J/S-J (Jump Festa) e C-K/S-K (Game Boy). O número já
  //     diz a parte; o que separa do One Piece é o HUNTER do título.
  //   - Muita avulsa do Mercari não diz ハイパーバトル ("HUNTER×HUNTER
  //     カードダス クロロ C146"), e o "カードダス" traz junto o Miracle Battle, a
  //     Carddass Masters e outras do HxH. Vale o número no formato do Hyper
  //     Battle e nenhuma marca de outro produto (decisão da COLETOR PREÇOS,
  //     09/12). Masters ("No.23", "SP1") e Miracle Battle ("HH01-001",
  //     "04/46") não têm número nesse formato.
  //   - Toda carta tem DOIS anos impressos: o © do anime em cima (1999, em
  //     todas) e o BANDAI da parte embaixo (P1 1999, P2/P3 2000, P4–P6 2001).
  //     Entra título sem ano, com o da parte ou com 1999; outro ano sai (um C10
  //     "BANDAI 2001" a ¥25.000 em 12/2026).
  //   - As Secret Holo N07, N08 e N17 têm película: descolada, mostra a N07-2
  //     (etc.), que o catálogo tem como carta à parte. Inteira ("未剥がし")
  //     vale ¥15–35 mil; as peças, ¥3–10 mil. "-2" no título vai pra carta -2;
  //     o número sem "-2" só vale com 未剥がし/UNPEELED; sem isso é ambíguo e
  //     fica fora (motivo "pelicula-ambigua", pra rever depois).
  //   - As promos do Game Boy (ハンターの系譜) saem no Yahoo sem número, só
  //     com o personagem: valem pelo nome, se ele aparece numa só das 6 (hoje
  //     os 6 são diferentes). A fita do jogo não é a carta.
  //   - O ano da Jump Festa é o do evento ("ジャンプフェスタ2000" é a de
  //     dez/1999, "JF2001" a de dez/2000), não o da impressão: sai antes da
  //     regra do ano.
  //   - O ①②③ do fim ("●C45●トンパ③", um vendedor do Yahoo) é o nº da cópia
  //     à venda, não carta: sai antes do NFKC.
  const GB_JP = { "Gon Freecss": "ゴン", "Kurapika": "クラピカ", "Leorio Paradinight": "レオリオ", "Killua Zoldyck": "キルア", "Hisoka Morow": "ヒソカ", "Ogyu": "オーギュ" };
  // O jogo no título: HUNTER/ハンター ou um personagem que só o HxH tem
  // ("1999年 C10キルア 魂の盗人 ハイパーバトルカード", ¥31.000 no Mercari: o
  // Hyper Battle do One Piece usa os mesmos números). Fora da lista os nomes
  // que são palavra comum ou de outro jogo: ゴン dentro de ドラゴン, イルミネーション,
  // ゼノ (Dragon Ball), シルバー, ネオン, カイト, マチ.
  const doHxh = /HUNTER|ハンター|キルア|クラピカ|レオリオ|ヒソカ|クロロ|イルミ(?!ネ)|フェイタン|シャルナーク|ノブナガ|シズク|パクノダ|フィンクス|ウボォーギン|ネテロ|ゾルディック|幻影旅団|キキョウ|トンパ|ハンゾー|ポックル|センリツ|(?<![ァ-ヺ])ゴン(?![ァ-ヺ])/;
  // Promo: "C-J1", "c-j1", "S-K1". Partes: "C10", "C-05", "No.C154",
  // "ハイパーバトルC115", "●C45●", "N08-2", "C−10", "C148N23" (duas). Sem
  // espaço entre a letra e o número: "キルア S 2枚" não é a S02. Número
  // seguido de ".dígito" não é carta ("クロロ N.1.7-2 剥がし済み" não é a N01).
  const numeroHb = /(?<![A-Z-])([CS])[-‐−–ー]?([JK])[-‐−–ー]?0*(\d{1,2})(?![0-9]|\.\d)|(?<![A-Z-])([CSENH])[-‐−–ー.]?0*(\d{1,3})(?:\s?[-‐−–ー]\s?(2)(?![0-9]))?(?![0-9]|\.\d)/g;

  N.PERFIS.hxh = {
    numero: /^(?:[CSENH]\d{2,3}(?:-2)?|[CS]-[JK]\d{1,2})$/,
    // Busca por carta (opção do popup): o número com o nome do jogo. A coleta
    // de 2026-12-09 foi por termo (abaixo e na nota da medição).
    consulta(fonte, c) {
      if (fonte === "mercari") return "HUNTER×HUNTER カードダス " + c.n;
      return "hunter x hunter hyper battle " + c.n;
    },
    // Yahoo: "ハイパーバトル ハンター" = 475 vendas em 180 dias (5 páginas),
    // 78% com número. O "HUNTER×HUNTER カードダス" (789) junta Masters e
    // Miracle Battle, e acrescenta pouco.
    termo(fonte) {
      if (fonte === "130point") return "hunter x hunter hyper battle";
      return "ハイパーバトル ハンター";
    },
    ajusta(S) {
      S.N = (s) => (s || "").replace(/[\u2460-\u2473]|\d\uFE0F?\u20E3/g, " ").normalize("NFKC").toUpperCase();
      S.pad = (n) => {
        const p = /^([CS])-([JK])0*(\d+)$/.exec(n);
        if (p) return p[1] + "-" + p[2] + +p[3];
        const m = /^([CSENH])0*(\d+)(-2)?$/.exec(n);
        return m ? m[1] + String(+m[2]).padStart(2, "0") + (m[3] || "") : n;
      };
      const conhecidos = new Set(S.cards.map((c) => S.pad(c.n)));
      S.lidos = (t) => [...t.matchAll(numeroHb)].map((m) => (m[1] ? m[1] + "-" + m[2] + +m[3] : m[4] + String(+m[5]).padStart(2, "0") + (m[6] ? "-2" : "")));
      // Game Boy sem número: o personagem que só tem UMA das 6 cartas.
      const gb = S.cards.filter((c) => c.s === "gb");
      const quantas = {};
      for (const c of gb) quantas[c.en] = (quantas[c.en] || 0) + 1;
      const gbPorNome = gb.filter((c) => quantas[c.en] === 1 && GB_JP[c.en]).map((c) => ({ n: S.pad(c.n), nome: S.N(GB_JP[c.en]) }));
      // "ゲームボーイアドバンス特典" é o brinde de outro jogo (GBA), não estas.
      S.doGameBoy = (t) => (/ゲームボーイ|GAME ?BOY|系譜/.test(t) && !/カセット|ソフトのみ|ソフト単品|本体|箱説|アドバンス|ADVANCE|GBA/.test(t)
        ? gbPorNome.filter((x) => t.includes(x.nome)).map((x) => x.n) : []);
      S.nums = (t) => {
        const ns = [...new Set(S.lidos(t))].filter((n) => conhecidos.has(n));
        return ns.length ? ns : S.doGameBoy(t);
      };
      S.alvo = (n) => ({ test: (t) => S.nums(t).includes(S.pad(n)) });
      // N07, N08, N17: as que têm a carta "-2" (o lado de baixo da película).
      const comPelicula = new Set(S.cards.filter((c) => /-2$/.test(c.n)).map((c) => S.pad(c.n).replace(/-2$/, "")));

      S.classifica = (titulo, c) => {
        const t = S.N(titulo);
        const ns = S.nums(t);
        const alvo = S.pad(c.n);
        if (!ns.includes(alvo)) return { b: "x", w: "sem-numero" };
        if (!doHxh.test(t) || /ONE ?PIECE|ワンピース|ドラゴンボール|DRAGON ?BALL|NARUTO|ナルト|デジモン|DIGIMON|遊戯王|ポケモン|POKEMON/.test(t)) return { b: "x", w: "outro-jogo" };
        // Outra carta do HxH com o mesmo "カードダス" (Miracle Battle, Masters,
        // Union Arena, Jumbo) e a carta da Jump que não é do Hyper Battle.
        if (/ミラクルバトル|ミラバト|MIRACLE ?BATTLE|マスターズ|MASTERS|ユニオンアリーナ|UNION ?ARENA|ジャンボ|JUMBO|ウエハース|WJカード|データカードダス|DATA ?CARDDASS/.test(t)) return { b: "x", w: "outro-produto" };
        // As duas peças da película juntas ("クラピカ N07 N07-2", Mercari):
        // ambígua, conta junto com o número sem 未剥がし.
        const base = alvo.replace(/-2$/, "");
        if (ns.length === 2 && comPelicula.has(base) && ns.includes(base) && ns.includes(base + "-2")) return { b: "x", w: "pelicula-ambigua" };
        if (ns.length > 1) return { b: "x", w: "varios-numeros" };
        // Promoção do vendedor na avulsa ("C110 センリツ ★2枚がお得★", "★2枚購入で
        // 半額★", Mercari) não é lote. "クラピカ×3" e "仲間たち×2" são cópias.
        const semPromo = t.replace(/\d+\s*(?:枚|点)\s*(?:以上)?\s*(?:で|が|の)?\s*(?:お得|購入|ご購入|同時購入|まとめ買い|半額|割引|値引)/g, " ");
        const q = semPromo.match(/(?<![A-Z0-9])(\d+)\s*-?\s*(枚|点|CARDS?\b|PCS\b)/);
        if (/\bLOTS?\b|SET OF|COMPLETE SET|FULL SET|BUNDLE|まとめ|セット|コンプ|全\s*\d*\s*種|\d\s*種|複数|など|計\s*\d|他(?:$|[\s★】\]、。等])|×\s*[2-9](?![0-9])/.test(semPromo) || (q && +q[1] >= 2 && +q[1] < 1900)) return { b: "x", w: "lote" };
        // Lacrado e papelaria da máquina não são a carta avulsa.
        if (/未開封|BOX|ボックス|台紙|ルール紙|説明書|広告|ヘッダー|HEADER|ディスプレイ|DISPLAY|筐体|ファイル|バインダー|スリーブ|ポスター/.test(t)) return { b: "x", w: "outro-produto" };
        // "ジャンプフェスタ2001限定", "JF2001限定", "状態A 2001 ジャンプフェスタ S-J2"
        // (Yahoo, 11/2026): o ano do evento, antes ou depois do nome.
        const semEvento = t.replace(/(?:20\d\d\s*)?(?:ジャンプ\s*フェスタ|JUMP\s*FESTA|(?<![A-Z])JF)\s*(?:20\d\d)?/g, " ");
        const anos = [...semEvento.matchAll(/(?<![0-9])(19[89]\d|20[0-2]\d)(?![0-9円]|年代)/g)].map((m) => +m[1]);
        if (anos.some((a) => a !== c.ano && a !== 1999)) return { b: "x", w: "ano-diferente" };
        if (/復刻|REPRINT|再販|リメイク|REMAKE/.test(t)) return { b: "x", w: "reedicao" };
        if (/PROXY|FAKE|REPLICA|オリカ|レプリカ|CUSTOM|複製|偽物/.test(t)) return { b: "x", w: "replica" };
        const g = t.match(/(PSA|BGS|CGC|SGC|TAG|ARS|AGS|PCG|BECKETT)\s*(?:鑑定)?\s*-?\s*(10|[1-9](?:\.5)?)(?![0-9])/);
        if (g) return { b: "g", g: (g[1] === "BECKETT" ? "BGS" : g[1]) + g[2] };
        if (/PSA|BGS|CGC|SGC|ARS|PCG|鑑定|GRADED|SLAB/.test(t)) return { b: "x", w: "graduada-sem-nota" };
        if (/ジャンク|傷あり|キズあり|傷有|キズ有|傷イタミ|傷み|傷多|訳あり|訳アリ|難あり|難有|ダメージ|打痕|劣化|DAMAGED|\bPOOR\b|HEAVILY|CREASE|折れ(?!.{0,6}なし)/.test(t)) return { b: "x", w: "danificada" };
        if (comPelicula.has(alvo) && !/未剥|未はがし|未ハガシ|UNPEELED/.test(t)) return { b: "x", w: "pelicula-ambigua" };
        if (/ERROR|ERRATA|MISPRINT|エラー|誤植|ミスプリ/.test(t)) return { b: "e" };
        return { b: "r" };
      };
    },
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
