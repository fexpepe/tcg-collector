// Leitor de título das linhas vintage que saíram da varredura por termo
// (2026-12-26): Super Battle, Visual Adventure, Barcode Wars, 疾風伝 Card Game,
// SDガンダム, Saint Seiya, Carddass Masters, Miracle Battle, Pokémon Carddass…
//
// Cada jogo dos perfis.js ganhou um leitor só dele, escrito depois de olhar
// milhares de títulos. Aqui é o contrário: um leitor só, e cada jogo diz o que
// tem de diferente (LINHAS, embaixo). Dá pra ser assim porque a carta não sai
// mais só do título: a foto do anúncio passa pelo scanner do site (fotos.mjs),
// e o exporta.mjs só aceita quando os dois não se contradizem.
//
// O título diz a carta quando tem o número dela E nada do que ele diz aponta pra
// outra carta de mesmo número:
//   1. o número: "No.25", "25番", o código do jogo ("忍伝-055"), ou solto, que é
//      como metade dos anúncios escreve ("スーパーバトル 353 悟飯");
//   2. o set, quando o número se repete no jogo: a marca do set no título
//      ("外伝", "第5弾", "スペシャル"), o ano, ou o nome da carta;
//   3. sem nenhum dos três, fica pra foto ("sem-contexto").
//
// Script clássico, como o nucleo.js e o perfis.js (carregado depois deles pelo
// exporta.mjs). A extensão do Chrome não usa este arquivo.
(function (raiz) {
  "use strict";
  const N = raiz.SLVNucleo;
  if (!N || !N.PERFIS) return;

  const KANJI = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10, 壱: 1, 弐: 2, 参: 3 };
  const cjk = (s) => /[ぁ-ヿ一-龯]/.test(s || "");
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  // Nome sem espaço nem pontuação: "冒険にいこう！" × "冒険にいこう!".
  const so = (s) => s.replace(/[\s・･•&＆+＋,、.。!！?？~〜～'’"“”『』「」【】()（）[\]\-‐−–—:：;★☆♪…/]/g, "");

  // --- O que nunca é uma carta avulsa, em qualquer linha ---
  function foraDeQualquer(t) {
    // "★2枚購入で半額★", "3点以上お得": promoção do vendedor, não lote.
    const s = t.replace(/\d+\s*(?:枚|点)\s*(?:以上)?\s*(?:で|が|の)?\s*(?:お得|購入|ご購入|同時購入|まとめ買い|半額|割引|値引|送料)/g, " ");
    // "GR19〜27": nove cartas num anúncio só.
    if (/\d\s?[〜~]\s?[A-Z]{0,3}\d+(?!\d|\s*日)/.test(s)) return "lote";
    const q = s.match(/(?<![A-Z0-9.])(\d+)\s*-?\s*(枚|点|CARDS?\b|PCS\b)/);
    if (/\bLOTS?\b|SET OF|COMPLETE SET|FULL SET|BUNDLE|まとめ|セット|コンプ|全\s*\d+\s*種|\d\s*種|各種|大量|バラ売り|複数|など|リクエスト|引退|×\s*[2-9](?![0-9])|(?<![他一])他(?:$|[\s★】\]、。等])/.test(s) || (q && +q[1] >= 2 && +q[1] < 1900)) return "lote";
    if (/未開封|未開$|(?<![A-Z])BOX(?![A-Z])|ボックス|台紙|シート(?!ス)|ファイル|バインダー|アルバム|スターター(?!版)|デッキ|スリーブ|ローダー(?!付)|ポスター|ディスプレイ|(?:ブースター|拡張)?パック(?!版|から|出)|ケース(?!付)|筐体|(?<![A-Z])LSI(?![A-Z])|ポケットクラブ|ゲームウォッチ|動作(?:品|確認)|自販機|説明書|ルール紙|広告|チラシ|カードスタンド|下敷|ガシャポン|ガチャ(?!版)|フィギュア|消しゴム|ステッカー|シール|ウエハース|食玩|森永|ジグソー|テレカ|テレホン|ポストカード|ぬりえ|ソフト(?!ロ|サ)|カセット|DVD|VHS|コミック|攻略本|図鑑|カタログ|写真集/.test(s)) return "outro-produto";
    if (/PROXY|FAKE|REPLICA|オリカ|レプリカ|CUSTOM|複製|偽物|自作|ファンアート/.test(s)) return "replica";
    return "";
  }
  function estado(t) {
    const g = t.match(/(PSA|BGS|CGC|SGC|TAG|ARS|AGS|PCG|BECKETT)\s*(?:鑑定)?(?:済)?\s*(?:GEM ?)?(?:MINT|MT|NM)?\s*-?\s*(10|[1-9](?:\.5)?)(?![0-9])/);
    if (g) return { b: "g", g: (g[1] === "BECKETT" ? "BGS" : g[1]) + g[2] };
    if (/PSA|BGS|CGC|SGC|(?<![A-Z])ARS|(?<![A-Z])PCG|鑑定|GRADED|SLAB/.test(t)) return { b: "x", w: "graduada-sem-nota" };
    if (/ジャンク|傷あり|キズあり|傷有|キズ有|傷イタミ|傷み|傷多|訳あり|訳アリ|難あり|難有|劣品|ダメージ|打痕|劣化|エグれ|DAMAGED|\bPOOR\b|HEAVILY|CREASE|状態[DE](?![A-Z])|折れ(?!.{0,6}(?:なし|無))/.test(t)) return { b: "x", w: "danificada" };
    if (/ERROR|ERRATA|MISPRINT|エラー|誤植|ミスプリ|裁断ズレ|印刷ズレ/.test(t)) return { b: "e" };
    return { b: "r" };
  }
  const REEDICAO = /復刻|REPRINT|再販|再録|リメイク|REMAKE|リバイバル|REVIVAL|リミックス|REMIX|(?<![0-9])(?:20|25|30|35|40|45)\s?(?:TH|周年)|ミニ台紙|ベスト ?セレクション|BEST ?SELECTION|プレミアム|PREMIUM|LIMITED ?3000|香港|萬變咭|台湾版|韓国版|海外版/;

  // Número solto: três dígitos no máximo, sem nada grudado que diga que ele é
  // outra coisa (ano, quantidade, 弾, nota, "人造人間18号", "超サイヤ人3", o
  // código do vendedor "坂2611-193").
  const SOLTO = /(?<![0-9A-Z.\-‐−–ー/'’×+#*%¥:])(?<!(?:第|PART|パート|VOL|VOL\.|ACT|ACT\.|SERIES|PSA|BGS|ARS|人|LV|レベル|SS|DB|HP|BP)\s*)(\d{1,3})(?![0-9A-Z.\-‐−–×%'’*/:])(?!\s*(?:弾|枚|種|円|年|点|周年|集|話|歳|万|人|倍|号|作|幕|回|代|版|日|月|割|本(?!弾)|箱|つ|対|大|体|級|段|位|番|度|冊|個|袋|セット|パック|TH|ST|ND|RD|CM|MM|KG|G(?![A-Z])))/g;
  const NUMERADO = /(?<![A-Z])(?:NO|#)\s*[.,:]?\s*(\d{1,3}(?:\s*[.,、・&/〜~-]\s*(?:NO\s*[.,:]?\s*)?\d{1,3}(?![0-9]|\s*(?:弾|集|枚|幕|点))|\s+\d{2,3}(?![0-9A-Z%]|\s*(?:弾|集|枚|幕|点|号|年|円|周|人|代|種|版)))*)(?![0-9])/g;

  // Número com letra (LK-C01, U-S249, SP1, DEATH-12, 25-01): os prefixos vêm da
  // própria lista. Prefixo de uma letra só pede o hífen ("C-089"): sem ele, "C 5"
  // é a página da pasta ou a nota do vendedor.
  const PECAS = /^(.*?)(\d+)([A-Z]*)$/;
  const forma = (n) => { const m = PECAS.exec(n); return m ? m[1].replace(/[-\s]/g, (h, i) => (/\d-$/.test(m[1].slice(0, i + 1)) ? "-" : "")) + +m[2] + m[3] : n.replace(/[-\s]/g, ""); };
  function leCodigos(cards) {
    const pre = [...new Set(cards.map((c) => (PECAS.exec(String(c.n).toUpperCase()) || [])[1]).filter(Boolean))].sort((a, b) => b.length - a.length);
    if (!pre.length) return null;
    const um = (p) => { const l = p.replace(/-+$/, ""); return l.split("-").map((x) => esc(x).replace(/OO/g, "[O0]{2}")).join("\\s*-?\\s*") + (l.replace(/\W/g, "").length < 2 ? "\\s*-\\s*" : /\d$/.test(l) ? "-" : "\\s*[-.]?\\s*"); };
    const re = pre.map((p) => [p, new RegExp("(?<![A-Z0-9-])" + um(p) + "0*(\\d{1,3})([A-Z](?![A-Z]))?(?![0-9])", "g")]);
    return (t) => {
      const out = [];
      for (const [p, x] of re) t = t.replace(x, (_, n, suf) => { out.push(p + n + (suf || "")); return " "; });
      return out;
    };
  }

  // Uma linha → o perfil que o nucleo.js espera.
  function linha(L) {
    return {
      numero: L.numero || (L.prefixos ? /./ : /^\d{0,3}$/),
      consulta: (fonte, c) => L.termo + " " + c.n,
      termo: () => L.termo,
      ajusta(S) {
        // "n*1様 …": o comprador da reserva do Mercari, que não é número de carta.
        // "[35]HUNTER×HUNTER", "[D87-I18 ]": a etiqueta de estoque do vendedor.
        S.N = (s) => (s || "").replace(/[\u2460-\u2473]/g, L.circulo === "copia" ? " " : "$&").replace(/\d\uFE0F?\u20E3/g, " ").normalize("NFKC").toUpperCase()
          .replace(/^(?:\S{0,8}\*\S{0,8}?様\s*)+/, " ").replace(/^\s*\[(?:\d{1,4}|[A-Z]\d+-[A-Z]\d+)\s*\]/, " ").replace(/[\s(（【\[★☆]*検索用?[:：].*$/, "");
        S.cards.forEach((c) => { c.jp = c.jp || (cjk(c.en) ? c.en : ""); });
        S.pad = L.zeroConta ? (n) => String(n) : L.prefixos ? (n) => forma(String(n).toUpperCase()) : (n) => String(n).toUpperCase().replace(/(?<![0-9])0+(?=\d)/g, "");
        const conhecidos = new Set(S.cards.map((c) => S.pad(c.n)));
        const rivais = new Map();
        for (const c of S.cards) rivais.set(S.pad(c.n), [...(rivais.get(S.pad(c.n)) || []), c]);

        // A carta que a foto deu vai escrita assim na frente do título.
        const MARCA = /⟦([^⟧]*)⟧/;
        S.escreve = (c) => "⟦" + c.k + "⟧";
        const porChave = new Map(S.cards.map((c) => [S.N(c.k), c]));
        const marcada = (t) => { const m = MARCA.exec(t); return m ? porChave.get(m[1]) : null; };

        // --- Nomes ---
        const produto = L.produto || /(?!)/g, corta = L.palavras ? /[&＆、,/+＋\s]|(?<![A-Z])VS(?![A-Z])/ : L.duplas === false ? /(?!)/ : /[&＆、,/+＋]|(?<![A-Z])VS(?![A-Z])/;
        const limpo = (t) => so(t.replace(MARCA, " ").replace(produto, " "));
        const semProduto = (jp) => S.N(jp || "").replace(/\(.*?\)/g, "").replace(produto, " ");
        const partes = (jp) => semProduto(jp).split(corta).map((p) => so(p)).filter((p) => p.length > 1);
        const inteiro = (jp) => so(semProduto(jp));
        const nomes = [...new Set(S.cards.flatMap((c) => [inteiro(c.jp), ...partes(c.jp)]).filter((n) => n.length > 1 && !(L.nomeComum && L.nomeComum.test(n))))];
        const citados = (t) => {
          const x = limpo(t), a = nomes.filter((n) => x.includes(n));
          return a.filter((n) => !a.some((m) => m !== n && m.includes(n)));
        };
        S.personagensDo = (texto) => citados(S.N(texto || ""));
        const casa = (a, b) => a.includes(b) || b.includes(a);
        S.temNome = (t, c) => {
          const meu = [inteiro(c.jp), ...partes(c.jp)].filter((n) => n.length > 1);
          return citados(t).some((n) => meu.some((m) => casa(m, n)));
        };
        // Nome de outra carta no título, sem o desta.
        const deOutra = (t, c) => { const a = citados(t); return a.length > 0 && !!c.jp && !S.temNome(t, c); };
        S.nomeDeOutra = (titulo, c) => deOutra(L.apelidos ? L.apelidos(S.N(titulo)) : S.N(titulo), c);
        S.pedeFoto = L.pedeFoto;
        S.fotoManda = true;

        // --- Números ---
        const lista = (s) => [...s.matchAll(/\d{1,3}/g)].map((m) => m[0]);
        const porPrefixo = L.prefixos && leCodigos(S.cards);
        const doJogo = L.codigos ? (t) => L.codigos(t, S) : porPrefixo || (() => []);
        const lidos = (t) => {
          const c = marcada(t);
          if (c) return { ns: [S.pad(c.n)], forte: true };
          const fortes = [...doJogo(t), ...[...t.matchAll(NUMERADO)].flatMap((m) => lista(m[1])), ...[...t.matchAll(/(?<![0-9第])(\d{1,3})\s*番|(?<=[^0-9/]\/)(\d{1,3})(?=\/)/g)].map((m) => m[1] || m[2])].map(S.pad);
          if (fortes.length) return { ns: [...new Set(fortes)], forte: true };
          if (L.solto === false) return { ns: [], forte: false };
          const x = (L.limpa ? L.limpa(t) : t).replace(L.tira || /(?!)/g, " ").replace(/(?<![0-9])(?:19[89]\d|20[0-3]\d)(?![0-9])\s*年?/g, " ");
          return { ns: [...new Set([...x.matchAll(SOLTO)].map((m) => S.pad(m[1])))].filter((n) => conhecidos.has(n)), forte: false };
        };
        S.nums = (t) => lidos(t).ns;
        // Número solto é palpite: a foto segura de outra carta vale mais que ele.
        S.codigoFraco = (titulo) => { const x = lidos(S.N(titulo)); return x.ns.length > 0 && !x.forte; };
        // "LK-C01b" (op2002) é a LK-C01 num outro set, com o mesmo número e quase
        // sempre a mesma arte: o título que só diz o número é da principal, e a
        // "b" só ganha venda quando a foto mostra o desenho dela.
        const principal = new Map();
        if (L.segundas) for (const c of S.cards) {
          const b = porChave.get(S.N(c.k).replace(/B+$/, ""));
          if (b && b !== c && S.pad(b.n) === S.pad(c.n)) principal.set(c, b);
        }
        S.principalDe = (c) => principal.get(c);
        // Duas cartas com o mesmo nome de cena: a foto não desmente o número.
        S.mesmaCena = (a, b) => !!L.cena && !!a.jp && inteiro(a.jp) === inteiro(b.jp);
        S.alvo = (n) => ({ test: (t) => S.nums(t).includes(S.pad(n)) });

        // --- Set ---
        const ordem = (s) => +String(s).replace(/^.*?(\d+)$/, "$1") || 0;
        const marcas = Object.entries(L.marcas || {});
        const dansDe = (t) => [...t.matchAll(/(?:第\s*)?(\d{1,2}|[一二三四五六七八九十壱弐参])\s*(?:弾|集|幕)|(初弾)|(?:PART|パート|VOL|ACT|SERIES)\s*\.?\s*(\d{1,2})(?![0-9])/g)]
          .map((m) => (m[2] ? 1 : +(m[1] || m[3]) || KANJI[m[1]] || 0));
        const anosDe = (t) => [...t.matchAll(/(?<![0-9])(19[89]\d|20[0-3]\d)(?![0-9円]|年代)/g)].map((m) => +m[1]);
        const anoServe = (y, c) => !c.ano || (L.anoServe ? L.anoServe(y, c) : Math.abs(y - c.ano) <= 1);
        // 1 = o título aponta este set; -1 = aponta outro; 0 = não diz.
        const setDiz = (t, c) => {
          let v = 0;
          const ditos = marcas.filter(([, r]) => r.test(t)).map(([p]) => p);
          if (ditos.length) { if (ditos.every((p) => c.s.startsWith(p))) v = 1; else return -1; }
          const d = L.diz ? L.diz(t, c) : 0;
          if (d < 0) return -1;
          if (d) v = 1;
          const dans = L.dan === false ? [] : dansDe(t);
          if (dans.length) { if (dans.includes(ordem(c.s))) v = 1; else return -1; }
          return v;
        };
        S.setDiz = setDiz;
        // Este título pode ser desta carta? (a foto escolhe entre artes iguais)
        S.podeSer = (c, titulo) => {
          const t = S.N(titulo), anos = anosDe(t);
          return setDiz(t, c) >= 0 && !anos.some((y) => !anoServe(y, c)) && !(L.soCom && L.soCom(c) && !L.soCom(c).test(t));
        };
        S.serie = (c) => c.s;
        S.precoServe = L.precoServe;
        S.corteFoto = L.corteFoto || { nota: 0.5, folga: 0.13 };
        // Título sem nome de carta nenhuma: só a foto muito segura decide.
        S.fotoBasta = L.fotoBasta === undefined ? { nota: 0.6, folga: 0.2 } : L.fotoBasta;

        S.outroSet = (t) => (L.fora ? L.fora.test(L.foraMenos ? L.foraMenos(t) : t) : false);

        S.classifica = (titulo, c) => {
          const t = S.N(titulo), tag = marcada(t), { ns, forte } = lidos(t);
          if (tag ? tag !== c : !ns.includes(S.pad(c.n))) return { b: "x", w: "sem-numero" };
          const naLinha = L.linha.test(t);
          if (!naLinha && !(tag && L.jogo.test(t))) return { b: "x", w: L.jogo.test(t) ? "outro-produto" : "outro-jogo" };
          if (N_OUTRO_JOGO(L, t)) return { b: "x", w: "outro-jogo" };
          if (ns.length > 1) return { b: "x", w: "varios-numeros" };
          const f = foraDeQualquer(t.replace(MARCA, " "));
          if (f) return { b: "x", w: f };
          if (S.outroSet(t)) return { b: "x", w: "outro-set" };
          const v = setDiz(t, c);
          if (v < 0) return { b: "x", w: "outro-set" };
          const anos = anosDe(t);
          if (anos.some((y) => !anoServe(y, c))) return { b: "x", w: "ano-diferente" };
          if (L.soCom && L.soCom(c) && !L.soCom(c).test(t)) return { b: "x", w: "sem-contexto" };
          if (!tag) {
            // Número solto e pequeno com o nome de outra carta: não é número. Com
            // "No." ou três dígitos vale o número: o vendedor troca o nome
            // ("スーパーバトル 294 孫悟空" é a 294, que o catálogo chama de ベジット).
            if (!forte && S.pad(c.n).length < 3 && deOutra(t, c)) return { b: "x", w: "sem-contexto" };
            if (principal.has(c)) return { b: "x", w: "sem-contexto" };
            const outros = rivais.get(S.pad(c.n)).filter((x) => x !== c && principal.get(x) !== c && (!L.pede || L.pede(t, x, S.temNome(t, x))) && setDiz(t, x) >= 0 && !anos.some((y) => !anoServe(y, x)));
            const nome = S.temNome(t, c);
            // Sem leitor de foto pra linha (nrtscg): o nome de outra carta basta
            // pra não valer ("目的の為に 忍伝-047" é a 作伝-047).
            if (L.nomeManda && S.nomeDeOutra(titulo, c)) return { b: "x", w: "sem-contexto" };
            if (L.confirma === "nome" && !nome) return { b: "x", w: "sem-contexto" };
            if (L.pede && !L.pede(t, c, nome)) return { b: "x", w: "sem-contexto" };
            // Dois candidatos: decide o nome, a marca do set ou o ano, nessa ordem.
            if (outros.length) {
              const rivalTem = outros.some((x) => S.temNome(t, x));
              const soEu = (nome && !rivalTem) || (v > 0 && !outros.some((x) => setDiz(t, x) > 0) && !rivalTem)
                || (nome && v > 0 && !outros.some((x) => S.temNome(t, x) && setDiz(t, x) > 0));
              if (!soEu) return { b: "x", w: "sem-contexto" };
            }
            // Jogo com vários sets que recomeçam a conta (L.confirma): o número
            // sozinho não basta, nem sem rival na lista.
            if (L.confirma && !nome && v <= 0) return { b: "x", w: "sem-contexto" };
          }
          if (REEDICAO.test(L.reedicaoMenos ? t.replace(L.reedicaoMenos, " ") : t) && !(L.reedicaoVale && L.reedicaoVale(c))) return { b: "x", w: "reedicao" };
          if (L.soDaCarta) { const w = L.soDaCarta(t, c, S); if (w) return { b: "x", w }; }
          return estado(t);
        };
      },
    };
  }
  // Outro jogo escrito no título: metade dos anúncios de Carddass lista os
  // vizinhos da mesma pasta ("ドラゴンボール 幽遊白書 ガンダム").
  const JOGOS = [["db", /ドラゴンボール|DRAGON ?BALL/], ["sd", /ガンダム|GUNDAM/], ["ss", /聖闘士|セイントセイヤ|SAINT ?SEIYA/], ["yy", /幽.?遊.?白書/], ["sm", /セーラームーン/], ["sd2", /スラムダンク|SLAM ?DUNK/], ["op", /ワンピース|ONE ?PIECE/], ["nr", /NARUTO|ナルト/], ["hxh", /HUNTER ?[×X] ?HUNTER|ハンター ?[×X] ?ハンター|ハンターハンター/], ["pk", /ポケモン|ポケットモンスター|POKEMON/], ["ev", /エヴァンゲリ|EVANGELION/], ["fma", /鋼の錬金術師|FULLMETAL/], ["yg", /遊戯王|YU-?GI-?OH/], ["bl", /BLEACH|ブリーチ/], ["dg", /デジモン|DIGIMON/], ["tr", /トリコ/]];
  const N_OUTRO_JOGO = (L, t) => JOGOS.some(([k, r]) => k !== L.id && !(L.ids || []).includes(k) && r.test(t));

  const DB = /ドラゴンボール|DRAGON ?BALL|(?<![A-Z])DB(?:Z|GT)?(?![A-Z0-9])/;
  const DB_FORA = "アマダ\\s*(?:NO\\.?\\s*)?\\d|PP ?カード|P\\.P\\.? ?カード|ハーフ|ミニカード|ジャンボ|JUMBO|エポック|EPOCH|ヒーローズ|HEROES|フュージョンワールド|データカードダス|DATA ?CARDDASS|ICカードダス|爆裂|ミラクルバトル|ミラバト|カードゲーム";
  const DB_PRODUTO = /ドラゴンボール(?: ?Z| ?GT)?|DRAGON ?BALL(?: ?Z| ?GT)?|カードダス|CARDDASS|スーパー ?バトル|ビジュアル ?アドベンチャー|(?:スーパー)?バーコード ?ウォーズ/g;

  const LINHAS = {
    // --- Dragon Ball Super Battle (1991–1997): dbsb ---
    // Conta corrida do 1 ao 880 nos 20 弾, e o 第19/20弾 ainda tem os "隠れ
    // プリズム" 01 a 08, escritos com o zero. O 第1弾 voltou em 1996 com a
    // mesma arte: título com outro ano sai.
    dbsb: {
      id: "db", termo: "ドラゴンボール スーパーバトル", jogo: DB, linha: /スーパー ?バトル|SUPER ?BATTLE/, zeroConta: true,
      produto: DB_PRODUTO, tira: /カードダス\s?(?:20|100)(?![0-9])/g,
      // Descascada, a carta mostra o "隠れプリズム" que vinha por baixo, que é outra
      // e o catálogo só tem no 第19/20弾. Sem descascar, é a do número: a foto diz.
      pedeFoto: (c, t) => /隠れ|隠キラ/.test(t) && !/^0/.test(c.n),
      // As fusões, que o catálogo chama pelos dois nomes ("悟空＆ベジータ").
      apelidos: (t) => t.replace(/ベジット|ゴジータ/g, "悟空&ベジータ").replace(/ゴテンクス/g, "トランクス&悟天"),
      // O GT estreou em 1996: "GT" com o número de uma carta de antes é carta de
      // outra linha (a 253 e a 258 do Visual Adventure, vistas nas fotos).
      diz: (t, c) => (/(?<![A-Z])GT(?![A-Z])/.test(t) && c.ano < 1996 ? -1 : 0),
      // O 特別弾 de 1997 (GT) recomeça do 1 e o catálogo não tem.
      fora: new RegExp("特別弾|ビジュアル|VISUAL|バーコード|BAR ?CODE|" + DB_FORA),
    },
    // --- Dragon Ball Visual Adventure (1991–1995): dbva ---
    // 1 a 294 nos cinco 集, no '95 e no '95EX; o スペシャル (1993) recomeça do 1.
    dbva: {
      id: "db", termo: "ドラゴンボール ビジュアルアドベンチャー", jogo: DB, linha: /ビジュアル ?アドベンチャー|VISUAL ?ADVENTURE/,
      produto: DB_PRODUTO, duplas: false, cena: true, tira: /カードダス\s?(?:20|100)(?![0-9])/g,
      // "95 自信過剰 213": o 95 é o nome do set ('95 e '95EX).
      limpa: (t) => (/(?<![0-9])2[1-9]\d(?![0-9])/.test(t) ? t.replace(/(?<![0-9])'?95(?:EX)?(?![0-9])/g, " ") : t),
      marcas: { va06: /スペシャル(?! ?カード)|SPECIAL(?! ?CARD)|1993/ },
      // "第1集" é o va01; o '95 e o '95EX não têm 集, e "1995" não os separa.
      soDaCarta: (t, c) => (/(?<![0-9])[1-5]\s*集/.test(t) && /va0[678]/.test(c.s) ? "outro-set" : ""),
      fora: new RegExp("スーパー ?バトル|SUPER ?BATTLE|バーコード|" + DB_FORA),
    },
    // --- Dragon Ball Super Barcode Wars (1992–1993): dbbw ---
    dbbw: {
      id: "db", termo: "ドラゴンボール バーコードウォーズ", jogo: DB, linha: /バーコード|BAR ?CODE/,
      produto: DB_PRODUTO, tira: /カードダス\s?(?:20|100)(?![0-9])/g,
      // O キャラクターズコレクション (1994) é a continuação, com número próprio, e o
      // vendedor escreve "旧スーパーバーコードウォーズ" nele. O catálogo não tem.
      fora: new RegExp("キャラクターズ ?コレクション|ビジュアル|VISUAL|スーパー ?バトル|SUPER ?BATTLE|" + DB_FORA),
      // A Amada fez cartas deitadas pro mesmo aparelho, numeradas do 1 ao 41 e por
      // aí: a "No.18 セル" é dela, e a 18 daqui é o vovô Gohan. Só a foto separa.
      pedeFoto: (c) => +c.n < 45,
    },
    // --- SDガンダム カードダス inteiro (1988–1997): sdg, o jogo gcd ---
    // O 本弾 vai do 1 ao 537, e o 外伝 (1–704), o 戦国伝 (1–84), o 新戦国伝, o 聖伝
    // e o Gガンダム recomeçam do 1: "No.63" sozinho são três cartas. E há
    // linhas irmãs que o catálogo não tem, com o mesmo número ("No.5 火炎の駄舞留精太",
    // "外伝 No.296 選ばれし五人のガンダム"): só vale com o nome da carta, ou a foto. O perfil "gcd" (só o 本弾,
    // do coletor do Chrome) continua como estava.
    sdg: {
      id: "sd", termo: "SDガンダム カードダス", jogo: /ガンダム|GUNDAM|戦国伝|騎士|武者/, linha: /カードダス|CARDDASS/, confirma: "nome",
      produto: /SD ?ガンダム|SD ?GUNDAM|機動戦士ガンダム|騎士ガンダム物語|カードダス|CARDDASS|外伝|戦国伝|聖伝/g, nomeComum: /^(?:騎士|武者)?ガンダム$|^MS$/,
      tira: /カードダス\s?(?:20|100)(?![0-9])|(?:GP|F|EX|MK-?|G-?|RX-?|MS-?|RGM-?|MSN-?)\d+/g,
      marcas: { gd: /外伝|ラクロアの|伝説の巨人|アルガス騎士団|光の騎士|ヴァトラス|流星の騎士団|円卓の騎士|復活の聖機兵|機兵軍団|聖機兵|神秘機兵|機甲神|運命の三騎士/, sg: /(?<!新)(?<!新SD)戦国伝|風林火山|天下統一編/, ns: /新(?:SD)?戦国伝|地上最強編/, sd: /聖伝|リオンの剣士|最強の闘士/, gg: /Gガンダム|武闘伝/, wd: /本弾|ワールド/ },
      fora: /ネオバトル|ガンドランダー|カラーバトル|元祖|バーコード|G ?ジェネ|ジージェネ|ガンダムフォース|新約|ジャンボ|ミニ|バンプレ|BANPRESTO|プリズム系|スナック|カードダスW|カードゲーム|モビルパワーズ|スーパーバトル|アマダ|ガンダムセレクション|キャラカード|エターナル|ロワイヤル|ICカード|ラーメンばぁ|鎧闘神|大将軍編|超将軍|天星七人|武神輝羅鋼|鉄機武者|スペシャルカード|マスターズ|トライエイジ|チップス|香港|キャラクターコレクション|SDX|ヴァリアブル|クエストカード/,
    },
    // --- 聖闘士星矢 カードダス (1988–1992) + 新生セイントパラダイス (2022–23): seiya ---
    // Os três do anime (cd) recomeçam a conta; o Saint Paradise vai do 1 ao 126 nos
    // três ACT, e o 新生 repete número e arte: sem o "新生" (ou o ano) no título de
    // um 〈セイントパラダイス〉, vale o de 1991, que é como o vendedor escreve.
    seiya: {
      id: "ss", termo: "聖闘士星矢 カードダス", jogo: /聖闘士|セイント|SAINT ?SEIYA/, linha: /カードダス|CARDDASS|セイント ?パラダイス/, confirma: true, palavras: true, prefixos: true,
      produto: /聖闘士星矢|聖闘士聖矢|SAINT ?SEIYA|カードダス|CARDDASS|(?:新生)?セイント ?パラダイス|よみがえれ!?英雄伝説|当時物/g, nomeComum: /^(?:聖闘士|善|悪)$/,
      marcas: { sp: /(?<!新生)(?<!新生 )(?:聖闘士)?セイント ?パラダイス|ACT ?\.? ?\d/, rb: /新生|英雄伝説|誇り高き刺客|集結!?黄金/ },
      fora: /不二家|12宮|FUJIYA|アマダ|トレカードダス|クルセイド|CRUSADE|ウエハース|トレーディングカードゲーム|TRADING|マグネット|駄玩|ホログラム|ヒーローズ|Ω|ハーデス|HADES|真紅の少年伝説|ジャンボ|海外|台湾|香港|エポック|森永|ラムネ|コストカード/,
    },
    // --- 聖闘士星矢 Crusade (2012–2014): seiyacr ---
    // "【中古】クルセイド U-008[M]:魚座のアフロディーテ": o código volta em todo set,
    // e o nome separa. "(箔押し)" e "(金箔押し)" são a versão em folha da mesma
    // carta, que o catálogo não tem.
    seiyacr: {
      id: "ss", termo: "聖闘士星矢 クルセイド", jogo: /聖闘士|セイント|クルセイド|CRUSADE/, linha: /クルセイド|CRUSADE/, prefixos: true, solto: false, confirma: true, dan: false,
      produto: /聖闘士星矢Ω?|クルセイド|CRUSADE|SAINT ?SEIYA/g,
      // "[P]" e "[MP]" são a paralela, com outro desenho: também não está no catálogo.
      soDaCarta: (t) => (/箔|メタル|FOIL|加工|パラレル|\[M?P\]/.test(t) ? "outra-carta" : ""),
    },
    // --- 鋼の錬金術師 アルケミックカードバトル (2004–2005): fma ---
    // B-, C- e E- em conta corrida nos quatro FILE. "ガチャ版" e "ブースター版" são a
    // mesma carta; com as duas palavras no título, é o par.
    fma: {
      id: "fma", termo: "鋼の錬金術師 カードダス", jogo: /鋼の錬金術師|の錬金術師|ハガレン|FULLMETAL/, linha: /アルケミ|ALCHEMI|ACB|カードダスEX|カードバトル|ジャンボ/, prefixos: true, solto: false,
      produto: /鋼の錬金術師|アルケミックカードバトル/g, fora: /マスターズ|ガンガンヴァーサス/,
      // As placas ("ジャンボカードダス") não têm número nem nome no anúncio.
      fotoBasta: { nota: 0.5, folga: 0.3 },
      soDaCarta: (t) => (/ガチャ版/.test(t) && /ブースター?版/.test(t) ? "lote" : ""),
    },
    // --- カードダスマスターズ (1996–2011): cdm ---
    // HUNTER×HUNTER, エヴァンゲリオン, 鋼の錬金術師 e o filme do Naruto. Os outros
    // Masters (One Piece, さくら, スラムダンク, 攻殻…) o catálogo não tem, e o número
    // se repete em todos: título sem o nome da série precisa do nome da carta.
    cdm: {
      id: "cdm", ids: ["hxh", "ev", "fma", "nr"], termo: "カードダスマスターズ", jogo: /HUNTER|ハンター|エヴァ|ヱヴァ|EVANGELION|錬金術師|ハガレン|NARUTO|ナルト/, linha: /マスターズ|MASTERS/, prefixos: true, confirma: true,
      produto: /新世紀|(?:エヴァ|ヱヴァ)ンゲリ[オヲ]ン(?!初|零|弐)|EVANGELION|HUNTER ?[×X] ?HUNTER|ハンター ?[×X]? ?ハンター|鋼の錬金術師|NARUTO|-?ナルト-|カードダスマスターズ/g,
      marcas: { hxh: /HUNTER|ハンター ?[×X]? ?ハンター/, eva: /エヴァ|ヱヴァ|EVANGELION|貞本|綾波|碇(?:シンジ|ゲンドウ|ユイ)|惣流|式波|渚カヲル|初号機/, "eva-w": /ワイド|WIDE|シト新生|まごころを/, "eva-cr": /(?<![A-Z])CR(?![A-Z])|パチンコ/, "eva-ha": /新劇場版/, fma: /錬金術師|ハガレン|FULLMETAL/, "fma-m": /シャンバラ/, naruto: /NARUTO|ナルト/, "hxh-pe": /プレミアム|PREMIUM/ },
      // Sem foto que confirme, o título precisa dizer a série ou o nome da carta:
      // "カードキャプターさくら パート4 No.74" entrava como a 74 do Fullmetal, que
      // está no catálogo sem nome. E o CR (pachinko) e o ワイド, que repetem os
      // números das outras coleções, precisam vir escritos.
      pede: (t, c, nome) => {
        const serie = { hxh: /HUNTER|ハンター/, eva: /エヴァ|ヱヴァ|EVANGELION|貞本/, fma: /錬金術師|ハガレン|FULLMETAL|エルリック/, naruto: /NARUTO|ナルト/ }[c.s.split("-")[0]];
        if (/^eva-cr/.test(c.s)) return /(?<![A-Z])CR(?![A-Z])|パチンコ/.test(t);
        if (/^eva-w/.test(c.s) && /^SP/.test(c.n)) return /ワイド|WIDE|シト新生|まごころを/.test(t);
        return nome || serie.test(t);
      },
      reedicaoMenos: /プレミアム|PREMIUM/g,
      fora: /アルケミック|ハイパーバトル|ミラクルバトル|ミラバト|当選|原画|スリーブ|パネル|クロニクル|ICカード/,
      // O nome da série falta e o personagem entrega: "四集 綾波レイ SP2" (¥28.380)
      // entrava como a SP2 do Fullmetal Alchemist (visto na foto, 2026-12-26).
      // As tiragens de 1996–97 vêm escritas no verso: "第2版" e "第3版" valem menos.
      soDaCarta: (t) => (/第?\s*[2-9二三四五]\s*版|再版/.test(t) ? "reedicao" : ""),
    },
    // --- From TV animation ONE PIECE カードゲーム (2002–2005): op2002 ---
    op2002: {
      id: "op", termo: "ワンピース カードゲーム 2002", jogo: /ワンピース|ONE ?PIECE/, linha: /カードゲーム|CARD ?GAME|カードダス|CARDDASS|CCG/, prefixos: true, solto: false, dan: false, segundas: true,
      produto: /ワンピース|ONE ?PIECE|カードゲーム|カードダス|ルフィ海賊団|麦わら/g,
      // "PR-001": as promos numeradas, que o catálogo não tem, com a arte da comum.
      fora: /ミラクルバトル|ミラバト|ベリーマッチ|アマダ|エッチング|(?:OP|ST|EB|PRB)\s?\d\d-\d{3}|(?<![A-Z])PR-?\s?\d{2,3}/,
    },
    // --- GUNDAM WAR (1999–2011): gw ---
    // Sem foto (o scanner não tem as imagens): só título. "C-73" existe em cada
    // cor, então precisa da cor ou do nome. As versões especiais do mesmo número
    // (AR, IR, 箔, 十周年…) custam outra coisa e ficam fora.
    gw: {
      id: "sd", termo: "ガンダムウォー", jogo: /ガンダム|GUNDAM/, linha: /ガンダム ?ウォー|GUNDAM ?WAR|(?<![A-Z])GW(?![A-Z])/, prefixos: true, solto: false, confirma: true, dan: false,
      produto: /ガンダム ?ウォー|GUNDAM ?WAR/g, nomeComum: /^ガンダム$/,
      fora: /ネグザ|NEX-?A|クロスウォー|ガンダムデュエル/,
      // Entre 06 e 12/2026 o Yahoo teve ~130 vendas de comuns a ¥37.500, ¥107.500,
      // ¥142.857, ¥166.666, em levas de cartas diferentes pelo mesmo valor exato.
      // Isso não é preço de carta: no Mercari as mesmas saem por ¥300. Passam só as
      // medalhas de torneio (SPG), que valem mesmo ¥15 a 50 mil nas duas lojas.
      precoServe: (c, jpy) => jpy < 30000 || /^SPG/.test(c.n),
      diz(t, c) {
        const cor = { b: "青", g: "緑", k: "黒", r: "赤", w: "白", n: "茶", p: "紫" }, minha = cor[(/-([a-z])-/.exec(c.k) || [])[1]];
        const ditas = [...new Set((t.match(/(?<![ぁ-ヿ一-龯])[青緑黒赤白茶紫](?![い一-龯ぁ-ん])/g) || []))];
        return !minha || !ditas.length ? 0 : ditas.length === 1 && ditas[0] === minha ? 1 : -1;
      },
      soDaCarta: (t) => (/箔|FOIL|(?<![A-Z])[AIST]R(?![A-Z])|パラレル|トレジャー|アートレア|1?0(?:TH|周年)|5周年|サイン|別絵|改訂|旧絵|新絵/.test(t) ? "outra-carta" : ""),
    },
    // --- ポケモン カードダス アニメコレクション (1998–1999): pcda ---
    // Em 2000 a Bandai recomeçou a conta (金・銀編 e 結晶塔の帝王, que o catálogo
    // não tem): "MOVIE 25" é outra carta em cada uma. O número só vale com o nome
    // ou com a foto, e o ano 2000 sai.
    pcda: {
      id: "pk", termo: "ポケモン アニメコレクション", jogo: /ポケモン|ポケットモンスター|POKEMON/, linha: /アニメ ?コレクション|アニコレ|ANIME ?COLLECTION/, dan: false, prefixos: true, confirma: "nome",
      anoServe: (y, c) => y < 2000 && Math.abs(y - c.ano) <= 1,
      produto: /ポケモン(?!リーグ|ジム|センター)|ポケットモンスター|カードダス|アニメ ?コレクション/g,
      fora: /トップサン|シールダス|ジャンボ|ずかん|図鑑|メイジ|明治|カルビー|アドバンス|ダイヤモンド|(?<![A-Z])[DB]P|(?<![A-Z])BW|(?<![A-Z])XY/,
    },
    // --- NARUTO 疾風伝 カードゲーム (2007–2008): nrtscg ---
    // "忍伝-055", "作伝-12", "術伝-7", "PR忍伝-3", "忍伝-学040". Muita gente
    // escreve só o número com 疾風伝 ("疾風伝 カードゲーム 日向ヒナタ 245"): vale
    // se o nome da carta estiver no título.
    nrtscg: {
      id: "nr", termo: "疾風伝 カードゲーム", jogo: /NARUTO|ナルト|疾風伝/, linha: /疾風伝|SHIPPUDEN|(?:忍|術|作)伝/,
      numero: /^(?:PR)?(?:忍伝|術伝|作伝)-(?:学)?\d{1,3}$|^PR-学\d+$/, solto: false, nomeManda: true,
      produto: /NARUTO|ナルト(?= ?疾風伝| ?-|カード)|-?ナルト-|疾風伝|カードゲーム|カードダス|カード/g,
      codigos(t, S) {
        const a = [...t.matchAll(/(PR)?\s*-?\s*(忍伝|術伝|作伝)\s*[-‐−–—―ー.]?\s*(学)?\s*0*(\d{1,3})(?![0-9])/g)].map((m) => (m[1] || "") + m[2] + "-" + (m[3] || "") + m[4]);
        if (a.length || !/疾風伝/.test(t)) return a;
        const ns = [...t.matchAll(/(?<![0-9A-Z\-])(?:(忍|術|作)-?)?0*(\d{1,3})(?![0-9])(?!\s*(?:枚|点|種|円|年|弾|幕|個))/g)];
        const out = [];
        for (const m of ns) for (const c of S.cards) if (S.pad(c.n).replace(/^\D+/, "") === m[2] && !/^PR|学/.test(c.n) && (!m[1] || c.n[0] === m[1]) && S.temNome(t, c)) out.push(c.n);
        return out;
      },
      // Com o código inteiro no título, o "データカードダス" do fim é palavra-chave de
      // busca, e "百花繚乱" é o nome da 術伝-166.
      foraMenos: (t) => (/(?:忍伝|術伝|作伝)\s*-?\s*学?\d/.test(t) ? t.replace(/データカードダス|ナルティメット(?:クロス|ミッション|フォーメーション)?|百花繚乱|第.幕スターター/g, " ") : t),
      fora: /データカードダス|DATA ?CARDDASS|ナルティメット|NARUTIMATE|フォーメーション|クロス|ミッション|ミラクルバトル|ミラバト|BORUTO|KAYOU|CCG|語版|ENGLISH|海外|韓国版|中国版|(?<![A-Z])N[XFM]P?-|任務完遂|NRCC|3D|プラカード|百花繚乱|VIBRATION/,
      corteFoto: { nota: 0.45, folga: 0.08 }, fotoBasta: null,
    },
  };
  for (const [nome, L] of Object.entries(LINHAS)) N.PERFIS[nome] = linha(L);
  N.LINHAS = LINHAS;
})(typeof globalThis !== "undefined" ? globalThis : this);
