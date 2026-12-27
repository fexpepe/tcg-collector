// Scanner de carta pela câmera — fase 1: OCR do CÓDIGO impresso na carta
// (OP01-001, BT1-001, 4/102, MH3 123…) e busca no catálogo. Ver
// docs/PLANO-SCANNER.md pro plano inteiro e os limites conhecidos.
//
// A FOTO NUNCA SAI DO APARELHO: o OCR é o Tesseract.js rodando em WASM dentro
// do navegador (auto-hospedado em assets/vendor/, a CSP é 'self'). Pra rede vai
// só o CÓDIGO lido — o mesmo texto que a pessoa digitaria na busca. E a foto
// também não fica NO aparelho: o quadro congelado no disparo vive num canvas
// em memória só enquanto a leitura roda e é descartado no fim (nada vai pra
// disco, localStorage, IndexedDB ou cache).
//
// ARQUIVO PRÓPRIO, injetado pelo shared.js no primeiro toque no ícone de
// câmera: o shared.js está colado no teto do orçamento de peso e viaja em toda
// página; este arquivo (e os ~3,5 MB do motor) só descem pra quem escaneia.
(function () {
  const shared = window.TCGShared;
  if (!shared) return;
  const { t, escapeHtml, escapeAttribute } = shared;

  // Pasta VERSIONADA no nome (ver o README dela). URL absoluta de propósito: o
  // worker do Tesseract resolve langPath/corePath contra a URL DELE, não a da
  // página — um caminho relativo viraria assets/vendor/…/assets/vendor/….
  const VENDOR = "assets/vendor/tesseract-7.0.0/";
  const BASE = location.origin + "/" + VENDOR;
  // Teto pra o leitor ficar pronto. Antes, um worker mudo deixava a tela em
  // "Preparando o leitor" pra sempre; agora vira erro, com a etapa no rastreio.
  // Folgado porque a 1ª vez baixa ~4 MB, às vezes no 3G.
  const PRAZO_MOTOR = 60000;
  const WHITELIST = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789/-. ";
  const FAIXA = 0.24;        // fração INFERIOR da carta onde o código mora em quase todo jogo
  const RODAPE = 0.18;       // fração inferior JUSTA: o rodapé de verdade quando a carta encaixa
  // Folga do recorte em volta da moldura (fração da largura/altura dela, por
  // lado). Ver recorteDaGuia: a carta encaixada NA moldura lia pior que a
  // carta um pouco menor que ela.
  const MARGEM_GUIA = 0.04;
  // As larguras de cada passada do OCR (1400-2400 px: o Tesseract lê melhor
  // com ~30-50 px de altura de glifo, e cada carta sai numa escala) estão no
  // plano das passadas (PASSADAS).
  // Teto de tempo das passadas: aparelho lento não fica oito passadas preso
  // numa carta que não vai ler.
  const TETO_PASSADAS = 5000;
  // Canto DIREITO (fração da largura), lido à parte e ampliado quando o rodapé
  // inteiro não deu código: é onde o One Piece (embaixo) e o Gundam (em cima)
  // imprimem o código. Ver ler().
  const CANTO = 0.55;

  // ── Extração de código (função PURA; testada em tests/scan-codes.test.mjs) ──
  // Confusões clássicas do OCR em texto que TEM de ser numérico. Só se aplica
  // à parte numérica do código — no prefixo (OP, BT, LOB) a letra é letra.
  function soDigitos(s) {
    return String(s).replace(/O/g, "0").replace(/[IL|]/g, "1").replace(/S/g, "5").replace(/B/g, "8").replace(/Z/g, "2");
  }
  // Prefixo de código com hífen: letras + dígitos opcionais (OP01, BT1, EXB,
  // LOB, ST01). Dígitos no prefixo passam pela mesma correção, mas a parte de
  // letras é preservada.
  // `sufixoNumerico`: o que vem depois do hífen é só número (OP05-119), e não
  // idioma + número (SHVI-EN001) — muda o quanto se desconfia da última letra.
  function prefixo(s, sufixoNumerico) {
    const m = String(s).match(/^([A-Z]+)([A-Z0-9]*)$/);
    if (!m) return String(s);
    let letras = m[1], resto = m[2];
    // "OPO5" e "BTI": o O/I no fim das letras é 0/1 lido errado. Só O e I (as
    // confusões mais comuns), só com 3+ letras ("EB01" e "PRB01" são reais) e,
    // sem dígito nenhum no prefixo, só com sufixo numérico — o Yu-Gi-Oh tem
    // sets de 4 letras terminados em I/O (SHVI, PRIO), sempre com "-EN".
    // Fica de fora o código de set que TERMINA mesmo em I: o ROI do Rush of
    // Ikorr ("ROI-001 R") virava "RO1-001" (2026-11-22).
    const movivel = /[OI]$/.test(letras) && letras.length > 2 && letras !== "ROI"
      && (/\d/.test(resto) || (sufixoNumerico && letras.length === 3 && !resto));
    if (movivel) {
      resto = letras.slice(-1) + resto;
      letras = letras.slice(0, -1);
    }
    return letras + soDigitos(resto);
  }
  // Prefixo de One Piece/Gundam como a carta imprime (2026-09-29). O código
  // do One Piece é miúdo e escuro sobre a borda dourada, e o "O" inicial some
  // no OCR com frequência ("P01-016", "P3-040"); o set sempre tem dois
  // dígitos, mas o zero do meio também cai ("OP3-040"). "P" + dígitos não é
  // prefixo de jogo nenhum (a promo do Digimon/One Piece é "P-001", sem
  // dígito), então vira "OP"; e OP/EB/PRB/GD com um dígito ganham o zero.
  function prefixoJogo(p) {
    const s = String(p);
    if (/^P\d{1,2}$/.test(s)) return "OP" + s.slice(1).padStart(2, "0");
    const m = /^(OP|EB|PRB|GD)(\d)$/.exec(s);
    return m ? m[1] + "0" + m[2] : s;
  }
  const IDIOMAS = "EN|PT|ES|FR|DE|IT|JA|JP|KO|RU|ZH|CN|TW";
  // PESO de cada candidato — é o que decide a ORDEM da busca, não a posição
  // no texto. O OCR devolve lixo junto com o código: o rodapé do One Piece
  // traz a linha de copyright em JAPONÊS (©尾田栄一郎/集英社…), que o modelo
  // inglês transcreve como letras e dígitos aleatórios — e ela fica à ESQUERDA
  // do código, na mesma linha. Na ordem do texto um "E-12" ou "3/7" inventado
  // ali ia pra busca antes do "OP05-119" de verdade, a borda casava qualquer
  // coisa por prefixo e o scanner "achava" a carta errada.
  //   3 = formato de um jogo conhecido (OP05-, BT1-, -EN001, Union Arena)
  //   2 = formato plausível (fração N/T com total >= 10, Magic, Lorcana, FAB)
  //   1 = código com hífen de prefixo desconhecido
  //   0 = duvidoso (prefixo de UMA letra, fração de total minúsculo)
  // (FORMATOS é declarada abaixo; só é lida em tempo de chamada.)
  function pesoHifen(c) {
    if (FORMATOS.some(([re]) => re.test(c))) return 3;
    return c.indexOf("-") >= 2 ? 1 : 0;
  }
  // `palavras`: [{ini, fim, conf}] do OCR, deslocamentos sobre `texto`. Um
  // candidato herda a MENOR confiança das palavras que o formam; sem palavras
  // (texto digitado, teste), fica 0 e só o peso ordena.
  function extrair(texto, palavras) {
    // Normalização SEM mudar o comprimento (os deslocamentos das palavras
    // continuam valendo): hífens tipográficos e cada espaço em branco viram
    // um caractere só; "0P05-" (O inicial lido como zero) volta a ser "OP05-".
    // Gundam (2026-09-29): a fonte do código ("GD01-110", branco no preto, no
    // alto da carta) sai do Tesseract como "6001-110", "G001-001" ou
    // "S002-030" — o G vira 6/S/C e o D, com o miolo fechado como o zero
    // cortado da fonte, vira 0/O. Começando por dígito, o código nem chegava
    // a ser candidato. Três letras por três: o comprimento não muda.
    const up = String(texto || "").toUpperCase().replace(/[‐‑–—]/g, "-").replace(/\s/g, " ")
      .replace(/\b0(?=[A-Z][A-Z0-9]{0,4}-[0-9OILSBZ])/g, "O")
      // Menos quando o código termina em "EN": é o Starter Deck do Shadowverse:
      // Evolve ("SD01-001EN"), que virava "GD01-001EN" (2026-11-13).
      // E menos o "SD0" lido por inteiro: é o Starter Deck do Marvel Hero Rush
      // ("SD01-001"), que virava "GD01-001" (2026-11-19). As leituras erradas
      // do Gundam que motivaram a regra trocam também o D ("S002", "6001").
      .replace(/\b(?!SD0)[6GCS][D0O][0O](?=[1-9]-[0-9OILSBZ])(?![1-9]-[A-Z0-9]{2,6}EN\b)/g, "GD0");
    const alinhado = palavras && palavras.length && up.length === String(texto).length;
    const conf = (ini, fim) => {
      if (!alinhado) return 0;
      let c = 101;
      palavras.forEach((w) => { if (w.ini < fim && w.fim > ini && w.conf < c) c = w.conf; });
      return c > 100 ? 0 : c;
    };
    const out = [];
    const add = (codigo, peso, m) => {
      if (!codigo) return;
      const c = conf(m.index, m.index + m[0].length);
      const j = out.find((x) => x.codigo === codigo);
      if (j) { if (c > j.conf) j.conf = c; return; }
      out.push({ codigo, peso, conf: c, ordem: out.length });
    };
    let m;
    // Códigos com BARRA E HÍFEN (Union Arena, Weiss) saem primeiro, e o trecho
    // deles some do texto que os padrões genéricos leem (`resto`, do mesmo
    // comprimento). Sem isso o "-P-001" de um "UE02BT/HTR-P-001" virava a
    // promo "P-001" do Digimon/One Piece, e o "W91-TE001" de um
    // "HOL/W91-TE001" do Weiss virava carta de Yu-Gi-Oh (2026-11-10: medido
    // no catálogo, ~450 cartas do Weiss iam pra busca como Yu-Gi-Oh).
    let resto = up;
    const tira = (x) => { resto = resto.slice(0, x.index) + " ".repeat(x[0].length) + resto.slice(x.index + x[0].length); };
    // Union Arena: UE21BT/RLY-1-082. O padrão de antes (UE + 2 dígitos + 2
    // letras, título só de letras, "-N-" obrigatório) deixava de fora 48 % do
    // catálogo: a promo ("UEPR/AOT-1-023"), o extra ("UEX01BT/BLC-1-036"), o
    // título com dígito ("UE12BT/KJ8-1-001"), a Action Point ("…-1-AP01",
    // "UEPR/AOT-AP01") e a paralela ("UE02BT/HTR-P-001").
    const reUA = /\b(U[EP][A-Z0-9]{2,5})\/([A-Z0-9]{2,4})-(?:([0-9P])-)?(AP)?([0-9OILSBZ]{2,3})\b/g;
    while ((m = reUA.exec(up))) {
      const s = /^(U[EP]X?)([0-9OILSBZ]{2})([A-Z]{2})$/.exec(m[1]);
      const set = s ? s[1] + soDigitos(s[2]) + s[3] : m[1];
      const d = soDigitos(m[5]);
      if (!/^\d+$/.test(d)) continue;
      add(`${set}/${m[2]}-${m[3] ? m[3] + "-" : ""}${m[4] || ""}${d}`, 3, m);
      tira(m);
    }
    // Weiss Schwarz: TÍTULO/LADO-NÚMERO — "SAO/S20-E001", "MM/W17-E001S",
    // "FT/SE10-E46", "CCS/WX01-001", "DG/EN-S03-E001", "HOL/W91-TE001". É o
    // maior jogo do catálogo com código impresso (31,6 mil cartas) e nenhum
    // padrão o lia: 89 % das cartas não viravam candidato. O lado é S ou W
    // (Schwarz/Weiss) com até duas letras e 2-3 dígitos; o número leva E/TE/PE
    // (inglês, trial, promo) e a raridade paralela GRUDADA (S, SP, R, SSP…),
    // que é parte do código — "E001" e "E001S" são cartas diferentes. Por isso
    // aqui S, B e Z são LETRA (sufixo), não dígito lido errado: só O/I/L
    // passam pela correção. Sai o código como lido e, com sufixo, também sem
    // ele (a raridade ao lado, "RR", pode ter grudado no OCR). As letras do
    // lado (SE, WX, SC…) nunca são O, I ou L — que ali são dígito lido errado.
    const reWeiss = /\b([A-Z0-9]{2,4})\/((?:EN-)?[SW][A-HJKMNP-Z]{0,2})([0-9OIL]{2,3})-([TP]?E|[TP])?([0-9OIL]{2,3})([A-Z]{0,4})\b/g;
    while ((m = reWeiss.exec(resto))) {
      const base = `${m[1]}/${m[2]}${soDigitos(m[3])}-${m[4] || ""}${soDigitos(m[5])}`;
      if (m[6]) add(base + m[6], 3, m);
      add(base, 3, m);
      tira(m);
    }
    // Cardfight!! Vanguard (2026-11-13): SET/NÚMERO + "EN" — "BT01/046EN",
    // "DZ-BT16/001EN", "D-PR/184EN". A paralela leva a raridade ANTES do
    // número e é parte do código ("V-BT02/SP01EN", "DZ-TBP01/GBPR+01EN",
    // "V-TB01/048fEN"): cada uma é carta própria no catálogo. Sai inteiro e
    // antes do reHifen, que leria só o "DZ-BT16" e o daria pro Digimon. O
    // "EN" do fim é o que separa do Weiss (TÍTULO/LADO-NÚMERO, lido acima).
    const reVG = /\b([A-Z0-9]+(?:-[A-Z0-9]+)?)\/([A-Z0-9+]*?)([0-9OIL]{2,4})([A-Z]?)EN\b/g;
    while ((m = reVG.exec(resto))) {
      const d = soDigitos(m[3]);
      if (!/^\d+$/.test(d) || !/[A-Z]/.test(m[1])) continue;
      add(`${m[1]}/${m[2]}${d}${m[4]}EN`, 3, m);
      tira(m);
    }
    // Shadowverse: Evolve (2026-11-13): SET-NÚMERO + "EN" — "BP01-001EN",
    // "GFB01a-055EN", "PR-245EN". A paralela leva a sigla ANTES do número e é
    // parte do código ("BP01-LD01EN", "BP19-SL16EN", "CP01-P40EN"): cada uma
    // é carta própria no catálogo. Sai inteiro e antes do reHifen, que perdia
    // as siglas (LD, SL, SP, PR): com ele só 49,5 % do catálogo virava
    // candidato; com este, 99 %.
    const reSVE = /\b([A-Z]{2,3}[0-9OIL]{2}[A-D]?|PR)-([A-Z]{0,3})([0-9OIL]{2,3})EN\b/g;
    while ((m = reSVE.exec(resto))) {
      const s = /^([A-Z]{2,3})([0-9OIL]{2})([A-D]?)$/.exec(m[1]);
      const set = s ? s[1] + soDigitos(s[2]) + s[3] : m[1];
      const d = soDigitos(m[3]);
      if (!/^\d+$/.test(d) || (s && !/^\d+$/.test(soDigitos(s[2])))) continue;
      add(`${set}-${m[2]}${d}EN`, 3, m);
      tira(m);
    }
    // Palworld OFFICIAL CARD GAME (2026-11-11): "<OSR> EBP01-001OSR". O E da
    // frente é a edição inglesa; o set é BP (booster), TD (trial deck), SS
    // (sleeve set), PR (promo) ou SOUL; e a raridade PARALELA vem grudada no
    // número e é parte do código — "EBP01-001" e "EBP01-001OSR" são cartas
    // diferentes, como no Weiss. Sai como lido e, com sufixo, também sem ele.
    // Sem isto o "001OSR" virava lixo (O e S lidos como dígito) e a carta não
    // saía do peso 1. O "EBP01-001" do Godzilla passa por aqui também e sai
    // igual ao que o reHifen daria (o "+" da paralela dele fica fora do \b).
    const rePal = /\bE(BP|TD|SS|PR|SOUL)([0-9OIL]{0,2})-([0-9OIL]{3})(OSR|SSP|SSS|TSR|TSP|SR|SP|S)?\b/g;
    while ((m = rePal.exec(resto))) {
      const base = `E${m[1]}${soDigitos(m[2])}-${soDigitos(m[3])}`;
      if (m[4]) add(base + m[4], 3, m);
      add(base, 3, m);
      tira(m);
    }
    // Naruto Kayou, edição em inglês (2026-11-12): "NRSA01-SE-001L5", no canto
    // de baixo da carta — série (NRSA01, NREA02, NRI01, NRCCNA; às vezes com
    // hífen, "NRSA-01"), sigla da raridade, número e, quase sempre, o nível
    // (L1 a L5). São três trechos com hífen: o reHifen leria só "SE-001L5" e
    // o daria ao Yu-Gi-Oh. Sai inteiro, como lido. A paralela imprime um
    // losango antes da sigla, que o OCR não lê: ela e a comum saem com o
    // mesmo código, e quem separa as duas é a arte.
    const reKayou = /\bNR[A-Z]{1,6}-?\d{0,2}-[A-Z]{1,4}-\d{3}(?:L\d)?\b/g;
    while ((m = reKayou.exec(resto))) { add(m[0], 3, m); tira(m); }
    // Final Fantasy TCG: número DUPLO das séries fora do Opus — a promo, o
    // Legacy Collection e o World Champion Decks imprimem o próprio número e o
    // da carta original ("PR-004/1-027H", "RE-001H/12-002H", "W24-005/23-104H").
    // Sai inteiro e antes do reHifen, que só leria a primeira parte, e da
    // fração, que leria "004/1" (2026-11-11).
    const reFFDuplo = /\b(PR|RE|B|W\d{2})-([0-9OILSBZ]{3})([CRHLS]?)\s*\/\s*(\d{1,2})-([0-9OILSBZ]{3})([CRHLS])\b/g;
    while ((m = reFFDuplo.exec(resto))) {
      const a = soDigitos(m[2]), b = soDigitos(m[5]);
      if (/^\d{3}$/.test(a) && /^\d{3}$/.test(b)) add(`${m[1]}-${a}${m[3]}/${parseInt(m[4], 10)}-${b}${m[6]}`, 3, m);
    }
    // Código com hífen: OP01-001, EB01-001, BT1-001, ST01-001, EXB-001,
    // LOB-EN001, FB01-001, P-001, GD01-001. Prefixo com pelo menos uma letra;
    // sufixo com 2-4 dígitos (às vezes precedido do idioma, como no Yu-Gi-Oh)
    // e, colada, a raridade que o OCR às vezes não separa ("OP05-119SR",
    // "OP01-001L", "EB01-001C").
    const reHifen = /\b([A-Z][A-Z0-9]{0,5})-([A-Z]{0,2})([0-9OILSBZ]{2,6})([A-Z]{0,3})\b/g;
    while ((m = reHifen.exec(resto))) {
      // Idioma no sufixo (Yu-Gi-Oh: LOB-EN001) é EXATAMENTE 2 letras + 3-4
      // dígitos, e letras que não se confundem com dígito. Qualquer outra
      // letra ali é o OCR confundindo (II9 -> 119) e entra no número.
      let letras = m[2], num = m[3], cauda = m[4];
      const idioma = letras.length === 2 && num.length >= 3 && !/^[OILSBZ]{2}$/.test(letras) ? letras : "";
      if (!idioma) { num = letras + num; letras = ""; }
      // O número tem 3 dígitos em todo jogo com hífen. Quatro sinais com o
      // último sendo LETRA (o "L" de "OP01-001L", o "S" de "OP05-119SR") é a
      // raridade grudada, não um quarto dígito.
      if (num.length === 4 && /[A-Z]$/.test(num) && /^\d{3}$/.test(soDigitos(num.slice(0, 3)))) { cauda = num.slice(3) + cauda; num = num.slice(0, 3); }
      // Mais de 3 dígitos num jogo de número com 3 (2026-09-29): no One Piece
      // a raridade ("C", "R" num quadrinho) e o contador de DON ao lado do
      // código saem do OCR como dígitos colados — "OP07-05163",
      // "ST10-00308", "EB01-0129". Antes a regex parava em 4 e a carta sumia.
      // Só quando o prefixo é de um jogo conhecido (peso 3): num prefixo
      // qualquer, 5 dígitos é lixo.
      if (!idioma && num.length > 3) {
        const d3 = soDigitos(num.slice(0, 3));
        const c3 = `${prefixoJogo(prefixo(m[1], true))}-${d3}`;
        if (/^\d{3}$/.test(d3) && pesoHifen(c3) === 3) { add(c3, 3, m); continue; }
        if (num.length > 4) continue;
      }
      // Com 3+ dígitos a cauda de letras é raridade (SR, L, C, UC, SEC…);
      // com 2, pode ser o terceiro dígito lido como letra.
      const digitos = soDigitos(num.length >= 3 ? num : num + cauda.slice(0, 1));
      if (!/^\d{2,4}$/.test(digitos)) continue; // sobrou letra que não é dígito: não é código
      const p = idioma ? prefixo(m[1], false) : prefixoJogo(prefixo(m[1], true));
      // Dois dígitos num jogo que numera com três: o OCR engoliu um zero
      // ("OP11-80"). O One Piece guarda o código inteiro no número, então
      // "80" não casava com "OP11-080" em lugar nenhum da busca.
      const tres = !idioma && digitos.length === 2 && /^(?:(?:OP|EB|PRB|GD)\d{2}|EX[BR]P?)$/.test(p);
      const c = `${p}-${idioma}${tres ? "0" + digitos : digitos}`;
      add(c, pesoHifen(c), m);
    }
    // Magic (e quem imprime "CÓDIGO • IDIOMA"), em duas partes: acha o set
    // ("HOB • EN", "MH3 EN") e casa o NÚMERO com ele.
    //   "0123/0281 R" / "MH3 • EN"  ->  "MH3 123";  "0042 R" / "HOB • EN" -> "HOB 42"
    // O número vem logo antes na carta, mas nem sempre no texto: o artista
    // fica na mesma linha do número ("0042 R  JOSU SOLANO" / "HOB EN") e o
    // modo sparse intercala os blocos. Então: número imediatamente antes
    // (peso 2); senão, um número COM ZERO À ESQUERDA ("0042" — o Magic
    // moderno preenche a 4 dígitos) ou uma fração de total >= 100 em qualquer
    // lugar do texto (peso 1). Os dígitos passam pela correção de OCR
    // ("004Z" -> 0042): antes o padrão exigia dígito puro e uma letra no fim
    // deixava "HOB 4" — carta errada — em vez de "HOB 42".
    // O código do set pode começar por dígito (Magic "2XM", "2X2", "40K"),
    // desde que tenha letra: "123 EN" não é set.
    const reSet = new RegExp(`\\b((?=[0-9]*[A-Z])[A-Z0-9]{3,4})\\s*[•·.\\-]?\\s*(?:${IDIOMAS})\\b`, "g");
    const NUM = "[0-9OILSBZ]";
    const reAntes = new RegExp(`\\b0*(${NUM}{1,4})(?:\\s*\\/\\s*0*(${NUM}{1,4}))?\\s*[A-Z]?\\s*$`);
    const reDepois = new RegExp(`^ *(?:[A-Z]{1,2} +)?0*(${NUM}{1,4})(?: *\\/ *0*(${NUM}{1,4}))?(?![A-Z0-9])`);
    const numero = (raw) => { const d = soDigitos(raw); return /^\d+$/.test(d) && parseInt(d, 10) > 0 ? parseInt(d, 10) : 0; };
    // `up` troca toda quebra de linha por espaço; a linha de verdade se
    // confere no texto original, que tem o mesmo comprimento.
    const bruto = String(texto || "");
    const mesmaLinha = (a, b) => bruto.length !== up.length || bruto.slice(a, b).indexOf("\n") < 0;
    // Riftbound: "RAD • 137/167 • EN" — set, fração e SÓ ENTÃO o idioma. A
    // fração sozinha já sai abaixo, mas ela repete entre sets (e entre jogos)
    // de mesmo total; com o set, a busca cai na carta.
    const reSetFrac = new RegExp(`\\b([A-Z][A-Z0-9]{2,3})\\s*[•·.\\-]?\\s*0*(${NUM}{1,3})[A-Z*]?\\s*\\/\\s*0*(${NUM}{1,3})\\s*[•·.\\-]?\\s*(?:${IDIOMAS})\\b`, "g");
    while ((m = reSetFrac.exec(up))) {
      const k = numero(m[2]);
      if (k && numero(m[3]) >= 10) add(`${m[1]} ${k}`, 2, m);
    }
    while ((m = reSet.exec(up))) {
      const set = m[1];
      const antes = up.slice(Math.max(0, m.index - 24), m.index).match(reAntes);
      // Fração de total pequeno logo antes é poder/resistência ("3/3"), não
      // número de carta: set do Magic tem 100+ cartas.
      const n = antes && !(antes[2] && numero(antes[2]) < 100) ? numero(antes[1]) : 0;
      if (n) { add(`${set} ${n}`, 2, { index: m.index - antes[0].length, 0: antes[0] + m[0] }); continue; }
      // Número DEPOIS do set, na mesma linha (2026-11-10): o Star Wars
      // Unlimited imprime "JTL • EN ◆ 760" — set, idioma, o símbolo da
      // raridade e só então o número —, e o Pokémon Scarlet & Violet,
      // "OBF EN 006/197". Antes só se olhava pra trás (Magic), e o SWU inteiro
      // não virava candidato. Cabe um sinal curto no meio (o símbolo da
      // raridade sai do OCR como uma letra ou duas). Exige um DÍGITO de
      // verdade — "MH3 EN LIZ DANFORTH" não pode virar "MH3 112" — e descarta
      // ano ("MH3 EN TM 2024 WIZARDS").
      const fimSet = m.index + m[0].length;
      const dep = up.slice(fimSet, fimSet + 16).match(reDepois);
      if (dep && /\d/.test(dep[1]) && mesmaLinha(fimSet, fimSet + dep[0].length)) {
        const k = numero(dep[1]);
        const ano = !dep[2] && /^(19|20)\d\d$/.test(soDigitos(dep[1]));
        if (k && !ano) { add(`${set} ${k}`, 2, { index: m.index, 0: m[0] + dep[0] }); continue; }
      }
      let solto;
      const reSolto = new RegExp(`\\b0(${NUM}{2,3})\\b|\\b0*(${NUM}{1,4})\\s*\\/\\s*0*(${NUM}{3,4})\\b`, "g");
      while ((solto = reSolto.exec(up))) {
        const k = solto[1] ? numero("0" + solto[1]) : (numero(solto[3]) >= 100 ? numero(solto[2]) : 0);
        if (k) { add(`${set} ${k}`, 1, solto); break; }
      }
    }
    // Lorcana: "12/204 · EN · 4"  ->  "4 12" (set 4, carta 12)
    const reLorcana = new RegExp(`\\b(\\d{1,3})\\s*\\/\\s*(\\d{3})\\s*[•·.\\-]?\\s*(?:${IDIOMAS})\\s*[•·.\\-]?\\s*(\\d{1,2})\\b`, "g");
    while ((m = reLorcana.exec(up))) add(`${m[3]} ${parseInt(m[1], 10)}`, 2, m);
    // FAB: WTR001, IRA002 (3 letras + 3 dígitos colados). Os History Pack são
    // os únicos que começam por dígito ("1HP001", "1HB001": 750 cartas).
    const reFab = /\b([A-Z]{3}|1H[A-Z])(\d{3})\b/g;
    while ((m = reFab.exec(resto))) add(m[1] + m[2], 2, m);
    // Godzilla Card Game: a carta de Rage numera fora do set e sem hífen
    // ("EGZ07"), e o reHifen não a vê (2026-11-11). As Rage "E06" ficam de
    // fora: E + dois dígitos é genérico demais pra virar candidato forte.
    const reRage = /\bEGZ([0-9OILSBZ]{2})\b/g;
    while ((m = reRage.exec(resto))) {
      const d = soDigitos(m[1]);
      if (/^\d{2}$/.test(d)) add("EGZ" + d, 3, m);
    }
    // Final Fantasy TCG: "1-001H", "27-120L" — o número do Opus, hífen, três
    // dígitos e a raridade colada (C, R, H, L, S). Começa por DÍGITO, e o
    // reHifen só lê prefixo com letra (2026-11-11).
    const reFF = /\b(\d{1,2})-([0-9OILSBZ]{3})([CRHLS])\b/g;
    while ((m = reFF.exec(resto))) {
      const d = soDigitos(m[2]);
      if (/^\d{3}$/.test(d)) add(`${parseInt(m[1], 10)}-${d}${m[3]}`, 3, m);
    }
    // Fração: 4/102, 009/094, 12/204 (Pokémon, Lorcana, Riftbound, Magic antigo).
    // COMO IMPRESSA primeiro, sem os zeros depois: o catálogo guarda o número
    // do jeito que a carta imprime ("009/094" no Pokémon moderno, "4/102" no
    // antigo) e a busca da borda casa palavra por prefixo — "9" não acha
    // "009". Testado no celular: a Nymble 009/094 saía como 9/94 e não achava.
    // Total abaixo de 10 quase sempre é lixo (barras do texto em japonês).
    const reFrac = /\b([0-9OILSBZ]{1,3})\s*\/\s*([0-9OILSBZ]{1,3})\b/g;
    while ((m = reFrac.exec(resto))) {
      const a = soDigitos(m[1]), b = soDigitos(m[2]);
      if (!/^\d+$/.test(a) || !/^\d+$/.test(b) || parseInt(b, 10) === 0) continue;
      const peso = parseInt(b, 10) >= 10 ? 2 : 0;
      add(`${a}/${b}`, peso, m);
      add(`${parseInt(a, 10)}/${parseInt(b, 10)}`, peso, m);
    }
    // Fração com LETRA depois do número: a arte alternativa do Riftbound
    // ("263a/298", que o OCR devolve em maiúscula). A letra é o que separa a
    // versão; sai como lida e, depois, sem ela (a letra pode ser lixo).
    const reFracLetra = /\b(\d{1,3})([A-D])\s*\/\s*(\d{2,3})\b/g;
    while ((m = reFracLetra.exec(resto))) {
      if (parseInt(m[3], 10) < 10) continue;
      add(`${m[1]}${m[2]}/${m[3]}`, 2, m);
      add(`${m[1]}/${m[3]}`, 2, m);
    }
    out.sort((x, y) => y.peso - x.peso || y.conf - x.conf || x.ordem - y.ordem);
    return out.slice(0, 6);
  }
  // Devolve os candidatos em ORDEM de confiança: o mais específico primeiro.
  // Cada candidato é um texto que a busca entende ("OP05-119", "4/102",
  // "MH3 123" — set e número separados por espaço, como na paleta Ctrl+K).
  function extrairCodigos(texto, palavras) {
    return extrair(texto, palavras).map((x) => x.codigo);
  }
  // Junta os candidatos de VÁRIAS leituras (escalas ou recortes diferentes da
  // mesma carta): quem aparece em mais de uma leitura ganha voto — dois OCRs
  // que erram o mesmo dígito do mesmo jeito é raro. Ordem: peso, votos,
  // confiança, e por fim a leitura mais antiga (a mais ampliada vem primeiro).
  function juntar(leituras) {
    const por = new Map();
    leituras.forEach((lista, i) => (lista || []).forEach((x) => {
      const j = por.get(x.codigo);
      if (j) { j.votos += 1; if (x.conf > j.conf) j.conf = x.conf; if (x.peso > j.peso) j.peso = x.peso; }
      else por.set(x.codigo, { codigo: x.codigo, peso: x.peso, conf: x.conf, votos: 1, leitura: i, ordem: por.size, origem: x.origem || "" });
    }));
    return Array.from(por.values())
      .sort((x, y) => y.peso - x.peso || y.votos - x.votos || y.conf - x.conf || x.leitura - y.leitura || x.ordem - y.ordem)
      .slice(0, 6);
  }

  // ── Detecção do JOGO (função PURA; testada em tests/scan-codes.test.mjs) ────
  // O mesmo número existe em vários jogos ("4/102" é Pokémon, mas "4" é um set
  // do Lorcana e um número do Magic), então buscar nos 13 de uma vez devolvia
  // Lorcana pra uma carta de Pokémon. Três pistas, somadas:
  //   1. o que a carta IMPRIME no rodapé (© Pokémon/Nintendo, Wizards of the
  //      Coast, Disney, Eiichiro Oda…) — a pista mais forte, +3 por palavra;
  //   2. o FORMATO do código (OP05- é One Piece, BT1- é Digimon, -EN001 é
  //      Yu-Gi-Oh; fração é Pokémon/Lorcana/Riftbound) — +2 por jogo possível.
  //      Formato que só UM jogo usa (OP05-, -EN001) vale como palavra impressa
  //      (+3 e certeza): as cartas do One Piece em inglês imprimem o copyright
  //      em japonês, então nenhuma palavra bate e o scanner lia a carta inteira
  //      (lenta) só pra confirmar o que o "OP" já dizia;
  //   3. o jogo da SESSÃO (a página de onde o scanner abriu) — +1, desempate.
  // Palavras que vários jogos dividem (BANDAI, SHUEISHA) ficam de fora.
  const PISTAS = {
    pokemon: [/POKEMON/, /\bILLUS\b/, /NINTENDO/, /CREATURES/, /GAME ?FREAK/, /\bHP\b/],
    magic: [/WIZARDS/, /\bCOAST\b/],
    lorcana: [/DISNEY/, /RAVENSBURGER/, /LORCANA/],
    onepiece: [/EIICHIRO/, /\bODA\b/],
    dbfw: [/BIRD ?STUDIO/, /TORIYAMA/, /DRAGON ?BALL/, /FUSION ?WORLD/],
    // Dragon Ball Super Card Game Masters: o mesmo rodapé do Fusion World
    // (BIRD STUDIO/SHUEISHA). Os dois empatam e o formato do código desempata
    // (BT10-001 aqui, FB01-001 lá).
    dbs: [/BIRD ?STUDIO/, /TORIYAMA/, /DRAGON ?BALL/],
    digimon: [/DIGIMON/, /AKIYOSHI/, /HONGO/],
    gundam: [/GUNDAM/, /SOTSU/, /SUNRISE/],
    ygo: [/KONAMI/, /TAKAHASHI/, /YU-?GI-?OH/],
    fab: [/LEGEND ?STORY/, /FLESH ?AND ?BLOOD/],
    riftbound: [/RIOT ?GAMES/, /RIFTBOUND/, /LEAGUE ?OF ?LEGENDS/, /\d{4} ?RGI\b/],
    unionarena: [/UNION ?ARENA/],
    hololive: [/HOLOLIVE/],
    // Duel Masters (2026-11-13): o nome do jogo no verso e a Takara Tomy no
    // rodapé. O número é a fração "N/T", que cinco outros jogos também usam.
    duelmasters: [/DUEL ?MASTERS/, /TOMY/],
    shadowverse: [/SHADOWVERSE/, /CYGAMES/],
    naruto: [/NARUTO/, /KISHIMOTO/],
    // O de 2027 imprime a mesma marca que o vintage: os dois empatam e a busca
    // vai nos dois (sem a pista, a carta nova era filtrada pro vintage).
    narutocg: [/NARUTO/, /KISHIMOTO/],
    // Naruto Boruto Card Game (Chrono Clash System, 2019–2020): o rodapé é
    // "©2002 MASASHI KISHIMOTO / 2017 BORUTO". O KISHIMOTO bate nos outros
    // dois; o BORUTO e o formato do código (NB02-48) desempatam. Sem a pista,
    // a carta era filtrada pro vintage e pro jogo de 2027 e não era achada.
    narutoboruto: [/BORUTO/],
    hxh: [/HUNTER/, /TOGASHI/],
    // Jogos que entraram no catálogo depois do scanner e não tinham pista
    // nenhuma (2026-11-10): 11 dos 24 jogos. Só o que a carta IMPRIME em
    // letra latina e é só dela — o SWU assina "© LFL © FFG"; o Harry Potter
    // (2001, da Wizards) traz "Wizards" E "Warner Bros."/"Harry Potter", e
    // duas pistas vencem a única do Magic. O vintage japonês (Carddass,
    // Miracle Battle) não tem texto que o modelo inglês leia: fica sem.
    swu: [/\bLFL\b/, /\bFFG\b/, /LUCASFILM/, /STAR ?WARS/],
    weiss: [/WEISS/, /SCHWARZ/, /BUSHIROAD/],
    harrypotter: [/HARRY ?POTTER/, /WARNER ?BROS/],
    lotr: [/DECIPHER/, /TOLKIEN/, /NEW ?LINE/],
    wow: [/BLIZZARD/, /WARCRAFT/, /CRYPTOZOIC/],
    sorcery: [/CURIOSA/, /SORCERY/],
    cyberpunk: [/CYBERPUNK/, /CD ?PROJEKT/],
    dbz: [/FUNIMATION/, /SCORE ?ENTERTAINMENT/],
    // Godzilla Card Game: "TM & © TOHO" no rodapé. O nome "Godzilla" não
    // entra: ele está na arte e no nome de carta do Magic (Ikoria) também.
    godzilla: [/\bTOHO\b/],
    // "©PALWORLD" no canto da carta (a 2ª edição do BP01 leva um "II" antes).
    palworld: [/PALWORLD/, /POCKETPAIR/],
    // Final Fantasy TCG: "© SQUARE ENIX" no rodapé. O "Final Fantasy" não
    // entra: é nome de set do Magic (Universes Beyond) também.
    fftcg: [/SQUARE ?ENIX/],
    // Cardfight!! Vanguard: o nome do jogo no verso e no rodapé. "BUSHIROAD"
    // sozinho é do Weiss (a mesma editora); o formato do código desempata.
    vanguard: [/VANGUARD/, /CARDFIGHT/],
    // Naruto Mythos TCG: o rodapé é "C 3/130  1° EDITION NARUTO MYTHOS TCG"
    // (nas Legendary, "N. M. TCG"). O "NARUTO" bate no vintage e no de 2027
    // também; o "MYTHOS" e a fração desempatam.
    narutomythos: [/MYTHOS ?TCG/, /\bN\. ?M\. ?TCG\b/],
    // Naruto Kayou: a marca vai impressa no verso e em mosaico na frente.
    narutokayou: [/KAYOU/],
    // Marvel Hero Rush: o nome do jogo. "MARVEL" sozinho não entra: o Magic
    // tem sets da Marvel (Universes Beyond) com o © dela no rodapé.
    herorush: [/HERO ?RUSH/],
    // Rush of Ikorr: o nome do jogo (verso). O "©2025 UDC" do rodapé fica de
    // fora: a Upper Deck também publicou o WoW TCG.
    ikorr: [/IKORR/]
  };
  const FORMATOS = [
    // "EB01-001" é o Extra Booster do One Piece e o Event Pack do Marvel Hero
    // Rush (2026-11-19): vale pros dois, e a pista impressa ou o jogo da
    // sessão desempatam.
    [/^(OP|PRB)\d{2}-/, ["onepiece"]],
    [/^EB\d{2}-/, ["onepiece", "herorush"]],
    // Marvel Hero Rush: booster (BP01-001), Special e Lite Pack (SP01-, LP01-),
    // Starter Deck (SD01-001, três dígitos: o starter do Dragon Ball Super
    // Masters tem dois), Promotion Pack (PB01-) e Treasure Booster (TB01-001,
    // que a regra do Themed Booster do Masters, mais abaixo, também aceita:
    // nesse código valem os dois jogos, e a pista ou a sessão desempatam).
    [/^(?:BP|SP|LP|SD|PB|TB)\d{2}-\d{3}$/, ["herorush"]],
    // "ST01-001" é starter de três jogos e o Story Booster do DBFW (144
    // cartas, que antes iam pra busca só como One Piece/Digimon).
    [/^ST\d{2}-\d{3}$/, ["onepiece", "gundam", "digimon", "dbfw"]],
    [/^ST\d{1,2}-\d{2}$/, ["digimon"]],
    // BT e EX também são do Dragon Ball Super Masters (BT10-001, EX21-05).
    [/^(BT|EX|RB|LM)\d{1,2}-/, ["digimon", "dbs"]],
    [/^P-\d{3}$/, ["digimon", "onepiece", "dbs"]],
    [/^(GD\d{2}|EXB|EXR|EXBP|EXRP)-/, ["gundam"]],
    [/^(FB|FS|FC|FP)\d{0,2}-/, ["dbfw"]],
    // Manga Booster do DBFW (SB01-001): sem isto o código valia peso 1, o
    // jogo não saía do formato (o DBFW imprime o copyright NA VERTICAL,
    // "©B.S./S., T.A", e o OCR não lê) e toda leitura ia até a carta inteira.
    // Dígitos exigidos: o Yu-Gi-Oh tem sets "SB" com letra (SBAD-EN001).
    [/^SB\d{2}-\d{3}$/, ["dbfw"]],
    // Dragon Ball Super Masters (14/11/2026): Themed Booster (TB1-001), Draft
    // Box (DB1-001), Expert Deck (XD1-01), starter (SD1-01, dois dígitos no
    // número), Battle Evolution (EB1-01) e os marcadores de energia (M-24).
    [/^(TB|DB|XD)\d{1,2}-\d{2,3}$/, ["dbs"]],
    [/^(SD|EB)\d{1,2}-\d{2}$/, ["dbs"]],
    [/^M-\d{2}$/, ["dbs"]],
    // Naruto Boruto Card Game: "NB02-48-EB" (set, número de dois dígitos e o
    // tipo: B, A ou EB). O extrair devolve "NB02-48"; nenhum outro jogo usa
    // dois dígitos depois de "NB0x-".
    [/^NB\d{2}-\d{2}$/, ["narutoboruto"]],
    // hololive OFFICIAL CARD GAME: "hBP01-001", "hSD12-003", "hEB01-020", as
    // Cheer "hY01-001" / "hYS01-001" e a promo "hPR-012" (2026-11-13). O "h"
    // minúsculo da marca chega em caixa alta do extrair.
    [/^H(?:(?:BP|SD|EB|YS?)\d{2}|PR)-\d{3}$/, ["hololive"]],
    // Rush of Ikorr: o código do set, de três ou quatro letras com R na
    // frente, e o número ("ROI-001 R", "RIPC-007 R"; a raridade ao lado fica
    // de fora). Nenhum outro jogo do catálogo numera assim (medido em
    // 22/11/2026), então o formato basta pra dizer o jogo.
    [/^R[A-Z]{2,3}-\d{3}$/, ["ikorr"]],
    // Shadowverse: Evolve: "BP01-001EN", a paralela com a sigla antes do
    // número ("BP19-SL16EN", "CP01-P40EN"), o Gloryfinder com a letra do deck
    // ("GFB01a-055EN") e a promo "PR-245EN" (2026-11-13). O "EN" colado no
    // fim com hífen é só dele: o Vanguard usa barra ("BT01/046EN").
    [/^(?:[A-Z]{2,3}\d{2}[A-D]?|PR)-[A-Z]{0,3}\d{2,3}EN$/, ["shadowverse"]],
    [/^[A-Z0-9]{2,4}-[A-Z]{2}\d{3}/, ["ygo"]],
    [/^U[EP][A-Z0-9]{2,5}\//, ["unionarena"]],
    [/^[A-Z0-9]{2,4}\/(?:EN-)?[SW][A-Z]{0,2}\d{2,3}-/, ["weiss"]],
    [/^(?:[A-Z]{3}|1H[A-Z])\d{3}$/, ["fab"]],
    // Godzilla Card Game: EBP01-001 (booster), ESD01- (starter), ESC01-
    // (Sleeve & Card Set), EPR-015 (promo) e as Rage EGZ07 (2026-11-11).
    // O Palworld (Bushiroad também) imprime o MESMO "EBP01-001" e "EPR-001":
    // esses dois são dos dois jogos, e quem decide é a pista impressa (TOHO ×
    // ©PALWORLD) e o índice de sets. ETD, ESS e ESOUL só existem no Palworld.
    [/^(?:EBP\d{2}|EPR)-/, ["godzilla", "palworld"]],
    [/^E(?:SD|SC)\d{2}-/, ["godzilla"]],
    [/^E(?:TD|SS)\d{2}-\d{3}|^ESOUL-\d{3}/, ["palworld"]],
    [/^EGZ\d{2}$/, ["godzilla"]],
    // Final Fantasy TCG: 1-001H (Opus e starters) e as séries fora do Opus,
    // PR-001 (promo), B-001 (Boss Deck), Re-001H (Legacy Collection) e
    // W24-001 (World Champion Decks), sozinhas ou no número duplo (2026-11-11).
    [/^\d{1,2}-\d{3}[CRHLS]$/, ["fftcg"]],
    [/^(?:PR|RE|W\d{2})-\d{3}$/, ["fftcg"]],
    // O B-001 sozinho é também a carta de BATALHA do Alchemic Card Battle do
    // Fullmetal Alchemist (B-001 a B-099, 2004–2005): os dois jogos empatam e
    // a busca decide (22/11/2026). As C- e E- de lá são de uma letra só e não
    // viram formato (o C-001 é também do Crusade).
    [/^B-\d{3}$/, ["fftcg", "fma"]],
    [/^(?:PR|RE|B|W\d{2})-\d{3}[CRHLS]?\/\d{1,2}-\d{3}[CRHLS]$/, ["fftcg"]],
    // Cardfight!! Vanguard: SET/NÚMERO com o "EN" no fim (2026-11-13).
    [/^[A-Z0-9]+(?:-[A-Z0-9]+)?\/[A-Z0-9+]*\d{2,4}[A-Z]?EN$/, ["vanguard"]],
    // Naruto Kayou: série, sigla da raridade e número (ver reKayou).
    [/^NR[A-Z]{1,6}-?\d{0,2}-[A-Z]{1,4}-\d{3}/, ["narutokayou"]],
    // Fração: os jogos que numeram "N/T" (o Naruto Mythos TCG entrou em
    // 2026-11-12, "3/130"). SWU e Harry Potter não
    // estavam aqui, e a fração deles era filtrada pros outros três — só
    // achava se nenhum set de Pokémon/Lorcana/Riftbound tivesse o mesmo total.
    [/^\d+[A-D]?\/\d+$/, ["pokemon", "lorcana", "riftbound", "swu", "harrypotter", "narutomythos", "duelmasters"]],
    // "SET NÚMERO": Magic ("MH3 123"), SWU ("JTL 760") e Riftbound ("RAD
    // 137"). Quem diz qual dos três é a pista impressa (Wizards, LFL/FFG,
    // RGI) ou o índice de sets do catálogo (ver indiceDeSets).
    [/^(?=[0-9]*[A-Z])[A-Z0-9]{3,4} \d+$/, ["magic", "swu", "riftbound"]],
    [/^\d{1,2} \d+$/, ["lorcana"]]
  ];
  //   4. ONDE o código foi lido (`origens`: código -> "topo" | "base"). O
  //      Gundam é o único que imprime o código no ALTO da carta; os outros,
  //      no rodapé. "ST01-005" é Gundam lido no topo e One Piece/Digimon lido
  //      embaixo — antes o ST10-003 do One Piece voltava como carta do Gundam.
  //   5. o ÍNDICE DE SETS do catálogo (`indice`: chave do set -> jogos que o
  //      têm; ver indiceDeSets). O formato diz "pode ser Magic, SWU ou
  //      Riftbound"; o set diz qual: "JTL" só existe no SWU. Quando o formato
  //      admite vários jogos e o set do código existe em só alguns deles,
  //      ficam esses — e um só vale como palavra impressa. Sem índice (dev,
  //      rede fora), tudo segue como antes.
  function detectarJogo(texto, codigos, sessao, origens, indice) {
    const up = String(texto || "").toUpperCase();
    const pontos = {};
    const soma = (g, n) => { pontos[g] = (pontos[g] || 0) + n; };
    let impresso = false; // pista decisiva bateu (formato ambíguo + sessão nunca dão certeza)
    Object.keys(PISTAS).forEach((g) => PISTAS[g].forEach((re) => { if (re.test(up)) { soma(g, 3); impresso = true; } }));
    (codigos || []).slice(0, 2).forEach((c) => {
      const onde = origens && origens[c];
      if (onde === "topo" && /^[A-Z]+\d*-\d{3}$/.test(c)) { soma("gundam", 3); impresso = true; return; }
      const doSet = indice && indice.size ? indice.get(chaveDoSet(c)) : null;
      // Código que nenhum formato conhece, mas cujo set existe: os jogos do
      // set ("LOB-032" é do Yu-Gi-Oh porque LOB é set dele).
      if (doSet && c.indexOf("-") > 0 && !FORMATOS.some(([re]) => re.test(c))) {
        if (doSet.length === 1) { soma(doSet[0], 3); impresso = true; } else doSet.forEach((g) => soma(g, 2));
      }
      FORMATOS.forEach(([re, gs]) => {
        if (!re.test(c)) return;
        let cabe = onde === "base" && gs.length > 1 ? gs.filter((g) => g !== "gundam") : gs;
        if (doSet && /^\S+ \d+$/.test(c)) {
          // "SET NÚMERO" é formato de qualquer jogo: quem tem o set é quem o
          // índice diz ("DIS" é promo do Lorcana E set do Magic).
          cabe = doSet;
        } else if (doSet && cabe.length > 1) {
          const comSet = cabe.filter((g) => doSet.includes(g));
          if (comSet.length) cabe = comSet;
        }
        if (cabe.length === 1) { soma(cabe[0], 3); impresso = true; } else cabe.forEach((g) => soma(g, 2));
      });
    });
    if (sessao && sessao !== "hub") soma(sessao, 1);
    const jogos = Object.keys(pontos).sort((a, b) => pontos[b] - pontos[a] || a.localeCompare(b));
    // "Confiante" = alguma pista decisiva bateu (>= 3) e ninguém empata.
    const confiante = impresso && pontos[jogos[0]] >= 3 && (jogos.length === 1 || pontos[jogos[1]] < pontos[jogos[0]]);
    // Sem pista nenhuma: todos os jogos valem (a busca decide).
    return { jogos, pontos, confiante, restritos: jogos.filter((g) => pontos[g] >= 2) };
  }

  // ── ENCAIXE NO CATÁLOGO (funções PURAS; testadas em tests/scan-encaixe.test.mjs) ──
  // O OCR devolve texto; o catálogo é um vocabulário FECHADO. Até 2026-11-10 a
  // ponte entre os dois era só formato e busca: qualquer coisa com cara de
  // código ia pra borda, que casa palavra por prefixo e por NOME, e o primeiro
  // resultado virava "a carta". Na bancada (139 cartas reais, foto simulada)
  // isso deu 38 certas e 26 ERRADAS, 13 delas sem aviso nenhum: "4/3" achava
  // uma promo do Lorcana, "71/204" do Lorcana achava um Pokémon chinês de set
  // com 204 cartas, "YOU 4" achava "If I Didn't Have You". Estas funções
  // fecham a ponte: o resultado tem de CASAR com o código, o set tem de
  // EXISTIR, e o que ficar em dúvida é resolvido pela foto (estadoDaFoto).
  const normKey = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  // O resultado da busca CASA com o código lido? Em qualquer escrita da carta
  // (`formas`, o cardCodeForms do shared); pelo começo do número guardado,
  // quando o que sobra é só a raridade grudada ("BT1-003" de "BT1-003 R",
  // "P-214" de "P - 214 P", "E001" de "E001S"); e "SET NÚMERO" pelo set E
  // pelo número ("1 11" do Lorcana colado dava "111", a carta 111).
  function casaCodigo(codigo, card, formas) {
    const fs = formas ? formas(card) : [card.number];
    const sn = /^(\S+) (\d+)$/.exec(String(codigo).trim());
    if (sn) {
      return normKey(card.setId) === normKey(sn[1])
        && fs.some((f) => normKey(f) === sn[2] || (/^\d+$/.test(f) && parseInt(f, 10) === parseInt(sn[2], 10)));
    }
    const alvo = normKey(codigo);
    if (!alvo) return false;
    if (fs.some((f) => normKey(f) === alvo)) return true;
    const num = normKey(card.number);
    return /[a-z]/.test(alvo) && alvo.length >= 4 && num.indexOf(alvo) === 0 && /^[a-z]*$/.test(num.slice(alvo.length));
  }
  // Chave do SET de um código, pra consultar o índice de sets: o que vem antes
  // do número. "MH3 123" -> mh3; "OP05-119" -> op05; "LOB-EN001" -> lob;
  // "UE21BT/RLY-1-082" -> ue21bt; "SAO/S20-E001" -> saos20 (o set do Weiss é
  // título + lado). Fração e código colado (FAB) não têm set: "".
  function chaveDoSet(codigo) {
    const c = String(codigo || "").trim();
    const sn = /^(\S+) \d+$/.exec(c);
    if (sn) return normKey(sn[1]);
    if (/^U[EP][A-Z0-9]{2,5}\//.test(c)) return normKey(c.slice(0, c.indexOf("/")));
    const i = c.lastIndexOf("-");
    if (i < 1 || /^\d+[A-D]?\/\d+$/.test(c)) return "";
    return normKey(c.slice(0, c.indexOf("/") >= 0 ? i : c.indexOf("-")));
  }
  // Candidatos que o catálogo desmente saem ANTES da busca. "SET NÚMERO" só
  // vale se o set existe em algum jogo: o padrão do Magic casa qualquer
  // palavra de 3-4 letras seguida de idioma ("YOU EN 4", "DAKK 1"), e o
  // Pokémon Scarlet & Violet imprime um código de set que o catálogo não
  // guarda ("OBF EN 006/197" — a fração dele segue na lista). E o contrário:
  // código com hífen de prefixo "desconhecido" (peso 1) cujo prefixo É um set
  // do catálogo ("LOB-032", o Yu-Gi-Oh antigo sem o "-EN") sobe pra peso 2 —
  // quem diz que aquilo é código é o catálogo, não a lista de formatos. Sem
  // índice, nada muda.
  function filtrarPorIndice(cands, indice) {
    if (!indice || !indice.size) return cands;
    return cands.filter((x) => !/^\S+ \d+$/.test(x.codigo) || indice.has(chaveDoSet(x.codigo)))
      .map((x) => (x.peso === 1 && x.codigo.indexOf("-") > 0 && indice.has(chaveDoSet(x.codigo)) ? Object.assign({}, x, { peso: 2 }) : x));
  }
  // Os "SET NÚMERO" que o filtro acima tirou: o set lido não existe, mas pode
  // estar a UMA letra de um que existe ("OMU 257" é "DMU 257": o D virou O).
  // Não vão pra busca; vão pros vizinhos do set (vizinhosDoSet).
  function orfaosDoIndice(cands, indice) {
    if (!indice || !indice.size) return [];
    return cands.filter((x) => /^\S+ \d+$/.test(x.codigo) && x.peso >= 1 && !indice.has(chaveDoSet(x.codigo)));
  }
  // VIZINHOS de um código: o mesmo código com UM dígito do número trocado.
  // É o erro que sobra do OCR sob desfoque ("OP05-119" lido "OP05-110",
  // "LOB-032" lido "LOB-042", Lorcana "76" lido "16") — e ele cai numa carta
  // que EXISTE, então a busca sozinha não tem como desconfiar. Quando a foto
  // desmente o resultado, os vizinhos que existem vão pra foto decidir. Na
  // frente, as trocas que o Tesseract mais faz em texto miúdo.
  const CONFUNDE = { 0: "869", 1: "74", 2: "73", 3: "895", 4: "19", 5: "638", 6: "580", 7: "12", 8: "0369", 9: "0834" };
  function vizinhosDoNumero(codigo) {
    const c = String(codigo || "");
    // O número: numa fração, o de antes da barra; fora dela, a última
    // sequência de dígitos.
    const fr = /^(\d+)([A-D]?\/\d+)$/.exec(c);
    const m = fr ? { ini: 0, num: fr[1] } : (() => { const k = /(\d+)(\D*)$/.exec(c); return k ? { ini: k.index, num: k[1] } : null; })();
    if (!m) return [];
    const antes = c.slice(0, m.ini), depois = c.slice(m.ini + m.num.length);
    const prov = [], resto = [];
    for (let i = 0; i < m.num.length; i++) {
      for (let d = 0; d <= 9; d++) {
        if (String(d) === m.num[i]) continue;
        const novo = antes + m.num.slice(0, i) + d + m.num.slice(i + 1) + depois;
        ((CONFUNDE[m.num[i]] || "").indexOf(String(d)) >= 0 ? prov : resto).push(novo);
      }
    }
    return prov.concat(resto);
  }
  // Vizinhos do SET: o set lido não é set de jogo nenhum, mas fica a um
  // caractere de um que é — um trocado ("OP00-119" -> OP05, "OMU 257" -> DMU)
  // ou o começo engolido ("B04-094" -> FB04, "P-063" -> RP, "AD-EN043" ->
  // DUAD: até dois caracteres). `ids`: os ids de set (como o catálogo
  // escreve) dos jogos possíveis. Pra código com hífen e pra "SET NÚMERO".
  function vizinhosDoSet(codigo, ids) {
    const c = String(codigo || "");
    const m = /^([A-Z0-9]{1,6})(-(?:[A-Z]{2})?)(\d{2,4})$/.exec(c) || /^([A-Z0-9]{2,5})( )(\d{1,4})$/.exec(c);
    if (!m) return [];
    const p = m[1], out = [];
    (ids || []).forEach((id) => {
      const s = String(id).toUpperCase();
      if (!/^[A-Z0-9]{2,6}$/.test(s) || s === p) return;
      let perto = false;
      if (s.length === p.length) {
        let dif = 0;
        for (let i = 0; i < s.length; i++) if (s[i] !== p[i]) dif++;
        perto = dif === 1;
      } else perto = s.length > p.length && s.length <= p.length + (p.length >= 2 ? 2 : 1) && s.slice(s.length - p.length) === p;
      const v = `${s}${m[2]}${m[3]}`;
      if (perto && out.indexOf(v) < 0) out.push(v);
    });
    return out;
  }
  // O que a FOTO diz de um resultado. `sim`: a maior semelhança entre a foto
  // e as miniaturas dos achados (null = nenhuma imagem chegou). `forte`: o
  // código tem formato plausível (peso >= 2) e o resultado CASA com ele;
  // `peso`: o peso do candidato.
  //   certo   — a foto confirma (>= FOTO_CONFIRMA);
  //   duvida  — código forte que a foto não confirma: fica, marcado pra
  //             conferir (foto com reflexo, imagem do catálogo diferente da
  //             carta), enquanto nada melhor aparecer. Abaixo de FOTO_NEGA só
  //             fica o formato de jogo (peso 3): fração e "SET NÚMERO" são o
  //             que o lixo do OCR mais imita;
  //   semfoto — formato de jogo (peso 3) e nenhuma imagem pra comparar (a
  //             carta não tem imagem, a rede não entregou): vale a busca,
  //             como sempre valeu. Fração e "SET NÚMERO" sem imagem ficam em
  //             DÚVIDA: na bancada, as duas últimas erradas sem aviso eram
  //             "249/288" e "DIS 5" casando com carta sem miniatura;
  //   negado  — o resto: resultado fraco que a foto não confirma.
  // Calibrado na bancada de 2026-11-10 (139 cartas, 13 jogos): carta certa
  // dá 0,96-0,99 com a imagem limpa e 0,65-0,98 com a foto simulada (borrão,
  // reflexo, tom de lâmpada, carta torta); carta errada dá -0,07 a 0,32 e, na
  // mesma moldura do mesmo jogo, até 0,53.
  const FOTO_CONFIRMA = 0.6, FOTO_NEGA = 0.42;
  // O que entra PELA FOTO (vizinho de código, número solto, palavra do set
  // travado) passa por régua mais alta: ver melhorPelaFoto.
  const FOLGA_REPARO = 0.06, MARGEM_REPARO = 0.08;
  function estadoDaFoto(sim, forte, peso) {
    if (typeof sim !== "number") return !forte ? "negado" : peso >= 3 ? "semfoto" : "duvida";
    if (sim >= FOTO_CONFIRMA) return "certo";
    if (forte && (sim >= FOTO_NEGA || peso >= 3)) return "duvida";
    return "negado";
  }
  // RECONHECIMENTO PELA ARTE, no set travado (2026-11-10). Com o set travado
  // o scanner baixa as miniaturas dele uma vez e guarda a assinatura de cada
  // carta; daí em diante a foto é comparada com o SET INTEIRO, sem ler código
  // nenhum. É a fase 2 do plano (docs/PLANO-SCANNER.md) no recorte que cabe
  // no aparelho: o set é o filtro, a assinatura decide. Cobre o que o código
  // não cobre — o jogo que imprime só o número (Dragon Ball Z, LOTR,
  // Carddass, HxH) ou nem isso (WoW, Sorcery) — e, quando a arte é
  // inconfundível, dispensa o OCR: a leitura cai de ~2 s pra menos de meio.
  //
  // `sims[i]`: a semelhança da foto com a carta i do set (null = sem
  // assinatura). Vale a mais parecida se passar da régua (a mesma do que
  // entra pela foto) e tiver FOLGA sobre a melhor das que não empatam com
  // ela. As que empatam (EMPATE_ARTE) são a mesma arte em outra versão —
  // foil, carimbo, reimpressão no mesmo set — e vão junto: `claro` diz se a
  // arte apontou UMA carta. null = a arte não decide.
  const EMPATE_ARTE = 0.03;
  function escolherPelaArte(sims) {
    let i = -1;
    sims.forEach((x, k) => { if (typeof x === "number" && (i < 0 || x > sims[i])) i = k; });
    if (i < 0 || sims[i] < FOTO_CONFIRMA + FOLGA_REPARO) return null;
    const empates = [], resto = [];
    sims.forEach((x, k) => { if (typeof x === "number") (x >= sims[i] - EMPATE_ARTE ? empates : resto).push(k); });
    const rival = resto.reduce((m, k) => Math.max(m, sims[k]), -1);
    if (sims[i] - rival < MARGEM_REPARO) return null;
    empates.sort((a, b) => sims[b] - sims[a] || a - b);
    return { i, sim: sims[i], empates, claro: empates.length === 1 };
  }
  // Sets que casam com o que a pessoa digitou no seletor da trava: todas as
  // palavras no nome ou no id, sem acento nem caixa. `jogo`: só os dele, se
  // dado. Os do jogo da sessão e os que COMEÇAM pelo texto vêm antes.
  function filtrarSets(sets, texto, jogo, sessao) {
    const limpa = (x) => String(x || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    const termos = limpa(texto).split(/\s+/).filter(Boolean);
    const nota = (st) => {
      const alvo = `${limpa(st.name)} ${limpa(st.id)}`;
      if (!termos.every((w) => alvo.indexOf(w) >= 0)) return -1;
      return (st.game === sessao ? 2 : 0) + (termos.length && limpa(st.name).indexOf(termos[0]) === 0 ? 1 : 0);
    };
    return (sets || []).filter((st) => !jogo || st.game === jogo)
      .map((st, k) => ({ st, n: nota(st), k }))
      .filter((x) => x.n >= 0)
      .sort((a, b) => b.n - a.n || a.k - b.k)
      .slice(0, 40)
      .map((x) => x.st);
  }
  // Com o SET TRAVADO, o vocabulário é o do set: qualquer palavra do texto
  // lido que seja o NÚMERO de uma carta dele é candidata — é o que deixa ler
  // o jogo que imprime só o número (Dragon Ball Z "60", LOTR "15", HxH
  // "C01"), onde formato nenhum tem como dizer que aquilo é código. Devolve
  // as cartas, das palavras mais específicas (com letra, mais longas) pras
  // menos; quem chama confere pela foto, porque número solto tem em toda
  // carta (ataque, custo, ano).
  function cartasPelasPalavras(cartas, texto) {
    const palavras = String(texto || "").toUpperCase().split(/[^A-Z0-9]+/).filter(Boolean);
    const vistas = new Set(), out = [];
    const chaves = Array.from(new Set(palavras.map((w) => (/^\d+$/.test(w) ? String(parseInt(w, 10)) : w.toLowerCase()))))
      .sort((x, y) => (/[a-z]/.test(y) ? 1 : 0) - (/[a-z]/.test(x) ? 1 : 0) || y.length - x.length);
    chaves.forEach((k) => {
      (cartas || []).forEach((c) => {
        const n = normKey(c.number);
        if (!n || vistas.has(c.id)) return;
        if (n === k || (/^\d+$/.test(n) && /^\d+$/.test(k) && parseInt(n, 10) === parseInt(k, 10))) { vistas.add(c.id); out.push(c); }
      });
    });
    return out;
  }

  // ── ÍNDICE DE SETS do catálogo ──────────────────────────────────────────────
  // O manifest de cada jogo (a lista de sets, ~120 KB gz os 24 juntos) já era
  // baixado pela primeira busca por código; aqui ele desce em paralelo
  // enquanto a pessoa enquadra e vira um índice: chave do set -> jogos que o
  // têm (`ids`: os ids de set de cada jogo, pros vizinhos). O mesmo id existe
  // em mais de um jogo ("OP05" é set do One Piece e um pacote de torneio do
  // Yu-Gi-Oh), então o índice não decide sozinho: ele estreita o que o
  // FORMATO já admite (detectarJogo). Em dev não há manifest: o índice sai
  // vazio e tudo segue pelo formato, como antes.
  const manifestos = {};
  function manifestDe(g) {
    if (!manifestos[g]) {
      manifestos[g] = (async () => {
        if (window.SLEEVU && window.SLEEVU.game === g && window.TCG_MANIFEST) return window.TCG_MANIFEST;
        try {
          const r = await fetch(shared.gameDataDir(g) + "manifest.generated.js");
          if (!r.ok) return null;
          const tx = await r.text();
          return JSON.parse(tx.slice(tx.indexOf("{"), tx.lastIndexOf("}") + 1));
        } catch (e) { return null; }
      })();
    }
    return manifestos[g];
  }
  function montarIndice(pares) {
    const mapa = new Map();
    mapa.ids = {};
    mapa.sets = []; // todos os sets, pro seletor da trava: { game, id, name, lang, n }
    pares.forEach(([g, m]) => {
      const sets = (m && m.sets) || [];
      mapa.ids[g] = sets.map((x) => String(x.id));
      sets.forEach((x) => mapa.sets.push({ game: g, id: String(x.id), name: String(x.name || x.id), lang: x.language || "en", n: Number(x.count) || 0 }));
      sets.forEach((x) => {
        const k = normKey(x.id);
        if (!k) return;
        const v = mapa.get(k) || [];
        if (v.indexOf(g) < 0) v.push(g);
        mapa.set(k, v);
      });
    });
    return mapa;
  }
  let indicePromessa = null;
  function indiceDeSets() {
    if (!indicePromessa) {
      indicePromessa = Promise.all((shared.GAME_SLUGS || []).map((g) => manifestDe(g).then((m) => [g, m])))
        .then(montarIndice)
        .catch(() => montarIndice([]));
    }
    return indicePromessa;
  }

  // ── Busca do candidato no catálogo ──────────────────────────────────────────
  // `jogos`: lista ORDENADA de jogos permitidos (vazia = todos). A borda é
  // consultada por jogo quando são poucos — resposta menor e mais precisa.
  // `soLocal`: só o manifest e os chunks já baixados, sem ida à borda — é
  // como os VIZINHOS de um código são procurados (até uma dúzia por leitura).
  // Cada resultado sai com `exato`: se a carta CASA com o código (casaCodigo).
  // Havendo algum exato, os outros saem — são o que a borda achou por prefixo
  // ou pelo NOME; sem nenhum, ficam marcados, e só a foto os confirma.
  async function buscar(codigo, jogos, soLocal, limite) {
    const permitidos = jogos && jogos.length ? jogos : null;
    const permite = (g) => !permitidos || permitidos.includes(g);
    const posicao = (g) => (permitidos ? permitidos.indexOf(g) : 0);
    const vistos = new Set();
    const out = [];
    const add = (card, game) => {
      if (!card) return;
      const k = `${game}:${card.id}`;
      if (!vistos.has(k)) { vistos.add(k); out.push({ card, game }); }
    };
    // 1) Set + número EXATOS pelo manifest do jogo (a busca por código da
    //    paleta): baixa só o chunk do set certo.
    try { (await shared.cmdkCardsByCode(codigo)).forEach((h) => { if (permite(h.game)) add(h.card, h.game); }); }
    catch (e) { /* sem manifest/catálogo: segue pra borda */ }
    // 2) Borda (D1): indexa as palavras do número, então acha "4/102" em
    //    qualquer set de 102 cartas e "BT1-001" mesmo quando o setId do
    //    catálogo é "BT-01". Hidrata só as cartas devolvidas.
    if (out.length < 3 && !soLocal) {
      let hits;
      if (permitidos && permitidos.length <= 3) {
        const porG = await Promise.all(permitidos.map((g) => shared.searchApi(g, codigo, limite || 8)));
        hits = [].concat.apply([], porG.map((h, i) => (h || []).map((x) => Object.assign({ g: permitidos[i] }, x))));
      } else {
        hits = (await shared.searchApi("all", codigo, 12) || []).filter((h) => permite(h.g || "pokemon"));
      }
      if (hits && hits.length) {
        const porJogo = Object.create(null);
        hits.forEach((h) => { const g = h.g || "pokemon"; (porJogo[g] = porJogo[g] || []).push(h.i); });
        try {
          const cat = await shared.loadOwnedAcrossGames(porJogo);
          const byId = new Map((cat.cards || []).map((c) => [c.id, c]));
          hits.forEach((h) => { const c = byId.get(h.i); if (c) add(c, h.g || c.game || "pokemon"); });
        } catch (e) { /* rede oscilou: fica com o que já tem */ }
      }
    }
    // Número exato primeiro ("4/102" antes de um "4" solto), depois a ordem
    // de confiança dos jogos. "Exato" em qualquer escrita do código
    // (cardCodeForms): "009/094" lido na carta é exato pra carta guardada
    // como "9" + total 94.
    out.forEach((h) => { h.exato = casaCodigo(codigo, h.card, shared.cardCodeForms); });
    const exatos = out.filter((h) => h.exato);
    const lista = exatos.length ? exatos : out;
    lista.sort((a, b) => posicao(a.game) - posicao(b.game));
    return lista.slice(0, limite || 12);
  }

  // ── Trava de SET (funções PURAS; testadas em tests/scan-trava.test.mjs) ─────
  // Quem abre booster sabe o set: travado nele, a busca roda nas cartas do set
  // que já estão na memória (sem ida à borda) e o NÚMERO basta. É o que
  // resolve o "4/102" do Pokémon, que existe em vários sets com o mesmo total,
  // e o total lido errado ("4/182"), que antes não achava nada.
  //
  // Número de um código ou de uma carta: numa fração, o de antes da barra
  // ("4/102" → 4, "TG05/TG30" → 5); fora disso, a ÚLTIMA sequência de dígitos
  // ("OP05-119" → 119, "MH3 123" → 123, "LOB-EN001" → 1, "BT1-003 R" → 3,
  // "UE21BT/RLY-1-082" → 82 — a barra do Union Arena não é fração). NaN se
  // não houver dígito.
  function numeroDe(s) {
    const t = String(s == null ? "" : s).trim();
    // Uma letra ou asterisco entre o número e a barra é a marca da versão
    // (Riftbound "263a/298", "299*/298"): sem aceitá-la, o "número" dessas
    // cartas saía 298 — o total —, e a trava de set as confundia todas.
    const fr = /^(?:.*?[^\d])?(\d+)[A-Z*]?\s*\/\s*[A-Z]{0,3}\d+$/i.exec(t);
    if (fr) return parseInt(fr[1], 10);
    const m = /(\d+)\D*$/.exec(t);
    return m ? parseInt(m[1], 10) : NaN;
  }
  // Cartas do set travado que casam com os códigos lidos, na ordem de
  // confiança: o código INTEIRO primeiro — em qualquer escrita da carta
  // (`formas`, o cardCodeForms do shared), ou o número guardado começando
  // pelo código ("BT1-003 R" começa por "BT1-003") —, e só depois o NÚMERO
  // sozinho. Na reimpressão (One Piece PRB-01 traz OP01-006 e EB01-006 no
  // mesmo set) é o código inteiro que separa; no prefixo lido errado, o número.
  // null quando nenhum código casa.
  function noSet(cartas, codigos, formas) {
    const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
    for (const c of codigos || []) {
      const alvo = norm(c);
      if (!alvo) continue;
      const comPrefixo = /[a-z]/.test(alvo) && alvo.length >= 5;
      const exatas = cartas.filter((x) => (formas ? formas(x) : [x.number]).some((f) => norm(f) === alvo)
        || (comPrefixo && norm(x.number).indexOf(alvo) === 0));
      if (exatas.length) return { codigo: c, cartas: exatas };
    }
    for (const c of codigos || []) {
      const n = numeroDe(c);
      if (!(n >= 0)) continue;
      const mesmas = cartas.filter((x) => numeroDe(x.number) === n);
      if (mesmas.length) return { codigo: c, cartas: mesmas };
    }
    return null;
  }

  // ── Conferência pela IMAGEM (funções PURAS; testadas em tests/scan-foto.test.mjs) ──
  // O código impresso não identifica UMA carta em boa parte do catálogo: o
  // mesmo set + número vale pra 54 % das cartas do Digimon, 53 % do Gundam,
  // 40 % do DBFW, 35 % do Union Arena e 30 % do One Piece e do Yu-Gi-Oh
  // (contado no catálogo em 2026-09-28). E o que separa essas cartas é o que
  // vale dinheiro: Alternate Art, Parallel, Manga, SP, R+. A busca devolvia a
  // que vem primeiro no catálogo (quase sempre a comum) e a pessoa tinha de
  // achar a certa no "+N opções". O ManaBox faz o caminho inverso: reconhece
  // pela ARTE e erra a impressão (o FAQ dele admite). Aqui o código diz set e
  // número, e a foto desempata a arte.
  //
  // A ASSINATURA é a carta reduzida a uma grade 16×22 com a média de três
  // canais por célula — luz e duas cores opostas (vermelho−verde e
  // amarelo−azul) —, cada canal sem a própria média (tira o tom da lâmpada e o
  // balanço de branco da câmera) e o vetor inteiro com norma 1: a semelhança
  // de duas cartas é o cosseno entre as assinaturas (1 = iguais). Grade grossa
  // de propósito: tolera foto um pouco borrada e fora de esquadro, e a marca
  // "SAMPLE" que as imagens do TCGplayer trazem no meio pesa igual em todos os
  // candidatos. O caso difícil é a Manga contra a comum do One Piece — a pose
  // do personagem é a mesma, muda o fundo —, e quem separa é a cor.
  const GRADE_W = 16, GRADE_H = 22;
  const MIOLO = 0.03; // borda descartada de cada lado: canto arredondado, fundo, moldura da carta
  // Imagem integral (tabela de somas) dos três canais: a média de qualquer
  // retângulo sai em quatro leituras, então as dezenas de recortes da mesma
  // foto (escalas e deslocamentos) custam quase nada.
  function integral(px, w, h) {
    const W1 = w + 1;
    const L = new Float64Array(W1 * (h + 1)), A = new Float64Array(L.length), B = new Float64Array(L.length);
    for (let y = 0; y < h; y++) {
      let sl = 0, sa = 0, sb = 0;
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4, r = px[i], g = px[i + 1], b = px[i + 2];
        sl += (r + g + b) / 3;
        sa += r - g;
        sb += (r + g) / 2 - b;
        const k = (y + 1) * W1 + x + 1, cima = y * W1 + x + 1;
        L[k] = L[cima] + sl; A[k] = A[cima] + sa; B[k] = B[cima] + sb;
      }
    }
    return { w, h, L, A, B };
  }
  // Assinatura do retângulo (x, y, rw, rh), em pixels da imagem integral, sem
  // a borda (MIOLO). null quando o retângulo sai da imagem ou é liso demais
  // (tela preta, parede): não há o que comparar.
  function assinatura(ii, x, y, rw, rh) {
    const mx = rw * MIOLO, my = rh * MIOLO;
    x += mx; y += my; rw -= 2 * mx; rh -= 2 * my;
    if (x < -0.5 || y < -0.5 || x + rw > ii.w + 0.5 || y + rh > ii.h + 0.5 || rw < GRADE_W || rh < GRADE_H) return null;
    const W1 = ii.w + 1, n = GRADE_W * GRADE_H, v = new Float32Array(n * 3);
    const soma = (T, x0, y0, x1, y1) => T[y1 * W1 + x1] - T[y0 * W1 + x1] - T[y1 * W1 + x0] + T[y0 * W1 + x0];
    const corte = (ini, tam, i, partes, max) => Math.min(max, Math.max(0, Math.round(ini + (tam * i) / partes)));
    let k = 0;
    for (let gy = 0; gy < GRADE_H; gy++) {
      const y0 = corte(y, rh, gy, GRADE_H, ii.h - 1), y1 = Math.max(y0 + 1, corte(y, rh, gy + 1, GRADE_H, ii.h));
      for (let gx = 0; gx < GRADE_W; gx++, k++) {
        const x0 = corte(x, rw, gx, GRADE_W, ii.w - 1), x1 = Math.max(x0 + 1, corte(x, rw, gx + 1, GRADE_W, ii.w));
        const area = (x1 - x0) * (y1 - y0);
        v[k] = soma(ii.L, x0, y0, x1, y1) / area;
        v[n + k] = soma(ii.A, x0, y0, x1, y1) / area;
        v[2 * n + k] = soma(ii.B, x0, y0, x1, y1) / area;
      }
    }
    let norma = 0;
    for (let c = 0; c < 3; c++) {
      let m = 0;
      for (let i = c * n; i < (c + 1) * n; i++) m += v[i];
      m /= n;
      for (let i = c * n; i < (c + 1) * n; i++) { v[i] -= m; norma += v[i] * v[i]; }
    }
    norma = Math.sqrt(norma);
    if (!(norma > 1e-3)) return null;
    for (let i = 0; i < v.length; i++) v[i] /= norma;
    return v;
  }
  function semelhanca(a, b) {
    let s = 0;
    for (let i = 0; i < a.length; i++) s += a[i] * b[i];
    return s;
  }
  // Onde a carta pode estar no quadro: escalas (fração da LARGURA; a altura
  // vem da proporção 63×88) × deslocamentos (fração do quadro), e vale o
  // recorte mais parecido. Câmera: a carta fica ENTRE as duas molduras — a
  // interna tem 85 % da externa e o quadro leva 4 % de folga por lado (ver
  // recorteDaGuia) —, ou seja, de ~79 % a ~93 % da largura. Galeria: a foto é
  // livre, a busca é mais larga.
  const RECORTES_CAMERA = { escalas: [0.78, 0.84, 0.9, 0.96], passos: [-0.03, 0, 0.03] };
  const RECORTES_GALERIA = { escalas: [0.55, 0.65, 0.75, 0.85, 0.95], passos: [-0.12, -0.06, 0, 0.06, 0.12] };
  function assinaturasDoQuadro(ii, grade) {
    const out = [];
    grade.escalas.forEach((s) => {
      const cw = ii.w * s, ch = (cw * 88) / 63;
      grade.passos.forEach((dy) => grade.passos.forEach((dx) => {
        const a = assinatura(ii, (ii.w - cw) / 2 + dx * ii.w, (ii.h - ch) / 2 + dy * ii.h, cw, ch);
        if (a) out.push(a);
      }));
    });
    return out;
  }
  // Nova ordem dos candidatos. `sims[i]`: semelhança do candidato i com a foto
  // (null = a imagem dele não chegou). O 1º da busca só perde o lugar com
  // diferença CLARA — outro candidato mais parecido por MARGEM_FOTO ou mais, e
  // parecido o bastante (PISO_FOTO) pra foto não ser de outra coisa. Empate é
  // mesma arte com carimbo ou foil diferente (Yu-Gi-Oh Quarter Century, One
  // Piece Pirate Foil): a foto não tem como decidir, a ordem da busca fica e a
  // pessoa escolhe como já escolhia. Entre os que empatam com o mais parecido
  // (EMPATE_FOTO), vence o que vinha antes na busca. O resto segue por
  // semelhança — é a ordem da folha "+N opções" —, e quem ficou sem nota vai
  // pro fim, na ordem da busca.
  const MARGEM_FOTO = 0.06, PISO_FOTO = 0.3, EMPATE_FOTO = 0.02;
  function ordemPelaFoto(sims) {
    const idx = sims.map((_, i) => i);
    const nota = (i) => (typeof sims[i] === "number" ? sims[i] : -Infinity);
    const notas = idx.filter((i) => typeof sims[i] === "number");
    const melhor = notas.length ? Math.max.apply(null, notas.map(nota)) : -Infinity;
    // Sem nota do 1º, com menos de duas notas ou com a foto longe de tudo: a
    // foto não sabe nada, a ordem da busca fica inteira.
    if (sims.length < 2 || notas.length < 2 || typeof sims[0] !== "number" || melhor < PISO_FOTO) {
      return { ordem: idx, mudou: false, claro: false };
    }
    const mudou = melhor - nota(0) >= MARGEM_FOTO;
    const primeiro = mudou ? notas.find((i) => nota(i) >= melhor - EMPATE_FOTO) : 0;
    const resto = idx.filter((i) => i !== primeiro).sort((a, b) => nota(b) - nota(a) || a - b);
    // `claro`: o 1º ganhou de TODOS os outros com folga — a foto decidiu. Sem
    // folga (mesma arte, foil ou carimbo diferente), a lista da sessão marca
    // a carta pra conferir.
    const claro = nota(primeiro) - (resto.length ? nota(resto[0]) : -Infinity) >= MARGEM_FOTO;
    return { ordem: [primeiro].concat(resto), mudou, claro };
  }

  // Pixels de `fonte` (quadro congelado, vídeo, imagem) no retângulo dado,
  // reduzidos pra `largura` px e já em imagem integral. A redução vai pela
  // metade de cada vez: de 1500 px pra 128 de uma vez só o drawImage pula
  // pixels (serrilha) em vez de fazer a média, e a assinatura é uma média.
  function pixelsDe(fonte, sx, sy, sw, sh, largura) {
    let src = fonte, x = sx, y = sy, w = sw, h = sh;
    while (w > largura * 2) {
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(w / 2));
      c.height = Math.max(1, Math.round(h / 2));
      c.getContext("2d").drawImage(src, x, y, w, h, 0, 0, c.width, c.height);
      src = c; x = 0; y = 0; w = c.width; h = c.height;
    }
    const c = document.createElement("canvas");
    c.width = largura;
    c.height = Math.max(1, Math.round((largura * h) / w));
    const ctx = c.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(src, x, y, w, h, 0, 0, c.width, c.height);
    return integral(ctx.getImageData(0, 0, c.width, c.height).data, c.width, c.height);
  }
  // URLs da imagem de um candidato que dão um canvas LEGÍVEL, na largura da
  // grade: a cadeia de sempre do site (cardImgChain: o espelho img.sleevu.app,
  // que manda CORS pra sleevu.app, e depois a origem — TCGdex, TCGplayer,
  // Scryfall e o wsrv.nl da pokemontcg.io mandam CORS aberto) e, por último, o
  // proxy wsrv.nl, pra fonte sem CORS (o Lorcast). Todas com "sx=1": a folha e a
  // grade já carregaram a MESMA URL sem crossOrigin, e o cache devolveria essa
  // cópia, que suja o canvas (o mesmo motivo do canvasCardHelpers do shared.js).
  //
  // A carta vai COM o jogo do achado (comJogo): a que vem do chunk do set não
  // traz `game`, e sem ele o cardImageSources supõe o jogo da página. Numa
  // página do Pokémon, a carta de Lorcana ganhava o palpite de URL do
  // pokemontcg.io, que responde 404 com o verso do Pokémon no corpo e CORS
  // aberto. Aqui essa figura virava a REFERÊNCIA (a miniatura do Lorcast não
  // tem CORS), e a carta lida certo era comparada com ela e derrubada. De
  // 2026-11-10 a 27/12/2026 o palpite era filtrado aqui; agora a regra é uma
  // só, a do shared.js. E numa página de outro jogo, a carta do Pokémon que só
  // tem foto lá continua com ela.
  const comSx = (u) => u + (u.indexOf("?") >= 0 ? "&" : "?") + "sx=1";
  const comJogo = (card, game) => (card.game || !game ? card : Object.assign({}, card, { game }));
  function urlsDaCarta(card, game) {
    const src = shared.cardImageSources(comJogo(card, game));
    if (!src.url || !shared.cardImgChain) return [];
    const c = shared.cardImgChain(src.url, { thumb: true, fallback: src.fallback });
    const urls = [c.src].concat(c.chain || []).filter((u) => u && !/^data:/.test(u));
    const origem = urls.find((u) => /^https:\/\//.test(u) && !/\/\/(img\.sleevu\.app|wsrv\.nl)\//.test(u));
    if (origem) urls.push(`https://wsrv.nl/?url=${encodeURIComponent(origem)}&w=300&output=webp`);
    return urls.map(comSx);
  }
  // Endereços da imagem pra comparação de perto, que quem baixa é o worker (por isso
  // absolutos): a de 450 px do espelho — a de 300 da grade não mostra o número, a de
  // 1000 pesa o triplo e não acerta mais — e a origem de reserva, pra carta de hoje que
  // ainda não foi espelhada. "sx=1": ver urlsDaCarta.
  function urlsDaEdicao(card, game) {
    const src = shared.cardImageSources(comJogo(card, game));
    if (!src.url || !shared.cardImgChain) return [];
    const c = shared.cardImgChain(src.url), m = /^https:\/\/img\.sleevu\.app\/([^/]+)\//.exec(c.src);
    const larga = m && ((window.SLEEVU || {}).imgMirror450 || []).indexOf(m[1]) >= 0 ? "@450" : "@600";
    return [m ? c.src.replace("@1000", larga) : c.src].concat(c.chain.slice(0, 1)).filter((u) => u && !/^data:/.test(u)).map((u) => comSx(new URL(u, location.href).href));
  }
  // A imagem da carta é de uma edição em outra escrita? A chinesa sem imagem própria usa
  // a da inglesa (9,5 mil no Pokémon), e pela imagem as duas são a mesma. A TCGdex põe o
  // idioma no endereço; a TCGplayer não vende carta chinesa.
  function imagemEmprestada(card) {
    const escrita = (l) => (/^zh/.test(l) ? "zh" : l === "ja" || l === "ko" ? l : "latina");
    const de = escrita(card.language || "en"), url = shared.cardImageSources(card).url || "", m = /assets\.tcgdex\.net\/([a-z]{2}(?:-[a-z]{2})?)\//.exec(url);
    return m ? escrita(m[1]) !== de : de === "zh" && /tcgplayer/.test(url);
  }
  // Primeira URL da lista que carregar com CORS, até o prazo `ate` (absoluto).
  function carregarImagem(urls, ate) {
    return new Promise((resolve) => {
      let i = 0, feito = false, tm = 0;
      const fim = (im) => { if (!feito) { feito = true; clearTimeout(tm); resolve(im); } };
      const tenta = () => {
        if (feito) return;
        if (i >= urls.length) { fim(null); return; }
        const im = new Image();
        im.crossOrigin = "anonymous";
        im.decoding = "async";
        im.onload = () => fim(im);
        im.onerror = tenta;
        im.src = urls[i++];
      };
      tm = setTimeout(() => fim(null), Math.max(0, ate - Date.now()));
      tenta();
    });
  }
  // Assinaturas do QUADRO (os recortes onde a carta pode estar), uma vez por
  // leitura: a mesma foto é comparada com os resultados de várias tentativas
  // (candidatos, jogos, vizinhos). [] sem canvas.
  //
  // Mais a carta ENDIREITADA, quando ela é achada no quadro (acharCarta): os
  // recortes da grade são retângulos de pé, e a assinatura — uma grade 16×22
  // — perde semelhança com a carta torta (a ±5° os cantos andam 8 % da
  // largura). `carta`: os cantos em px da fonte, ou null.
  function fotosDoQuadro(fonte, rec, carta) {
    let fotos = [];
    try { fotos = assinaturasDoQuadro(pixelsDe(fonte, rec.sx, rec.sy, rec.sw, rec.sh, 128), rec.galeria ? RECORTES_GALERIA : RECORTES_CAMERA); }
    catch (e) { fotos = []; }
    if (carta) {
      try {
        const c = endireitar(fonte, carta, 0, 0, 1, 1, 112);
        const ii = integral(c.getContext("2d", { willReadFrequently: true }).getImageData(0, 0, c.width, c.height).data, c.width, c.height);
        const a = assinatura(ii, 0, 0, ii.w, ii.h);
        if (a) fotos.push(a);
      } catch (e) { /* sem canvas: ficam os recortes da grade */ }
    }
    return fotos;
  }
  // A carta do quadro (acharCarta), em px da FONTE: [TL, TR, BR, BL] ou null.
  // A amostra é o recorte da moldura reduzido a 150 px de largura, pela
  // metade de cada vez (a redução de uma vez só pula pixels e cria borda
  // falsa). Na galeria a foto é livre: a faixa de procura é maior.
  function cartaNoQuadro(fonte, rec) {
    try {
      let src = fonte, x = rec.sx, y = rec.sy, w = rec.sw, h = rec.sh;
      while (w > 300) {
        const c = document.createElement("canvas");
        c.width = Math.max(1, Math.round(w / 2));
        c.height = Math.max(1, Math.round(h / 2));
        c.getContext("2d").drawImage(src, x, y, w, h, 0, 0, c.width, c.height);
        src = c; x = 0; y = 0; w = c.width; h = c.height;
      }
      const c = document.createElement("canvas");
      c.width = 150;
      c.height = Math.max(1, Math.round((150 * h) / w));
      const ctx = c.getContext("2d", { willReadFrequently: true });
      ctx.drawImage(src, x, y, w, h, 0, 0, c.width, c.height);
      const r = acharCarta(cinzaDe(ctx.getImageData(0, 0, c.width, c.height).data), c.width, c.height, rec.galeria ? 0.3 : 0.22);
      if (!r) return null;
      const k = rec.sw / c.width;
      return r.cantos.map((p) => [rec.sx + (p[0] + 0.5) * k, rec.sy + (p[1] + 0.5) * k]);
    } catch (e) { return null; }
  }
  // Região da carta (frações u, v dos lados dela; 0-1 é a carta inteira)
  // desenhada de pé num canvas com `largura` px: a transformação afim que
  // leva TL, TR e BL aos cantos do canvas. Corrige giro, escala e deslocamento
  // (a perspectiva de quem fotografa de cima é pequena e fica).
  function endireitar(fonte, cantos, u0, v0, u1, v1, largura) {
    const TL = cantos[0], TR = cantos[1], BL = cantos[3];
    const ex = [TR[0] - TL[0], TR[1] - TL[1]], ey = [BL[0] - TL[0], BL[1] - TL[1]];
    const W = Math.max(8, Math.round(largura));
    const H = Math.max(8, Math.round((largura * (v1 - v0) * Math.hypot(ey[0], ey[1])) / ((u1 - u0) * Math.hypot(ex[0], ex[1]))));
    // fonte = O + (X/W)·(u1−u0)·ex + (Y/H)·(v1−v0)·ey; o canvas quer a inversa.
    const O = [TL[0] + u0 * ex[0] + v0 * ey[0], TL[1] + u0 * ex[1] + v0 * ey[1]];
    const a = ((u1 - u0) * ex[0]) / W, b = ((u1 - u0) * ex[1]) / W, c2 = ((v1 - v0) * ey[0]) / H, d = ((v1 - v0) * ey[1]) / H;
    const det = a * d - b * c2;
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    const ctx = c.getContext("2d", { willReadFrequently: true });
    const ia = d / det, ib = -b / det, ic = -c2 / det, id = a / det;
    ctx.setTransform(ia, ib, ic, id, -(ia * O[0] + ic * O[1]), -(ib * O[0] + id * O[1]));
    ctx.drawImage(fonte, 0, 0);
    return c;
  }
  // Assinatura da miniatura de uma carta, guardada pela sessão da página: quem
  // abre booster lê o mesmo set a noite inteira, e os vizinhos de um código
  // são quase sempre cartas que já passaram. 4 KB por carta, com teto. Uma
  // miniatura que não chegou a tempo NÃO fica guardada como falha: a próxima
  // leitura tenta de novo.
  // PRAZO_FOTO: por comparação. ORCAMENTO_FOTO: por LEITURA — a busca agora
  // compara em várias tentativas, e sem um teto no total uma rede que não
  // entrega miniatura seguraria o resultado por um prazo inteiro a cada uma.
  const PRAZO_FOTO = 2500, ORCAMENTO_FOTO = 4500;
  const TETO_REFS = 1200;
  const refs = new Map(); // 1ª URL da carta -> Promise<Float32Array|null>
  function assinaturaDaCarta(h, ate) {
    const urls = urlsDaCarta(h.card, h.game);
    if (!urls.length) return Promise.resolve(null);
    const k = urls[0];
    if (!refs.has(k)) {
      if (refs.size >= TETO_REFS) refs.delete(refs.keys().next().value);
      const pr = carregarImagem(urls, ate).then((im) => {
        if (!im) { refs.delete(k); return null; }
        try {
          const ii = pixelsDe(im, 0, 0, im.naturalWidth || im.width, im.naturalHeight || im.height, 112);
          return assinatura(ii, 0, 0, ii.w, ii.h);
        } catch (e) { return null; } // canvas sujo (sem CORS) ou imagem quebrada
      });
      refs.set(k, pr);
    }
    // Quem pede com prazo não espera além dele o download que outro começou.
    return Promise.race([refs.get(k), new Promise((ok) => setTimeout(() => ok(null), Math.max(0, ate - Date.now())))]);
  }
  // Semelhança de cada resultado ({ card, game }) com a foto (a melhor entre
  // os recortes do quadro); null pra carta cuja miniatura não chegou.
  async function semelhancas(fotos, hs, ate) {
    return Promise.all(hs.map(async (h) => {
      const ref = await assinaturaDaCarta(h, ate);
      return ref ? Math.max.apply(null, fotos.map((f) => semelhanca(f, ref))) : null;
    }));
  }
  // Reordena `achados` (no lugar) pela semelhança com a foto e devolve
  // { mudou, claro, melhor, notas }: se o 1º mudou, se a foto decidiu com
  // folga, a maior semelhança (null sem imagem nenhuma) e a de cada um, na
  // ordem nova. O prazo é curto porque a pessoa está esperando o resultado:
  // imagem que não chega a tempo só fica sem nota, e a ordem da busca vale
  // pra ela. Nada da foto sai do aparelho — o que desce são as miniaturas do
  // catálogo. `fotos`: as assinaturas do quadro (fotosDoQuadro).
  async function conferirPelaFoto(fotos, achados, ate) {
    const lista = achados.slice(0, 8);
    if (!fotos || !fotos.length || !lista.length) return { mudou: false, claro: false, melhor: null, notas: [] };
    const sims = await semelhancas(fotos, lista, Math.min(ate || Infinity, Date.now() + PRAZO_FOTO));
    const { ordem, mudou, claro } = ordemPelaFoto(sims);
    achados.splice(0, lista.length, ...ordem.map((i) => lista[i]));
    const notas = ordem.map((i) => sims[i]);
    const numeros = notas.filter((x) => typeof x === "number");
    return { mudou, claro, melhor: numeros.length ? Math.max.apply(null, numeros) : null, notas };
  }

  // ── Leitura AUTOMÁTICA (funções PURAS; testadas em tests/scan-continuo.test.mjs) ──
  // O ManaBox lê sem disparador: a carta entra no quadro, é lida, vem a
  // próxima — há suporte impresso em 3D vendido só pra esse fluxo. Aqui, um
  // laço leve (~8 quadros/s) mede o recorte da moldura e decide quando ler: a
  // imagem PARADA por alguns quadros seguidos, com luz e com conteúdo
  // (contraste: não é a mesa lisa). Depois de ler, só volta a ler quando a
  // carta SAI do quadro ou troca — senão a mesma seria lida de novo a cada
  // segundo. Pra repetir a mesma carta (segunda cópia), o disparador continua
  // lendo na hora.
  //
  // NA MÃO E COM POUCA LUZ (2026-12-25). Até aqui ele pedia o celular quase parado: com o
  // tremor de uma mão simulado em cima das fotos de teste, 40 de 137 não saíam sozinhas em
  // onze segundos (em luz boa, 15 de 27), porque tudo parecia movimento, e no escuro faltava
  // a luz mínima. Agora saem as 137. O que mudou:
  //   - a AMOSTRA: o navegador encolhia o quadro 4K direto pra 48×66 pegando uns poucos
  //     pixels por ponto, e qualquer tremida trocava os pixels pegos. Agora ele desce pra
  //     192×264, e cada ponto é a média de 16 daqueles (reduz);
  //   - o MOVIMENTO é uma fração do contraste da cena, e não mais tons de cinza: o mesmo
  //     tremor valia muito numa carta contrastada e quase nada no escuro. Um ponto pro
  //     lado também não conta;
  //   - "a carta SAIU" compara a cena de agora com a da foto lida. Antes era a diferença
  //     entre duas amostras seguidas, e um tranco no celular passava por carta nova;
  //   - a PENUMBRA: com a borda da carta achada no quadro, a leitura pela imagem aceita
  //     metade do brilho de antes. Ela não precisa de mais: nas 55 fotos escuras, com a luz
  //     cortada a um quarto, ainda acertou 54.
  const AUTO = {
    intervalo: 120,                         // ms entre amostras
    quadros: 3, semCarta: 12,               // amostras paradas pra ler: vendo uma carta no quadro, e sem ver
    parada: 0.25,                           // movimento de quem está com a mão parada
    contraste: 18, brilho: 40,              // conteúdo e luz (0-255)
    penumbra: { contraste: 8, brilho: 20 }, // os mesmos, com a carta achada e o motor da imagem
    parece: 0.5, quase: 0.75,               // semelhança com a foto lida: abaixo de 0,5, a carta não está mais ali; abaixo de 0,75, talvez
    limpa: 0.85,                            // e com a cena guardada, pra a de agora tomar o lugar dela (ver passoAuto)
    mudou: 0.45,                            // diferença pra foto lida, quando a foto não tinha carta
    vaza: 0.9, saiu: 0.1, pulou: 0.25, trocou: 0.8, // quanto a cena andou (ver passoAuto)
    outra: 0.4                              // quanto da carta virou outra coisa (ver outraCoisa)
  };
  // `trocou` e `outra` eram 0,6 e 0,23 até 2026-12-27. Numa pilha de cartas iguais eram a única
  // pista da troca, e por isso ficavam baixos: um tranco também passava. Com duasNaCena olhando
  // a pilha, eles só respondem pela troca em que a mesa aparece.
  // `semCarta` (2026-11-10): sem CARTA achada no quadro, o disparo espera esse tanto de
  // amostras paradas em vez de três. O "tem conteúdo" de antes era só contraste, e
  // toalha estampada, tapete de jogo e a mão parada passavam. Não vira proibição porque
  // carta torta, com reflexo ou de borda escura em mesa escura às vezes não é achada, e
  // ali a leitura ainda tem de sair sozinha — só demora ~1,5 s.

  // Cinza w×h reduzido `k` vezes: cada ponto é a média de k×k.
  function reduz(g, w, h, k) {
    const W = w / k, H = h / k, r = new Uint8Array(W * H);
    for (let y = 0, j = 0; y < H; y++) {
      for (let x = 0; x < W; x++, j++) {
        let s = 0;
        for (let a = 0; a < k; a++) for (let b = 0, i = (y * k + a) * w + x * k; b < k; b++, i++) s += g[i];
        r[j] = s / (k * k) + 0.5;
      }
    }
    return r;
  }
  // Desvio padrão de uma amostra: quanto conteúdo há nela.
  function contrasteDe(g) {
    let s = 0, s2 = 0;
    for (let i = 0; i < g.length; i++) { s += g[i]; s2 += g[i] * g[i]; }
    return Math.sqrt(Math.max(0, s2 / g.length - (s / g.length) * (s / g.length)));
  }
  // Quanto duas amostras são diferentes, como fração do contraste delas (0 = iguais; com 8
  // de piso, porque numa mesa lisa o ruído seria tudo). Vale a menor das posições de até um
  // ponto pro lado: a mão nunca fica imóvel.
  function diferenca(a, b, w, h) {
    let menor = Infinity;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        let s = 0;
        for (let y = 1; y < h - 1; y++) for (let x = 1, p = y * w + 1, q = (y + dy) * w + 1 + dx; x < w - 1; x++, p++, q++) s += Math.abs(a[p] - b[q]);
        if (s < menor) menor = s;
      }
    }
    return menor / ((w - 2) * (h - 2)) / Math.max(8, contrasteDe(a), contrasteDe(b));
  }
  // Medidas de uma amostra em tons de cinza (`g`, w×h), contra a anterior: brilho (média
  // 0-255), reflexo (fração de pixel estourado), contraste (desvio padrão) e movimento (a
  // diferença acima). Sem anterior, o movimento é NaN: nem parada nem mudança.
  function medirQuadro(g, w, h, ant) {
    const n = w * h;
    let soma = 0, estourado = 0;
    for (let i = 0; i < n; i++) { soma += g[i]; if (g[i] >= 250) estourado++; }
    return {
      brilho: soma / n, reflexo: estourado / n, contraste: contrasteDe(g),
      movimento: ant && ant.length === n ? diferenca(g, ant, w, h) : NaN
    };
  }
  // A CENA de uma amostra de 192×264, guardada pra comparar depois: `g` (24×33) e os `tracos`
  // dela, cada ponto menos a média da vizinhança de 7×7. Nos traços a sombra e a luz do
  // ambiente somem, e fica o desenho.
  const CENA_L = 24, CENA_A = 33;
  function cenaDe(q) {
    const g = reduz(q, 192, 264, 8), w = CENA_L, h = CENA_A, tracos = new Float32Array(g.length);
    const W1 = w + 1, I = new Float64Array(W1 * (h + 1));
    for (let y = 0; y < h; y++) for (let x = 0, s = 0; x < w; x++) { s += g[y * w + x]; I[(y + 1) * W1 + x + 1] = I[y * W1 + x + 1] + s; }
    for (let y = 0; y < h; y++) {
      const y0 = Math.max(0, y - 3), y1 = Math.min(h, y + 4);
      for (let x = 0; x < w; x++) {
        const x0 = Math.max(0, x - 3), x1 = Math.min(w, x + 4);
        tracos[y * w + x] = g[y * w + x] - (I[y1 * W1 + x1] - I[y0 * W1 + x1] - I[y1 * W1 + x0] + I[y0 * W1 + x0]) / ((x1 - x0) * (y1 - y0));
      }
    }
    return { g, tracos };
  }
  // É a mesma carta nas duas cenas? A correlação dos traços (-1 a 1) do MEIO da primeira, que
  // é onde a carta está, na melhor posição da segunda até quatro pontos em volta: a mão
  // anda. A mesma carta fica acima de 0,5, menos quando muda de cara (reflexo, inclinada).
  function semelhancaDeCena(a, b) {
    const w = CENA_L, x0 = 6, x1 = w - 6, y0 = 8, y1 = CENA_A - 8, n = (x1 - x0) * (y1 - y0);
    let maior = -1;
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        let sa = 0, sb = 0, sa2 = 0, sb2 = 0, sab = 0;
        for (let y = y0; y < y1; y++) {
          for (let x = x0; x < x1; x++) {
            const u = a.tracos[y * w + x], v = b.tracos[(y + dy) * w + x + dx];
            sa += u; sb += v; sa2 += u * u; sb2 += v * v; sab += u * v;
          }
        }
        const ma = sa / n, mb = sb / n;
        maior = Math.max(maior, (sab / n - ma * mb) / Math.sqrt(Math.max(1, sa2 / n - ma * ma) * Math.max(1, sb2 / n - mb * mb)));
      }
    }
    return maior;
  }
  // Quanto da carta da cena `a` virou OUTRA COISA em `b`, de 0 a 1: os quadradinhos de 4×4
  // pontos em que o desenho dela sumiu. Ela pode ter andado até cinco pontos, e cada quadradinho
  // tem mais um de folga, que a mão gira. Lavado de luz não conta: é um reflexo na mesma carta.
  function outraCoisa(a, b) {
    const w = CENA_L, n = 4, N = n * n, S = 5, P = 2 * S + 3, blocos = [], sumiu = new Uint8Array(P * P);
    for (let y0 = 2; y0 + n < CENA_A; y0 += n) {
      for (let x0 = 2; x0 + n < w; x0 += n) {
        let s = 0, s2 = 0, ga = 0, gb = 0;
        for (let y = y0; y < y0 + n; y++) for (let i = y * w + x0, f = i + n; i < f; i++) { s += a.tracos[i]; s2 += a.tracos[i] * a.tracos[i]; ga += a.g[i]; gb += b.g[i]; }
        blocos.push({ x0, y0, media: s / N, varia: s2 / N - (s / N) * (s / N), luz: gb > 200 * N && gb > ga + 20 * N });
      }
    }
    // Parte lisa da carta não diz nada: só contam os que têm desenho.
    const meio = blocos.map((q) => q.varia).sort((p, q) => p - q)[blocos.length >> 1], uteis = blocos.filter((q) => q.varia > Math.max(1, meio * 0.1));
    for (const q of uteis) {
      if (q.luz) continue;
      const bate = new Uint8Array(P * P); // os deslocamentos em que ele bate, com a folga
      for (let dy = Math.max(-S, -q.y0); dy <= Math.min(S, CENA_A - n - q.y0); dy++) {
        for (let dx = Math.max(-S, -q.x0); dx <= Math.min(S, w - n - q.x0); dx++) {
          let s = 0, s2 = 0, sab = 0;
          for (let y = q.y0; y < q.y0 + n; y++) for (let i = y * w + q.x0, j = i + dy * w + dx, f = i + n; i < f; i++, j++) { const v = b.tracos[j]; s += v; s2 += v * v; sab += a.tracos[i] * v; }
          if ((sab - q.media * s) / N <= 0.6 * Math.sqrt(q.varia * Math.max(0.5, s2 / N - (s / N) * (s / N)))) continue;
          for (let v = 0; v < 3; v++) bate.fill(1, (dy + S + v) * P + dx + S, (dy + S + v) * P + dx + S + 3);
        }
      }
      for (let i = 0; i < P * P; i++) if (!bate[i]) sumiu[i]++;
    }
    let menor = uteis.length;
    for (let y = 1; y < P - 1; y++) for (let x = 1; x < P - 1; x++) menor = Math.min(menor, sumiu[y * P + x]);
    return uteis.length ? menor / uteis.length : 0;
  }
  // Onde está a CARTA na amostra de 192×264: [x0, y0, x1, y1] em pontos da cena, ou null. No
  // escuro a borda dela fica abaixo da força mínima do acharCarta: antes de procurar, a amostra
  // é clareada até a luz de uma sala (4× no máximo).
  function cartaNaCena(q, brilho) {
    const g = reduz(q, 192, 264, 2), f = Math.min(4, 100 / Math.max(1, brilho));
    if (f > 1.05) for (let i = 0; i < g.length; i++) g[i] = Math.min(255, g[i] * f);
    const a = acharCarta(g, 96, 132, 0.22);
    return a && caixaDe(a.cantos.map((p) => [p[0] / 4, p[1] / 4]));
  }
  const temCarta = (q, brilho) => !!cartaNaCena(q, brilho);
  // A caixa em volta dos quatro cantos, sem sair da cena.
  function caixaDe(cantos) {
    const xs = cantos.map((p) => Math.max(0, Math.min(CENA_L, p[0]))), ys = cantos.map((p) => Math.max(0, Math.min(CENA_A, p[1])));
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  }
  // A mesma caixa pelos cantos que o motor da imagem achou, que erra menos em carta torta ou
  // com reflexo. `quad`: os oito números dele, no pedaço do quadro que recebeu (`de`: ver
  // quadroDaImagem); `rec`: o recorte da cena.
  function caixaDoMotor(quad, de, rec) {
    return caixaDe([0, 2, 4, 6].map((i) => [((de[0] + quad[i] / de[2] - rec.sx) / rec.sw) * CENA_L, ((de[1] + quad[i + 1] / de[3] - rec.sy) / rec.sh) * CENA_A]));
  }

  // ── A MESMA CARTA DUAS VEZES NA CENA (2026-12-27; tests/scan-pilha.test.mjs) ──
  // Numa pilha de cartas IGUAIS, tirar a de cima não muda a cena: a de baixo tem a mesma cara,
  // no mesmo lugar. Pelo tanto que a cena andou, a segunda cópia só contava em metade das
  // vezes, e um tranco no celular às vezes contava também. O que essa troca tem de só dela: por
  // um instante a carta está DUAS vezes no quadro, uma parada no lugar e a outra saindo de cima
  // (ou chegando, de quem empilha). O tranco leva a carta inteira, e reflexo não desenha outra.
  //
  // A carta da cena guardada vira quadradinhos de 6×6 pontos, de 3 em 3, e cada um é procurado
  // na cena de agora. São duas quando a carta aparece andada de D e, no pedaço que ela deixou
  // descoberto, a mesma carta aparece no lugar.
  const DUAS = {
    alcance: 15,         // até onde se procura a que anda, em pontos (a carta tem uns 18 de largura)
    perto: 5, longe: 14, // a distância entre as duas: mais perto que isso, é uma só tremida
    folga: 2,            // quanto a do lugar pode ter escorregado com a mão
    noLugar: 0.75,       // semelhança do pedaço descoberto com a carta que estava ali
    inteira: 0.8,        // a do lugar aparece inteira: no quadro tremido as duas saem apagadas
    nota: 0.16           // daqui pra cima são duas
  };
  const DUAS_L = 2 * DUAS.alcance + 1, DUAS_N = DUAS_L * DUAS_L; // os deslocamentos: por linha, e todos
  // Quanto uma semelhança prova: 0,5 quase nada (0,3), 0,9 bastante (1,7).
  const indicio = (r) => (r > 0 ? -Math.log(1 - Math.min(0.98, r * r)) : 0);
  // Em cada um dos `n` valores de cada deslocamento, o maior a até um ponto dali.
  function emVolta(T, n) {
    for (const passo of [1, DUAS_L]) {
      const V = T;
      T = new Float32Array(V.length);
      for (let D = 0, k = 0; D < DUAS_N; D++) {
        const p = passo === 1 ? D % DUAS_L : (D / DUAS_L) | 0, antes = p > 0 ? -passo * n : 0, depois = p < DUAS_L - 1 ? passo * n : 0;
        for (const f = k + n; k < f; k++) T[k] = Math.max(V[k], V[k + antes], V[k + depois]);
      }
    }
    return T;
  }
  // Prepara a cena guardada, com a carta em `caixa`, e devolve a função que dá a NOTA de outra
  // cena: o indício mais fraco dos dois (a que anda e a do lugar), cada um valendo pelo tanto de
  // carta que mostra.
  function duasNaCena(cena, caixa) {
    const a = cena.tracos, w = CENA_L, h = CENA_A, R = DUAS.alcance, [cx0, cy0, cx1, cy1] = caixa || [1, 1, w - 1, h - 1];
    const qs = [];
    for (let y = 0; y + 6 <= h; y += 3) {
      for (let x = 0; x + 6 <= w; x += 3) {
        if (x + 3 < cx0 || x + 3 > cx1 || y + 3 < cy0 || y + 3 > cy1) continue; // é mesa
        let e = 0, luz = 0;
        for (let v = y; v < y + 6; v++) for (let i = v * w + x, f = i + 6; i < f; i++) { e += a[i] * a[i]; luz += cena.g[i] + 1; }
        if (e >= 36) qs.push({ x, y, e, luz }); // parte lisa da carta não diz nada
      }
    }
    // Tabelas de soma: o total de qualquer quadradinho sai de quatro pontos delas.
    const n = qs.length, W1 = w + 1, [I, J, G] = [0, 0, 0].map(() => new Float64Array(W1 * (h + 1)));
    const soma = (S, x, y) => S[(y + 6) * W1 + x + 6] - S[(y + 6) * W1 + x] - S[y * W1 + x + 6] + S[y * W1 + x];
    // `T`: a correlação de cada quadradinho com a cena `c`, em cada deslocamento (-2: caiu fora
    // do quadro), já com um ponto de folga, que a carta gira e se levanta um pouco. `foi`: o
    // quanto a carta do lugar escorregou, que é onde a carta inteira bate melhor.
    const procura = (c) => {
      const b = c.tracos, T = new Float32Array(DUAS_N * n).fill(-2);
      let foi = [0, 0], melhor = -Infinity;
      for (let y = 0, i = 0, o = W1 + 1; y < h; y++, o++) for (let x = 0, s = 0, l = 0; x < w; x++, i++, o++) { s += b[i] * b[i]; l += c.g[i] + 1; J[o] = J[o - W1] + s; G[o] = G[o - W1] + l; }
      for (let D = 0; D < DUAS_N; D++) {
        const dx = (D % DUAS_L) - R, dy = ((D / DUAS_L) | 0) - R, anda = Math.max(Math.abs(dx), Math.abs(dy));
        const x0 = Math.max(0, -dx), x1 = Math.min(w, w - dx), y0 = Math.max(0, -dy), y1 = Math.min(h, h - dy);
        I.fill(0, y0 * W1, (y0 + 1) * W1);
        for (let y = y0; y < y1; y++) {
          I[(y + 1) * W1 + x0] = 0;
          for (let x = x0, s = 0, i = y * w + x0, j = i + dy * w + dx, o = (y + 1) * W1 + x0 + 1; x < x1; x++, i++, j++, o++) { s += a[i] * b[j]; I[o] = I[o - W1] + s; }
        }
        let s = 0, k = 0;
        for (let q = 0; q < n; q++) {
          const { x, y, e, luz } = qs[q];
          if (x < x0 || x + 6 > x1 || y < y0 || y + 6 > y1) continue;
          // No lugar, ela tem de aparecer com a força de antes, descontada a luz: a mão faz sombra e a
          // câmera se ajusta quando ela entra. Sem isso, ali, uma em cada cinco pilhas não contava.
          const piso = anda < DUAS.folga + 3 ? DUAS.inteira * (soma(G, x + dx, y + dy) / luz) ** 2 : 0.02;
          s += T[D * n + q] = soma(I, x, y) / Math.sqrt(e * Math.max(soma(J, x + dx, y + dy), e * piso));
          k++;
        }
        if (anda <= DUAS.folga && k && s / k > melhor) { melhor = s / k; foi = [dx, dy]; }
      }
      return { T: emVolta(T, n), foi };
    };
    // De cada deslocamento: quanto da carta ainda cabe no quadro; quanto e o que dela esse passo
    // descobre; e o ECO, o tanto que a carta sozinha já se parece com ela mesma andada (moldura,
    // linhas de texto, listras), que não prova nada.
    const E = procura(cena).T, cabe = new Float32Array(DUAS_N), solta = new Float32Array(DUAS_N), livre = new Uint8Array(DUAS_N * n);
    let eco = new Float32Array(DUAS_N);
    for (let D = 0, k = 0; D < DUAS_N; D++) {
      const dx = (D % DUAS_L) - R, dy = ((D / DUAS_L) | 0) - R;
      let s = 0, c = 0;
      for (const { x, y } of qs) {
        if (E[k] > -2) { s += E[k]; c++; }
        if ((dx > 0 && x + 6 <= cx0 + 0.5 + dx) || (dx < 0 && x >= cx1 - 0.5 + dx) || (dy > 0 && y + 6 <= cy0 + 0.5 + dy) || (dy < 0 && y >= cy1 - 0.5 + dy)) { livre[k] = 1; solta[D] += 1 / n; }
        k++;
      }
      eco[D] = c ? indicio(s / c) : 0;
      cabe[D] = c / (n || 1);
    }
    eco = emVolta(eco, 1);
    return (agora) => {
      const { T, foi } = procura(agora);
      let maior = 0;
      for (let D = 0; D < DUAS_N; D++) {
        let s = 0, c = 0;
        for (let k = D * n, f = k + n; k < f; k++) if (T[k] > -2) { s += T[k]; c++; }
        const X = D % DUAS_L, Y = (D / DUAS_L) | 0, ex = X - foi[0], ey = Y - foi[1], anda = indicio(s / c);
        const sozinha = ex >= 0 && ey >= 0 && ex < DUAS_L && ey < DUAS_L ? eco[ey * DUAS_L + ex] : 0;
        if ((anda - sozinha) * cabe[D] <= maior) continue;
        for (let y = ey - 1; y < ey + 2; y++) {
          for (let x = ex - 1; x < ex + 2; x++) {
            const longe = Math.max(Math.abs(x - R), Math.abs(y - R)), A = y * DUAS_L + x;
            if (longe < DUAS.perto || longe > DUAS.longe) continue;
            // No lugar: o pedaço descoberto, e o resto, que tem de ter sumido embaixo da outra.
            let s1 = 0, c1 = 0, s2 = 0, c2 = 0;
            for (let q = 0, k = ((Y - y + R) * DUAS_L + X - x + R) * n, l = A * n; q < n; q++, k++, l++) {
              if (T[k] === -2) continue;
              if (livre[l]) { s1 += T[k]; c1++; } else { s2 += T[k]; c2++; }
            }
            if (s1 > DUAS.noLugar * c1) maior = Math.max(maior, Math.min(indicio(s1 / c1) * solta[A], (anda - Math.max(sozinha, c2 ? indicio(s2 / c2) : 0)) * cabe[D]));
          }
        }
      }
      return maior;
    };
  }

  // O ESTADO do laço: { armado, parados, lida, vazia, base, andou, pico, outra, dupla, talvez, cega }.
  //   lida: a cena da última foto lida; `vazia`: a leitura dela não achou carta;
  //   base: { cena, caixa }, a última cena limpa e parada com a carta no lugar, e onde ela
  //     está ali; `dupla`: a carta já apareceu duas vezes depois disso (ver duasNaCena);
  //   andou: quanto a cena se mexeu há pouco: soma o que passa da mão parada e perde um
  //     décimo a cada amostra; `pico`: o maior `andou` desde aquela foto; `outra`: nesse meio
  //     tempo apareceu outra coisa no lugar da carta. Zeram os três quando a cena para com ela
  //     ainda ali;
  //   talvez: rearmou sem ter certeza de que a carta saiu;
  //   cega: o último disparo saiu sem ver carta no quadro.
  // A carta lida SAIU do quadro (ou trocou)? Não basta a cena de agora não se parecer com a
  // foto: a mesma carta fica irreconhecível com um reflexo passando ou inclinada. É preciso
  // também que a cena tenha andado, e trocar de carta anda muito mais que isso. Da foto sem
  // carta não há o que perder: qualquer coisa que apareça serve.
  // "talvez": a cena deu um pulo e ainda lembra a foto. Duas cartas de Magic têm a mesma
  // moldura, e trocar uma pela outra sem a mesa aparecer no meio deixava a segunda sem ler em
  // 68 de 468 pares (2026-12-26). Lê de novo, e conta como a mesma cópia se for a mesma carta.
  function saiuDoQuadro(st, cena, c) {
    if (st.dupla) return "saiu"; // a de cima da pilha saiu, e a de baixo tem a mesma cara
    const s = semelhancaDeCena(st.lida, cena);
    if (st.vazia) return s < c.parece || diferenca(cena.g, st.lida.g, CENA_L, CENA_A) > c.mudou ? "saiu" : "";
    if (s < c.parece && st.andou > c.saiu) return "saiu";
    return s < c.quase && st.andou > c.pulou ? "talvez" : "";
  }
  // A carta lida está duas vezes nesta cena? Só importa com ela ainda no lugar, e antes de outra
  // conta já ter dito que a próxima é outra cópia.
  const podeSerDupla = (st) => !!st.lida && !st.vazia && !!st.base && (!st.armado || mesmaCopia(st));
  function vendoDuas(st, cena) {
    if (!podeSerDupla(st)) return false;
    st.base.nota = st.base.nota || duasNaCena(st.base.cena, st.base.caixa); // preparar custa mais que comparar: só quando a cena se mexe
    return st.base.nota(cena) > DUAS.nota;
  }
  // Um passo da máquina de estados. Armado, conta amostras paradas e boas; na terceira
  // seguida, dispara e desarma. Desarmado (acabou de ler), espera a carta sair pra armar de
  // novo. `m`: o medirQuadro da amostra, mais a `cena` dela, `carta` (false = procurou e
  // não achou carta no quadro; sem o campo, quem chama não procura) e `imagem` (é o motor da
  // imagem que vai ler).
  function passoAuto(st, m, cfg) {
    const c = cfg || AUTO, andou = (st.andou || 0) * c.vaza + Math.max(0, (m.movimento || 0) - c.parada);
    const s = Object.assign({}, st, { andou, pico: Math.max(st.pico || 0, andou) });
    if (s.lida && !s.vazia && !s.outra && andou > c.saiu) s.outra = outraCoisa(s.lida, m.cena) > c.outra;
    if (m.movimento >= c.parada && vendoDuas(s, m.cena)) s.dupla = true;
    if (!st.armado || st.talvez) {
      const saiu = s.lida ? saiuDoQuadro(s, m.cena, c) : "";
      // Leu uma foto da galeria, ou a lanterna mudou a luz: a cena da câmera começa a contar daqui.
      if (!s.lida) Object.assign(s, { lida: m.cena, base: { cena: m.cena, caixa: s.base && s.base.caixa } });
      if (saiu) s.talvez = saiu === "talvez";
      if (!st.armado) {
        // Parou, e a carta não saiu: o tranco acabou ali. Guardado, ele fazia o reflexo de
        // segundos depois passar por outra cópia, em até 53 das 273 fotos de teste (2026-12-26).
        s.parados = !saiu && m.movimento < c.parada ? (st.parados || 0) + 1 : 0;
        if (s.parados >= c.quadros) {
          Object.assign(s, { andou: 0, pico: 0, outra: false });
          // A mão escorrega: a cena guardada passa a ser esta. Com um reflexo em cima, não: ele
          // vai embora, e a carta que aparece embaixo dele passaria por outra.
          if (s.base && semelhancaDeCena(s.base.cena, m.cena) > c.limpa) s.base = { cena: m.cena, caixa: s.base.caixa };
        }
        return { st: Object.assign(s, { armado: !!saiu }), disparar: false };
      }
    }
    const luz = (m.contraste > c.contraste && m.brilho > c.brilho)
      || (!!m.imagem && m.carta === true && m.contraste > c.penumbra.contraste && m.brilho > c.penumbra.brilho);
    s.parados = m.movimento < c.parada && luz ? st.parados + 1 : 0;
    if (s.parados < (m.carta === false ? c.semCarta : c.quadros)) return { st: s, disparar: false };
    return { st: Object.assign(s, { armado: false, parados: 0, cega: m.carta === false }), disparar: true };
  }
  // A leitura que vai começar é da mesma cópia que a anterior? A cena andou pouco demais pra
  // alguém ter tirado uma carta e posto outra (foi um reflexo que passou, ou ela inclinada),
  // ou nunca deixou de lembrar a foto. E o reflexo que passa depressa anda tanto quanto uma
  // troca, mas não põe nada no lugar da carta: sem olhar isso ele contava mais uma em até 60
  // das 273 fotos (2026-12-26). Vista duas vezes na cena, é outra e pronto (ver duasNaCena).
  const mesmaCopia = (st) => !!st.lida && !st.vazia && !st.dupla && (!!st.talvez || (st.pico || 0) <= AUTO.trocou || !st.outra);
  // A LANTERNA acendeu ou apagou com a carta já lida: a cena dá um pulo, e a carta é a mesma.
  // Vale a cena que vier, sem reler à toa nem contar outra cópia (até 60 das 273, 2026-12-26). Só
  // lê de novo com a tela em `duvida`, que a luz nova pode tirar. Esperando carta, ou depois de
  // uma foto sem nenhuma, nada muda: a cena nova já faz ler.
  function outraLuz(st, duvida) {
    if (!st.lida || st.vazia || (st.armado && !st.talvez)) return st;
    const le = st.armado || !!duvida;
    return Object.assign({}, st, { armado: le, talvez: le, parados: 0, lida: null, andou: 0, pico: 0, outra: false });
  }
  // O estado depois de uma leitura. `foto`, `agora`: as cenas da foto lida e deste momento;
  // `pulou`: a carta da foto saiu do quadro durante a leitura ("dupla": era a de cima de uma
  // pilha de iguais). Se ela continua ali, vale a cena de agora, e o que se mexer conta daqui.
  // Se saiu, vale a foto: a próxima amostra já arma, e a carta que vier é outra cópia.
  // `talvez`: houve um pulo daqueles no meio. `caixa`: onde a carta está na foto.
  function depoisDeLer(foto, agora, pulou, vazia, talvez, caixa) {
    const lida = foto || agora || null, st = { armado: false, parados: 0, lida, vazia: !!vazia, base: lida && { cena: lida, caixa: caixa || lida.caixa }, andou: 0, pico: 0 };
    if (!foto || !agora) return st;
    if (pulou || (vazia && saiuDoQuadro(st, agora, AUTO))) return Object.assign(st, { andou: AUTO.trocou + 0.01, pico: AUTO.trocou + 0.01, outra: true, dupla: pulou === "dupla" });
    st.lida = agora;
    if (talvez && !vazia && semelhancaDeCena(foto, agora) < AUTO.quase) st.armado = st.talvez = true;
    return st;
  }
  // Dica ao vivo pelo quadro, antes de ler: pouca luz ou reflexo (é o que
  // mais derruba o OCR, e a pessoa corrige na hora). "" quando está tudo bem, e na penumbra
  // em que o laço lê assim mesmo.
  function dicaDoQuadro(m) {
    if (m.brilho < AUTO.brilho && !(m.imagem && m.carta && m.brilho > AUTO.penumbra.brilho)) return "scan.hint.dark";
    if (m.reflexo > 0.04) return "scan.hint.glare";
    return "";
  }
  // Variante que entra na lista pela preferência da sessão (o "preferir foil"
  // do ManaBox, e o reverse de quem separa os reverses do Pokémon). A carta
  // que não tem a preferida entra na variante padrão dela.
  function varianteDe(variantes, pref) {
    const vs = variantes && variantes.length ? variantes : ["Normal"];
    const acha = (re, nao) => vs.find((v) => re.test(v) && !(nao && nao.test(v)));
    if (pref === "reverse") return acha(/reverse/i) || vs[0];
    if (pref === "foil") return acha(/foil|holo|etched/i, /reverse/i) || vs[0];
    return vs[0];
  }

  // ── ACHAR A CARTA NO QUADRO (função PURA; testada em tests/scan-carta.test.mjs) ──
  // Até 2026-11-10 o scanner nunca soube onde a carta estava: todo recorte era
  // uma fração da MOLDURA ("os 18 % de baixo"), e a moldura dispensava detecção
  // de contorno (o OpenCV.js pesa 8 MB). Mas a carta fica ENTRE as duas
  // molduras, menor, deslocada e torta: no laboratório de OCR (139 cartas, foto
  // simulada) a passada que mais lia código era a da carta INTEIRA (42), não a
  // do rodapé (35) — porque o rodapé da moldura cortava o código da carta que
  // estava 10 % menor, e 2° de inclinação já tiram a linha do eixo.
  //
  // Aqui a carta é achada por quatro RETAS, uma por lado, sem biblioteca: numa
  // amostra pequena em cinza (~150 px de largura), cada lado procura, numa
  // faixa da borda do quadro, as retas (posição + inclinação de até 8°) com
  // resposta de borda. A resposta soma o gradiente por TRECHOS da reta e toma
  // o módulo de cada trecho: borda de carta tem o mesmo sinal por um bom
  // pedaço (carta clara, mesa escura), textura de mesa e de arte se cancela.
  //
  // A reta mais FORTE de um lado quase nunca é a borda da carta: é a moldura
  // impressa dela (a borda preta contra o miolo claro contrasta mais que a
  // borda preta contra a mesa). Quem separa as duas é a GEOMETRIA: de cada
  // lado ficam até quatro picos, e vale a combinação de quatro retas com
  // lados opostos paralelos, vizinhos perpendiculares e a proporção de uma
  // carta (63×88) — a MAIOR delas, porque a borda está sempre por fora da
  // moldura. Sem combinação válida devolve null e tudo segue pela moldura-
  // guia, como antes.
  //
  // `g`: cinza 0-255 (w×h). `faixa`: fração de cada lado onde a borda pode
  // estar (0,22 na câmera, onde a carta fica entre as molduras; maior na
  // galeria, foto livre). Devolve { cantos: [TL, TR, BR, BL] em px da amostra,
  // angulo (graus, horário), forca } ou null.
  const CARTA = { angMax: 8, trechos: 8, corte: 0.3, forcaMin: 7, picos: 3, proporcao: 63 / 88, folga: 0.07 };
  function acharCarta(g, w, h, faixa) {
    if (!g || w < 24 || h < 32) return null;
    const fx = Math.max(3, Math.round(w * (faixa || 0.22))), fy = Math.max(3, Math.round(h * (faixa || 0.22)));
    const tans = [];
    for (let a = -CARTA.angMax; a <= CARTA.angMax; a++) tans.push(Math.tan((a * Math.PI) / 180));
    const cx = (w - 1) / 2, cy = (h - 1) / 2;
    // Resposta de uma reta "em pé" (x = p0 + k·(y − cy)) ou "deitada"
    // (y = p0 + k·(x − cx)), no miolo de 56 % do lado (os cantos são
    // arredondados e pertencem a duas bordas). Sai em DUAS partes, pelo
    // sinal do degrau: a borda da carta (mesa -> borda) e a moldura impressa
    // (borda -> miolo) quase sempre têm sinais opostos, e a 150 px de amostra
    // ficam a 3-5 px uma da outra — somadas em módulo viravam uma rampa só,
    // sem pico na borda de fora.
    const resposta = (emPe, p0, k) => {
      const n = emPe ? h : w, ini = Math.round(n * 0.22), fim = Math.round(n * 0.78);
      const passo = Math.max(1, Math.floor((fim - ini) / CARTA.trechos));
      let mais = 0, menos = 0, cont = 0;
      for (let t0 = ini; t0 < fim; t0 += passo) {
        let s = 0, m = 0;
        for (let t = t0; t < Math.min(fim, t0 + passo); t++) {
          const q = Math.round(p0 + k * (t - (emPe ? cy : cx)));
          if (emPe) { if (q < 1 || q > w - 2) continue; s += g[t * w + q + 1] - g[t * w + q - 1]; }
          else { if (q < 1 || q > h - 2) continue; s += g[(q + 1) * w + t] - g[(q - 1) * w + t]; }
          m++;
        }
        if (m) { if (s > 0) mais += s; else menos -= s; cont += m; }
      }
      return cont ? [mais / cont, menos / cont] : [0, 0];
    };
    // Os picos de um lado, da borda do quadro pra dentro (`deFora`), de cada
    // sinal em separado.
    const lado = (emPe, deFora) => {
      const perfis = [[], []];
      deFora.forEach((p0) => {
        const melhor = [{ p0, k: 0, r: 0 }, { p0, k: 0, r: 0 }];
        for (const k of tans) {
          const v = resposta(emPe, p0, k);
          for (let z = 0; z < 2; z++) if (v[z] > melhor[z].r) { melhor[z].r = v[z]; melhor[z].k = k; }
        }
        perfis[0].push(melhor[0]);
        perfis[1].push(melhor[1]);
      });
      const max = Math.max(perfis[0].reduce((a, x) => Math.max(a, x.r), 0), perfis[1].reduce((a, x) => Math.max(a, x.r), 0));
      const piso = Math.max(CARTA.forcaMin, CARTA.corte * max);
      const picos = [];
      // Pico = o maior a dois pixels de cada lado: uma reta um pouco torta
      // que cruza a borda de verdade também responde, e viraria "outra reta"
      // colada nela.
      perfis.forEach((m) => {
        let n = 0;
        for (let i = 0; i < m.length && n < CARTA.picos; i++) {
          if (m[i].r < piso) continue;
          let topo = true;
          for (let j = Math.max(0, i - 2); j <= Math.min(m.length - 1, i + 2); j++) {
            if (j !== i && (m[j].r > m[i].r || (m[j].r === m[i].r && j < i))) { topo = false; break; }
          }
          if (topo) { picos.push(m[i]); n++; }
        }
      });
      return picos;
    };
    const faixaDe = (ini, n, sentido) => Array.from({ length: n }, (_, i) => ini + sentido * i);
    const Es = lado(true, faixaDe(1, fx, 1)), Ds = lado(true, faixaDe(w - 2, fx, -1));
    const Ts = lado(false, faixaDe(1, fy, 1)), Bs = lado(false, faixaDe(h - 2, fy, -1));
    // Interseção de uma reta em pé com uma deitada:
    //   x = pe.p0 + pe.k (y − cy);  y = dt.p0 + dt.k (x − cx)
    const cruza = (pe, dt) => {
      const y = (dt.p0 + dt.k * (pe.p0 - pe.k * cy - cx)) / (1 - dt.k * pe.k);
      return [pe.p0 + pe.k * (y - cy), y];
    };
    const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    // Lados opostos QUASE paralelos: o celular inclinado uns graus sobre a
    // carta já faz os lados convergirem (perspectiva), e exigir paralelismo
    // de régua recusava a carta de verdade.
    const tolPar = Math.tan((6 * Math.PI) / 180), tol = Math.tan((4 * Math.PI) / 180);
    let melhor = null;
    for (const E of Es) for (const D of Ds) {
      if (Math.abs(E.k - D.k) > tolPar) continue;
      for (const T of Ts) for (const B of Bs) {
        if (Math.abs(T.k - B.k) > tolPar) continue;
        // Vizinhos perpendiculares: num retângulo girado, a inclinação das
        // retas em pé é o OPOSTO da das deitadas.
        const kDeit = (T.k + B.k) / 2;
        if (Math.abs((E.k + D.k) / 2 + kDeit) > tol) continue;
        const cantos = [cruza(E, T), cruza(D, T), cruza(D, B), cruza(E, B)];
        // A carta inteira cabe no quadro (com 3 % de folga pro arredondamento).
        if (cantos.some((p) => p[0] < -0.03 * w || p[0] > 1.03 * w || p[1] < -0.03 * h || p[1] > 1.03 * h)) continue;
        const larg = (dist(cantos[0], cantos[1]) + dist(cantos[3], cantos[2])) / 2;
        const alt = (dist(cantos[0], cantos[3]) + dist(cantos[1], cantos[2])) / 2;
        if (!(larg > w * 0.45) || !(alt > 0)) continue;
        const prop = larg / alt;
        if (prop < CARTA.proporcao * (1 - CARTA.folga) || prop > CARTA.proporcao * (1 + CARTA.folga)) continue;
        const area = larg * alt;
        if (!melhor || area > melhor.area) melhor = { cantos, area, angulo: (Math.atan(kDeit) * 180) / Math.PI, forca: Math.min(E.r, D.r, T.r, B.r) };
      }
    }
    return melhor ? { cantos: melhor.cantos, angulo: melhor.angulo, forca: melhor.forca } : null;
  }

  // ── Captura e diagnóstico (funções PURAS; testadas em tests/scan-captura.test.mjs) ──
  // Cinza (luminância) de um RGBA de canvas, com o mesmo peso do preparar().
  function cinzaDe(d) {
    const g = new Uint8Array(d.length / 4);
    for (let i = 0, j = 0; j < g.length; i += 4, j++) g[j] = (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000;
    return g;
  }
  // NITIDEZ de uma amostra em cinza (w×h): a média do quadrado do laplaciano
  // de 4 vizinhos. Borda de glifo nítida é um salto grande entre vizinhos; o
  // tremor da mão e o foco ainda procurando espalham o salto, e o número cai.
  // Depende do conteúdo, então só serve pra COMPARAR quadros da mesma cena —
  // que é o que a rajada do disparo faz (lerAgora).
  function nitidez(g, w, h) {
    let s = 0, n = 0;
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1, i = y * w + 1; x < w - 1; x++, i++) {
        const l = 4 * g[i] - g[i - 1] - g[i + 1] - g[i - w] - g[i + w];
        s += l * l;
        n++;
      }
    }
    return n ? s / n : 0;
  }
  // REALCE LOCAL (2026-11-10): cada pixel contra a média da vizinhança, e não
  // contra o recorte inteiro. O preparo de sempre estica o contraste do
  // rodapé todo de uma vez — e metade dos jogos imprime o código CLARO numa
  // faixa escura (One Piece, DBFW, Riftbound, o rodapé preto do Magic e do
  // SWU), ao lado de arte e borda claras: o limiar global do Tesseract fica
  // com a arte e perde a faixa. Com `claro`, o texto claro sai ESCURO sobre
  // fundo claro e uniforme, que é como o motor lê melhor. No laboratório (139
  // cartas reais, foto simulada), a passada do rodapé lia 35 códigos; a
  // mesma com realce de texto claro lia outros 11 que ela não lia.
  // `g`: cinza (w×h); devolve o cinza tratado. `raio`: meia janela da média.
  function realcarLocal(g, w, h, raio, claro) {
    const W1 = w + 1, I = new Float64Array(W1 * (h + 1));
    for (let y = 0; y < h; y++) {
      let s = 0;
      for (let x = 0; x < w; x++) { s += g[y * w + x]; I[(y + 1) * W1 + x + 1] = I[y * W1 + x + 1] + s; }
    }
    const out = new Uint8ClampedArray(w * h), sinal = claro ? -1 : 1;
    for (let y = 0; y < h; y++) {
      const y0 = Math.max(0, y - raio), y1 = Math.min(h, y + raio + 1);
      for (let x = 0; x < w; x++) {
        const x0 = Math.max(0, x - raio), x1 = Math.min(w, x + raio + 1);
        const media = (I[y1 * W1 + x1] - I[y0 * W1 + x1] - I[y1 * W1 + x0] + I[y0 * W1 + x0]) / ((x1 - x0) * (y1 - y0));
        // Fundo em cinza-claro (200) e o desvio ampliado 4×: o que é mais
        // escuro que a vizinhança (ou mais claro, com `claro`) vira tinta.
        out[y * w + x] = 200 + sinal * (g[y * w + x] - media) * 4;
      }
    }
    return out;
  }
  // PLANO DAS PASSADAS de uma leitura: que recorte, em que escala e com que
  // tratamento, na ordem. Cada uma é [nome, fx, fy, fw, fh, largura, modo,
  // origem] — frações da moldura; `modo` "" (contraste esticado), "claro" ou
  // "escuro" (realce local); `origem` é a pista de onde o código foi lido.
  //
  // A ordem veio do laboratório: até 2026-11-10 eram seis passadas do mesmo
  // tratamento (rodapé em duas escalas, dois cantos, faixa, carta inteira) e
  // elas liam, juntas, 60 de 139 códigos. Trocar as redundantes por outra
  // POLARIDADE e outra ESCALA lê 69 com as mesmas seis, 73 com oito — cada
  // carta sai num par escala/tratamento diferente, porque o Tesseract é
  // sensível ao tamanho do glifo e ao que o limiar dele escolhe como fundo.
  // Na frente, os três tratamentos do rodapé (baratos: ~1/4 do tempo da carta
  // inteira cada); a carta inteira vem no meio — sozinha é a passada que mais
  // lê (42), só que custa quatro das outras. Na bancada, metade das cartas
  // certas sai na primeira passada. O jogo que imprime o código no ALTO
  // (Gundam) começa pelo topo quando já se sabe que é ele.
  const PASSADAS = [
    ["rodape", 0, 1 - RODAPE, 1, RODAPE, 1400, "", "base"],
    ["rodape-claro", 0, 1 - RODAPE, 1, RODAPE, 1800, "claro", "base"],
    ["rodape-escuro", 0, 1 - RODAPE, 1, RODAPE, 1400, "escuro", "base"],
    ["canto-topo", 1 - CANTO, 0, CANTO, RODAPE, 1400, "", "topo"],
    ["carta", 0, 0, 1, 1, 1400, "", ""],
    ["rodape-2", 0, 1 - RODAPE, 1, RODAPE, 2400, "", "base"],
    ["rodape-claro-2", 0, 1 - RODAPE, 1, RODAPE, 2400, "claro", "base"],
    ["topo-claro", 0, 0, 1, RODAPE, 1400, "claro", "topo"]
  ];
  function planoDasPassadas(jogo) {
    if (jogo !== "gundam") return PASSADAS;
    const topo = PASSADAS.filter((p) => p[7] === "topo");
    return topo.concat(PASSADAS.filter((p) => p[7] !== "topo"));
  }
  // Relatório do DIAGNÓSTICO em texto — o que a pessoa copia e cola pra
  // contar um erro. Uma linha por etapa, com identificadores curtos do código
  // (é log, não frase de interface: título, botão e aviso passam pelo i18n).
  // `dg` é montado pelo ler(); campo ausente vira "?" e a linha some.
  function relatorio(dg) {
    if (!dg) return "";
    const n = (x, k) => (typeof x === "number" && isFinite(x) ? x.toFixed(k || 0) : "?");
    const dim = (a) => (a && a.length === 2 ? `${n(a[0])}x${n(a[1])}` : "?");
    const L = [];
    L.push(`sleevu scan · ${new Date(dg.t || 0).toISOString().slice(0, 19).replace("T", " ")} · ${dg.modo || "?"}`);
    L.push(`fonte ${dim(dg.fonte)} · carta ${dim(dg.rec)}${dg.carta ? ` (${dg.carta})` : ""} · foco ${dg.poi || "padrao"}`);
    const q = dg.quadros || [];
    if (q.length) {
      const m = q[dg.escolhido] || q[0];
      L.push(`quadros nitidez ${q.map((x, i) => n(x.nitidez) + (i === dg.escolhido ? "*" : "")).join(" ")} · luz ${n(m.brilho)} · reflexo ${n(m.reflexo * 100, 1)}%`);
    }
    (dg.passos || []).forEach((p, i) => {
      L.push(`#${i + 1} ${p.nome} ${p.w}x${p.h} ${n(p.ms)}ms`);
      const tx = String(p.texto || "").trim();
      L.push(tx ? tx.split("\n").map((l) => `   | ${l}`).join("\n") : "   | -");
      L.push(`   -> ${(p.cands || []).map((c) => `${c.codigo} p${c.peso} c${n(c.conf)}`).join(", ") || "-"}`);
    });
    const j = dg.jogo;
    if (j) {
      const pts = Object.keys(j.pontos || {}).sort((a, b) => j.pontos[b] - j.pontos[a]).map((g) => `${g}:${j.pontos[g]}`).join(" ");
      L.push(`jogo ${pts || "-"}${j.confiante ? " !" : ""} · busca ${(j.busca || []).join(",") || "*"}${j.trava ? ` · trava ${j.trava}` : ""}`);
    }
    const im = dg.imagem;
    if (im) {
      L.push(`imagem ${im.jogo || "todos"} · ${im.estado} · nota ${n(im.nota, 2)} · folga ${n(im.folga, 3)} · ${n(im.passadas)} passadas${im.soCompacto ? " · so compacto" : ""}${im.contorno === false ? " · sem contorno" : ""}`);
      L.push(`tempos quadro ${n(im.quadro)} · cantos ${n(im.ms.cantos)} · recorte ${n(im.ms.recorte)} · rede ${n(im.ms.rede)} · busca ${n(im.ms.busca)} · motor ${n(im.ms.total)} · cartas ${n(im.cartas)}`);
      if (im.olhares) L.push(`olhares ${im.olhares.map((x) => `${x.estado} ${n(x.nota, 2)}/${n(x.folga, 3)} ${n(x.ms)}ms${x.pulos ? ` pulo ${x.pulos}` : ""}${x.posto < 1 ? ` posto ${n(x.posto * 100, 2)}%` : ""}`).join(" · ")}`);
      (im.achados || []).forEach((a) => L.push(`   ${n(a.nota, 2)}${a.mesma ? " =" : "  "} ${a.jogo}/${a.id}`));
      const p = im.perto;
      if (p) {
        L.push(`de perto ${p.diz} · ${n(p.comparadas)} imagens · ${n(p.pontos)} pontos · cobertura ${n(p.cob, 2)} · margem ${n(p.margem, 3)} · bate ${n(p.bate, 2)}`);
        L.push(`tempos imagens ${n(p.ms.imagens)} · foto ${n(p.ms.foto)} · conta ${n(p.ms.conta)} · espera ${n(p.espera)}`);
        p.cartas.slice(0, 4).forEach((h) => L.push(`   ${h.empate ? "~" : " "} ${h.game}/${h.card.id}`));
        const l = p.numero;
        if (l) L.push(`numero ${l.lido || "-"} · ${l.notas.map(([x, v]) => `${x || "?"} ${n(v, 1)}`).join(" · ")} · ${n(l.ms.total)}ms (rede ${n(l.ms.rede)})`);
      }
    }
    const b = dg.busca;
    if (b) L.push(`achou ${b.codigo || "-"} -> ${b.n}${b.cartas && b.cartas.length ? ` · ${b.cartas.join(" | ")}` : ""}`);
    const f = dg.foto;
    if (f) L.push(`foto ${f.mudou ? "mudou" : "manteve"}${f.claro ? " claro" : ""}${f.estado ? ` · ${f.estado}` : ""}${f.corrigido ? " corrigido" : ""}${f.arte ? " pela-arte" : ""}${f.negou ? " negou" : ""}${f.notas && f.notas.length ? ` · ${f.notas.map((x) => n(x, 2)).join(" ")}` : ""}`);
    (dg.reparos || []).forEach((r) => L.push(`reparo ${r || "-"}`));
    if (dg.erro) L.push(`erro ${dg.erro}`);
    if (typeof dg.ms === "number") L.push(`total ${n(dg.ms)}ms`);
    return L.join("\n");
  }

  // ── Motor de OCR (carregado sob demanda, um worker por sessão) ─────────────
  let workerPromise = null;
  function carregarScript(src) {
    return new Promise((resolve, reject) => {
      if (window.Tesseract) { resolve(); return; }
      const s = document.createElement("script");
      s.src = src;
      s.onload = () => resolve();
      s.onerror = () => reject(new Error("tesseract.min.js"));
      document.head.appendChild(s);
    });
  }
  function obterWorker(status) {
    if (workerPromise) return workerPromise;
    let etapa = "tesseract.min.js"; // a última fase que o motor anunciou
    const pronto = (async () => {
      await carregarScript(BASE + "tesseract.min.js");
      etapa = "worker";
      const T = window.Tesseract;
      const criar = (core) => T.createWorker("eng", T.OEM.LSTM_ONLY, {
        workerPath: BASE + "worker.min.js",
        corePath: BASE + core,
        langPath: BASE.replace(/\/$/, ""),
        workerBlobURL: false, // worker por URL: worker-src 'self' sem blob:
        gzip: true,
        logger: (m) => {
          if (!m || !m.status) return;
          etapa = m.status;
          if (status) status(m.status, m.progress);
        }
      });
      let w;
      try { w = await criar("tesseract-core-simd-lstm.wasm.js"); }
      catch (e) { w = await criar("tesseract-core-lstm.wasm.js"); } // aparelho sem SIMD
      await w.setParameters({
        tessedit_char_whitelist: WHITELIST,
        tessedit_pageseg_mode: T.PSM.SPARSE_TEXT,
        // Canvas não carrega DPI; sem isto o Tesseract assume 70 dpi e
        // estima o tamanho da fonte errado (avisa "Invalid resolution 0 dpi").
        user_defined_dpi: "300"
      });
      return w;
    })();
    let relogio = null;
    const prazo = new Promise((_, falha) => {
      relogio = setTimeout(() => falha(new Error(`leitor sem resposta em ${PRAZO_MOTOR / 1000} s`)), PRAZO_MOTOR);
    });
    workerPromise = Promise.race([pronto, prazo]).finally(() => clearTimeout(relogio));
    workerPromise.catch((e) => {
      workerPromise = null; // deixa tentar de novo
      // Pro rastreio de erros (theme.js → /admin): sem isto a falha do motor
      // morria no catch da leitura, e do app não dava pra saber onde parou.
      if (window.__sleevuErroPoe) window.__sleevuErroPoe({ k: "promise", m: `scanner: ${(e && e.message) || e} (etapa: ${etapa})` });
    });
    return workerPromise;
  }
  // Devolve o texto E as palavras com a confiança (0-100) que o motor dá a
  // cada uma: entre dois códigos plausíveis fica o que o Tesseract leu com
  // mais certeza, e uma leitura insegura dispara uma releitura noutra escala.
  // O texto é remontado das palavras (uma linha por linha do motor) pra que
  // os deslocamentos de `palavras` batam com o texto entregue.
  async function ocr(worker, canvas) {
    const r = await worker.recognize(canvas, {}, { text: true, blocks: true });
    const d = (r && r.data) || {};
    const palavras = [];
    const linhas = [];
    let pos = 0;
    try {
      (d.blocks || []).forEach((b) => (b.paragraphs || []).forEach((par) => (par.lines || []).forEach((l) => {
        const ws = (l.words || []).map((w) => ({ txt: String((w && w.text) || "").replace(/\s+/g, ""), conf: Number(w && w.confidence) || 0 })).filter((w) => w.txt);
        if (!ws.length) return;
        ws.forEach((w, i) => {
          if (i) pos += 1;
          palavras.push({ ini: pos, fim: pos + w.txt.length, conf: w.conf });
          pos += w.txt.length;
        });
        linhas.push(ws.map((w) => w.txt).join(" "));
        pos += 1;
      })));
    } catch (e) { /* estrutura inesperada: fica só o texto */ }
    if (!linhas.length) return { texto: d.text || "", palavras: [] };
    return { texto: linhas.join("\n"), palavras };
  }

  // ── Motor da IMAGEM (src/scan-motor.js, num worker) ─────────────────────────
  // Fase 3 do docs/PLANO-SCANNER-2.md (2026-12-23): em vez de ler o código impresso,
  // compara a foto com a arte de todas as cartas do jogo. Nas 273 fotos reais acerta
  // 96 % onde o leitor de código acerta 25 %. É o de todo mundo desde 2026-12-23 (o
  // Fernando mandou ligar); o leitor de código ficou de reserva de quem não consegue
  // rodar este e dos jogos sem índice. ?scanimg=0 no endereço volta a ele neste
  // aparelho, e =1 desfaz.
  const CHAVE_IMG = "tcg-scan-img-v1";
  function imagemLigada() {
    let on = true;
    try {
      const q = /[?&]scanimg=([01])\b/.exec(location.search);
      if (q) localStorage.setItem(CHAVE_IMG, q[1]);
      on = (q ? q[1] : localStorage.getItem(CHAVE_IMG)) !== "0";
    } catch (e) { /* sem storage: vale o que o endereço disse */ }
    // O WASM vem comprimido e quem abre é o navegador; quem não sabe abrir também não
    // tem o SIMD que ele exige.
    return on && typeof Worker === "function" && typeof WebAssembly === "object" && typeof DecompressionStream === "function";
  }
  // Silêncio máximo do worker: baixando (cada pedaço que chega zera o relógio) e lendo.
  const PRAZO_IMG = { prepara: 60000, le: 20000, irmas: 20000, perto: 20000, posto: 20000, numero: 20000 };
  // Quanto a pessoa espera pela comparação de perto. Passou disso, vale a leitura como ela
  // veio (o worker não cai: só está atrasado).
  const PRAZO_PERTO = 6000;
  // E pelo número, que na primeira vez pode ainda estar baixando a rede dele. Pra tirar a
  // dúvida vale esperar; pra confirmar o que a imagem já deu por certo, pouco.
  const PRAZO_NUMERO = { edicao: 4000, certo: 1500 };
  let motorImg = null;
  function motorDaImagem() {
    if (motorImg) return motorImg;
    const w = new Worker("/src/scan-motor.js");
    const espera = new Map();
    let n = 0;
    const cai = (msg) => {
      motorImg = null; // a próxima abertura tenta de novo, com um worker limpo
      try { w.terminate(); } catch (e) { /* já caiu */ }
      espera.forEach((p) => { clearTimeout(p.relogio); p.falha(new Error(msg)); });
      espera.clear();
    };
    const armar = (p) => { clearTimeout(p.relogio); p.relogio = setTimeout(() => cai(`motor da imagem sem resposta (${p.op})`), PRAZO_IMG[p.op]); };
    w.onmessage = (ev) => {
      const m = ev.data || {}, p = espera.get(m.id);
      if (!p) return;
      if (m.prog) { armar(p); if (p.avisa) p.avisa(m.prog); return; }
      clearTimeout(p.relogio);
      espera.delete(m.id);
      if (m.erro) p.falha(new Error(m.erro)); else p.certo(m.ok);
    };
    w.onerror = (ev) => cai((ev && ev.message) || "worker do motor da imagem");
    motorImg = {
      pede: (m, avisa, transfere) => new Promise((certo, falha) => {
        m.id = ++n;
        const p = { op: m.op, certo, falha, avisa, relogio: 0 };
        espera.set(m.id, p);
        armar(p);
        w.postMessage(m, transfere || []);
      })
    };
    return motorImg;
  }
  // Diferença de nota entre duas VERSÕES da mesma arte (reimpressão, outro idioma) que
  // já decide a versão. Abaixo dela a 1ª só era a exata em 1 de cada 4 fotos: a carta
  // entra na lista marcada pra conferir, com as versões à mão.
  const FOLGA_VERSAO = 0.05;
  // Largura da moldura no quadro que vai pro motor. A rede olha a carta em 160 px, e
  // com 4 vezes isso o endireitar ainda tem de onde tirar média; mais que isso só
  // custa memória.
  const LARGURA_IMG = 640;
  // A moldura de verdade (o `rec` do OCR tem a folga da MARGEM_GUIA em volta). Na foto
  // da galeria não há moldura: supõe a carta ocupando uns 3/4 dela, e a rede dos
  // cantos corrige.
  function molduraDaImagem(rec) {
    const cx = rec.sx + rec.sw / 2, cy = rec.sy + rec.sh / 2;
    let w = rec.sw / (1 + 2 * MARGEM_GUIA), h = rec.sh / (1 + 2 * MARGEM_GUIA);
    if (rec.galeria) { w = Math.max(rec.sw, rec.sh / 1.4) / 1.35; h = w * 1.4; }
    return [cx - w / 2, cy - h / 2, w, h];
  }
  // O pedaço do quadro em volta da moldura, em RGBA, com a moldura nas coordenadas dele.
  // `de`: o canto dele no quadro e quantos px dele cabem num px do quadro.
  function quadroDaImagem(fonte, rec) {
    const g = molduraDaImagem(rec), fw = fonte.videoWidth || fonte.width, fh = fonte.videoHeight || fonte.height;
    const x0 = Math.max(0, Math.floor(g[0] - g[2] * 0.4)), y0 = Math.max(0, Math.floor(g[1] - g[3] * 0.4));
    const x1 = Math.min(fw, Math.ceil(g[0] + g[2] * 1.4)), y1 = Math.min(fh, Math.ceil(g[1] + g[3] * 1.4));
    const e = Math.min(1, LARGURA_IMG / g[2]);
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round((x1 - x0) * e));
    c.height = Math.max(1, Math.round((y1 - y0) * e));
    const ctx = c.getContext("2d", { willReadFrequently: true });
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(fonte, x0, y0, x1 - x0, y1 - y0, 0, 0, c.width, c.height);
    const rgba = ctx.getImageData(0, 0, c.width, c.height).data.buffer;
    const r = { rgba, w: c.width, h: c.height, guia: [(g[0] - x0) * e, (g[1] - y0) * e, g[2] * e, g[3] * e], de: [x0, y0, c.width / (x1 - x0), c.height / (y1 - y0)] };
    c.width = c.height = 0;
    return r;
  }
  // Um retângulo do pedaço acima (`b`: [x, y, w, h], `de` dele) tirado de novo do quadro, na
  // resolução da câmera: a letra do número some no quadro da leitura. `M`: do px de lá
  // pro px daqui (3×3), contando que o meio do px 0 fica em 0,5.
  const LARGURA_PEDACO = 1600;
  function pedacoDoQuadro(fonte, de, b) {
    const fw = fonte.videoWidth || fonte.width, fh = fonte.videoHeight || fonte.height;
    const X0 = Math.max(0, Math.floor(de[0] + b[0] / de[2]) - 2), Y0 = Math.max(0, Math.floor(de[1] + b[1] / de[3]) - 2);
    const X1 = Math.min(fw, Math.ceil(de[0] + (b[0] + b[2]) / de[2]) + 2), Y1 = Math.min(fh, Math.ceil(de[1] + (b[1] + b[3]) / de[3]) + 2);
    if (X1 - X0 < 8 || Y1 - Y0 < 8) return null; // o número ficou fora do quadro
    const e = Math.min(1, LARGURA_PEDACO / (X1 - X0)), c = document.createElement("canvas");
    c.width = Math.max(1, Math.round((X1 - X0) * e));
    c.height = Math.max(1, Math.round((Y1 - Y0) * e));
    const ex = c.width / (X1 - X0), ey = c.height / (Y1 - Y0), ctx = c.getContext("2d", { willReadFrequently: true });
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(fonte, X0, Y0, X1 - X0, Y1 - Y0, 0, 0, c.width, c.height);
    const r = {
      rgba: ctx.getImageData(0, 0, c.width, c.height).data.buffer, w: c.width, h: c.height,
      M: [ex / de[2], 0, (de[0] + 0.5 / de[2] - X0) * ex - 0.5, 0, ey / de[3], (de[1] + 0.5 / de[3] - Y0) * ey - 0.5, 0, 0, 1]
    };
    c.width = c.height = 0;
    return r;
  }
  // O que a comparação disse (`p`), depois do número (`l`, do worker): as edições com o
  // número lido passam na frente, e só elas seguem empatadas. Sem número, fica como estava.
  function comNumero(p, l) {
    if (!l || !l.quais.length) return Object.assign({}, p, { numero: l || null });
    const lidas = l.quais.map((i) => Object.assign({}, p.todas[i], { mesma: true, empate: true }));
    const resto = p.cartas.filter((h) => !lidas.some((x) => x.game === h.game && x.card.id === h.card.id)).map((h) => Object.assign({}, h, { empate: false }));
    return Object.assign({}, p, { diz: l.diz, numero: l, cartas: lidas.concat(resto) });
  }
  // As cartas que o motor apontou ([{ jogo, id }]) com nome, set e preço, na ordem
  // dele. A que o catálogo não tem (saiu depois do último índice) fica de fora.
  async function cartasDoMotor(quais) {
    const ids = {};
    quais.forEach((q) => { (ids[q.jogo] = ids[q.jogo] || []).push(q.id); });
    const cat = await shared.loadOwnedFast(ids);
    const por = new Map((cat.cards || []).map((c) => [`${c.game}:${c.id}`, c]));
    return quais.map((q) => ({ card: por.get(`${q.jogo}:${q.id}`), game: q.jogo, nota: q.nota, mesma: q.mesma })).filter((h) => h.card);
  }
  // EMPATE entre versões da mesma arte: a rede vê a carta em 160 px, não lê texto, e
  // entre a inglesa, a brasileira e a japonesa a nota mais alta é acaso. Dentro da
  // FOLGA_VERSAO passa na frente a do idioma `lang` (o do site, ou o da última que a
  // pessoa corrigiu: quem abre um booster em português corrige uma vez só).
  // Conferida de perto, quem diz o que é empate é ela (`empate`).
  function idiomaNaFrente(achados, lang) {
    if (!achados.length || !lang) return achados;
    const de = (h) => (h.card.language || "en"), empata = (h) => (typeof h.empate === "boolean" ? h.empate : achados[0].nota - h.nota < FOLGA_VERSAO);
    const i = achados.findIndex((h) => h.mesma && empata(h) && de(h) === lang);
    return i > 0 ? [achados[i]].concat(achados.filter((h, k) => k !== i)) : achados;
  }
  // Leitura do motor -> o que o entregar() espera. Certa: ela e as outras versões da
  // mesma arte. Em dúvida: as mais parecidas, seja qual for a arte.
  // `perto`: o que a comparação de perto disse, com `cartas` já na ordem dela.
  function resultadoDaImagem(r, cartas, lang, perto) {
    if (!cartas.length) return { codigo: "", achados: [], estado: "nada", imagem: true };
    // A 1ª do motor pode ter ficado de fora (não está no catálogo, é de outro set que
    // não o travado): a que sobrou só vale como certa se for a mesma arte.
    const certo = perto ? perto.diz !== "carta" : r.estado === "certo" && !!cartas[0].mesma;
    const claro = perto ? perto.diz === "certo" : certo && (cartas.length < 2 || cartas[0].nota - cartas[1].nota >= FOLGA_VERSAO);
    const achados = certo ? idiomaNaFrente(cartas, lang) : cartas;
    return {
      codigo: certo ? achados[0].card.number || "" : "", achados, sim: r.nota, forte: certo, negou: false, imagem: true,
      estado: certo ? "certo" : "duvida", foto: { mudou: false, claro, melhor: r.nota, notas: achados.map((h) => h.nota) }
    };
  }
  // OLHAR DE NOVO ANTES DE PERGUNTAR (2026-12-25). Nas 273 fotos de teste, as dez em que
  // o motor não soube dizer QUAL carta era tinham reflexo em cima da arte, carta torta ou
  // pouca luz, e qualquer outra foto da mesma carta resolvia. Então a dúvida, antes de
  // virar pergunta, pede pra inclinar a carta e a câmera olha outra vez.
  // A dúvida de EDIÇÃO fica de fora: outro quadro quase nunca separa duas edições (1 em
  // 72), e a cada tentativa cresce a chance de decidir errado.
  const DE_NOVO = { mudou: 0.45, parado: 1200, assenta: 500, prazo: 2600, teto: 3200, primeiras: 5, posto: 0.02 };
  // Olhando de novo há `ha` ms, é hora de outro olhar? A mesma imagem quase nunca muda a
  // resposta (10 em 60): vale quando ela ficou diferente da última foto (`longe`, ver
  // diferenca: a mão que treme chega a 0,45, a carta inclinada passa) e parou. Igual, só a partir de
  // `cedo`, e até o `prazo`. Depois do `teto`, mais nenhum: a pessoa está esperando.
  // Um relógio fixo gastava, no aparelho lento, o único olhar antes de a carta inclinar.
  function horaDeOlhar(ha, cedo, mexendo, longe) {
    if (ha > DE_NOVO.teto) return "chega";
    if (mexendo) return ha < cedo + DE_NOVO.assenta ? "espera" : "olha";
    if (longe > DE_NOVO.mudou) return "olha";
    return cedo > DE_NOVO.prazo ? "chega" : ha < cedo ? "espera" : "olha";
  }
  // Os olhares `a` e `b` são da mesma carta? Cada um é { r, res, pulos }: a leitura do
  // motor, o resultado dela e quantas vezes a cena já tinha pulado na hora da foto. Um
  // pulo entre os dois é a carta inclinada depressa, ou OUTRA (a pessoa passou pra
  // próxima), e trocar uma pela outra sumiria com a que estava em dúvida. É a mesma se a
  // de agora já estava entre as primeiras de antes, ou nos 2 % do jogo mais parecidos com
  // aquela foto (`b.posto`, do worker): com reflexo em cima, a certa passou em 36 de 40
  // leituras, e outra carta do jogo em 11 de 308.
  function mesmaCarta(a, b) {
    const um = b.res.achados[0];
    return b.pulos === a.pulos || a.res.estado === "nada" || b.posto <= DE_NOVO.posto
      || (!!um && a.r.achados.slice(0, DE_NOVO.primeiras).some((x) => x.jogo === um.game && x.id === um.card.id));
  }
  // O olhar `b` toma o lugar do `a`? Só da mesma carta; e o que diz mais, ou, dizendo o
  // mesmo, o que se pareceu mais com alguma.
  function olharMelhor(a, b) {
    const valor = { nada: 0, duvida: 1, certo: 2 }, va = valor[a.res.estado], vb = valor[b.res.estado];
    return mesmaCarta(a, b) && (vb > va || (vb === va && b.r.nota > a.r.nota));
  }
  const quaisDaImagem = (r) => (r.estado === "certo" ? r.achados.filter((a) => a.mesma).slice(0, 8) : r.achados.slice(0, 6));

  // ── Recorte e preparo da imagem ─────────────────────────────────────────────
  // Reamostra pra largura fixa e sobe o contraste (faixa dinâmica esticada):
  // texto pequeno em foto de celular chega cinza e baixo; o Tesseract agradece.
  // A faixa é esticada entre os percentis 1 e 99 do cinza, não entre o mínimo
  // e o máximo: um pixel branco da borda e um preto da moldura já bastavam pra
  // "esticar" nada, e o código branco sobre a barra escura do One Piece ficava
  // no contraste em que veio.
  // `modo`: "" estica o contraste (abaixo); "claro" e "escuro" passam pelo
  // realce local (realcarLocal), pro texto claro em faixa escura e pro texto
  // escuro em fundo desigual.
  function preparar(fonte, sx, sy, sw, sh, largura, modo) {
    const f = largura / sw;
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(sw * f));
    c.height = Math.max(1, Math.round(sh * f));
    const ctx = c.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(fonte, sx, sy, sw, sh, 0, 0, c.width, c.height);
    const img = ctx.getImageData(0, 0, c.width, c.height);
    const d = img.data;
    const cinza = new Uint8ClampedArray(d.length / 4);
    const hist = new Uint32Array(256);
    for (let i = 0, j = 0; i < d.length; i += 4, j++) {
      const g = (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000;
      cinza[j] = g;
      hist[cinza[j]] += 1;
    }
    if (modo === "claro" || modo === "escuro") {
      // Janela de ~1 glifo: a 1400-2400 px de largura o código tem 30-50 px.
      const t = realcarLocal(cinza, c.width, c.height, 24, modo === "claro");
      for (let i = 0, j = 0; i < d.length; i += 4, j++) d[i] = d[i + 1] = d[i + 2] = t[j];
      ctx.putImageData(img, 0, 0);
      return c;
    }
    const n = cinza.length;
    let lo = 0, hi = 255, acc = 0;
    for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc >= n * 0.01) { lo = v; break; } }
    acc = 0;
    for (let v = 255; v >= 0; v--) { acc += hist[v]; if (acc >= n * 0.01) { hi = v; break; } }
    const esc = hi > lo ? 255 / (hi - lo) : 1;
    for (let i = 0, j = 0; i < d.length; i += 4, j++) {
      const v = (cinza[j] - lo) * esc;
      d[i] = d[i + 1] = d[i + 2] = v;
    }
    ctx.putImageData(img, 0, 0);
    return c;
  }
  // Sub-retângulo da moldura (frações 0-1 da largura/altura dela) recortado
  // DIRETO da fonte, na resolução nativa dela. Antes a carta inteira era
  // reamostrada pra 1000 px de largura e a faixa saía DESSA cópia: numa foto
  // de 12 MP da galeria (ou no vídeo em 4K) jogava fora a maior parte dos
  // pixels antes do OCR e depois ampliava o borrão — o código do One Piece,
  // com ~1,8 mm de altura, sobrava com uns 20 px e trocava dígito.
  function recorte(fonte, rec, fx, fy, fw, fh, largura, modo) {
    return preparar(fonte, rec.sx + rec.sw * fx, rec.sy + rec.sh * fy, rec.sw * fw, rec.sh * fh, largura, modo);
  }
  // Moldura-guia -> coordenadas do vídeo. O vídeo preenche o palco em
  // object-fit: cover, então o que a tela mostra é um recorte centralizado do
  // quadro; a moldura é uma fração desse recorte.
  //
  // Com FOLGA em volta (2026-09-14). Em campo, a carta encaixada certinho na
  // moldura errava, e a mesma carta ~15 % mais longe acertava sempre. Três
  // motivos, todos do lado da foto e não do OCR:
  //   1. distância de foco: a moldura tem 86 % da largura da tela e a tela
  //      mostra ~metade do campo da câmera principal; pra uma carta de 63 mm
  //      encher isso o telefone fica a ~7-8 cm, ABAIXO do foco mínimo da
  //      câmera principal da maioria dos aparelhos (10-20 cm — o app nativo
  //      troca pra macro, o navegador não). A foto sai suave e o "0" vira "O";
  //   2. o código mora a 2-4 % da borda de BAIXO da carta: com a carta na
  //      moldura, ele fica encostado na borda do recorte, e o Tesseract lê
  //      mal texto sem respiro em volta; qualquer inclinação já corta dígito;
  //   3. mais perto, o mesmo tremor da mão vira mais borrão.
  // A moldura interna (scan-guia-int) orienta a carta entre as duas; aqui o
  // recorte ganha 4 % de folga por lado, pra carta encostada na moldura ainda
  // ter respiro no recorte, e o RODAPÉ subiu de 15 pra 18 % pra continuar
  // alcançando o código de uma carta 15 % menor que a moldura.
  function recorteDaGuia(video, palco, guia) {
    const vw = video.videoWidth, vh = video.videoHeight;
    const pr = palco.getBoundingClientRect();
    const gr = guia.getBoundingClientRect();
    const escala = Math.max(pr.width / vw, pr.height / vh);
    const ox = (vw * escala - pr.width) / 2;
    const oy = (vh * escala - pr.height) / 2;
    const mx = gr.width * MARGEM_GUIA, my = gr.height * MARGEM_GUIA;
    const sx = Math.max(0, (gr.left - pr.left + ox - mx) / escala);
    const sy = Math.max(0, (gr.top - pr.top + oy - my) / escala);
    return {
      sx, sy,
      sw: Math.min(vw - sx, (gr.width + 2 * mx) / escala),
      sh: Math.min(vh - sy, (gr.height + 2 * my) / escala)
    };
  }
  async function bitmapDoArquivo(file) {
    try { return await createImageBitmap(file, { imageOrientation: "from-image" }); }
    catch (e) { /* navegador sem createImageBitmap com orientação */ }
    return new Promise((resolve, reject) => {
      const img = new Image();
      const url = URL.createObjectURL(file);
      img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("imagem")); };
      img.src = url;
    });
  }

  // ── Interface ───────────────────────────────────────────────────────────────
  // A CÂMERA É A TELA (2026-09-09, segunda versão): o vídeo ocupa a tela inteira
  // e tudo flutua em vidro por cima, como num app de câmera. A moldura passa a
  // 86 % da largura — não é só estética: em retrato a largura nativa do recorte
  // é ~40 % da altura do quadro (~760 px a 1920×1440, ~1500 px em 4K), e os
  // glifos do código crescem junto antes do OCR. O disparador fica embaixo, onde o polegar já está; o resultado
  // aparece entre ele e a moldura, sem tirar o olho da carta; a correção
  // (código, jogo, candidatos) mora numa folha que só sobe quando precisa.
  // Tudo em cores FIXAS (escuro sobre vídeo), independentes do tema do site. A
  // cor do jogo (--accent) é a única que vem da página, e sempre a do tema
  // escuro (coresDoEscuro). O color-scheme é o dos controles do navegador: no tema
  // claro, a lista de jogos abria com texto branco sobre branco.
  const ESTILO = `
.scan-modal { position: fixed; inset: 0; z-index: 75; overflow: hidden; color-scheme: dark; background: #0b0d12; color: #f3f5f7; --scan-top: max(env(safe-area-inset-top, 0px), 12px); --scan-bot: max(env(safe-area-inset-bottom, 0px), 16px); }
.scan-video { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
.scan-guia { position: absolute; left: 50%; transform: translateX(-50%); border: 2px solid rgba(255,255,255,.9); border-radius: 14px; box-shadow: 0 0 0 200vmax rgba(6,8,12,.45); pointer-events: none; }
.scan-guia i { position: absolute; width: 34px; height: 34px; border: 0 solid #fff; }
.scan-guia .tl { left: -3px; top: -3px; border-left-width: 4px; border-top-width: 4px; border-top-left-radius: 16px; }
.scan-guia .tr { right: -3px; top: -3px; border-right-width: 4px; border-top-width: 4px; border-top-right-radius: 16px; }
.scan-guia .bl { left: -3px; bottom: -3px; border-left-width: 4px; border-bottom-width: 4px; border-bottom-left-radius: 16px; }
.scan-guia .br { right: -3px; bottom: -3px; border-right-width: 4px; border-bottom-width: 4px; border-bottom-right-radius: 16px; }
/* Moldura INTERNA, 15 % menor e mais leve (2026-09-14): a carta vai ENTRE as
   duas — encaixada na externa o telefone fica perto demais pra focar (ver
   recorteDaGuia). Saíram a linha tracejada do rodapé e a varredura que subia
   e descia na leitura: o cartão "lendo…" embaixo já diz que está procurando. */
.scan-guia-int { position: absolute; inset: 7.5%; border: 1px solid rgba(255,255,255,.4); border-radius: 10px; }
.scan-guia.is-lendo { border-color: rgba(0,229,255,.9); }
.scan-guia.is-lendo i { border-color: #00e5ff; }
@keyframes scanGira { to { transform: rotate(360deg); } }
.scan-top { position: absolute; left: 12px; right: 12px; top: var(--scan-top); height: 48px; display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 0 4px; border-radius: 999px; background: rgba(13,14,18,.72); border: 1px solid rgba(255,255,255,.1); backdrop-filter: blur(14px); -webkit-backdrop-filter: blur(14px); }
.scan-ico { width: 44px; height: 44px; min-height: 0; flex: none; padding: 0; border: 0; border-radius: 999px; background: transparent; color: #f3f5f7; display: inline-flex; align-items: center; justify-content: center; cursor: pointer; }
.scan-ico svg { width: 22px; height: 22px; }
.scan-ico[aria-pressed="true"] { background: rgba(255,255,255,.16); }
.scan-ico[hidden] { display: none; }
.scan-jogo { appearance: none; -webkit-appearance: none; height: 36px; min-width: 0; max-width: 62%; padding: 0 30px 0 14px; border: 1px solid rgba(255,255,255,.14); border-radius: 999px; background: rgba(255,255,255,.06) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23f3f5f7' stroke-width='2.2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E") no-repeat right 10px center / 16px; color: #f3f5f7; font: inherit; font-size: 14px; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; cursor: pointer; }
.scan-jogo.is-auto { color: #cfd6e2; }
/* Trava de set (2026-09-28): com o set travado, o seletor de jogo dá lugar ao
   nome do set (o jogo vem junto) e o cadeado fica marcado. Depois de três
   cartas seguidas do mesmo set, o cadeado ganha um anel de sugestão. */
.scan-set { display: block; height: 36px; min-width: 0; max-width: 62%; padding: 0 14px; border: 1px solid rgba(255,255,255,.14); border-radius: 999px; background: rgba(255,255,255,.06); color: #f3f5f7; font-size: 14px; font-weight: 700; line-height: 34px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.scan-set[hidden] { display: none; }
.scan-top-dir { display: flex; align-items: center; flex: none; }
.scan-ico.is-sugere { box-shadow: inset 0 0 0 2px var(--accent, #dc2626); }
.scan-dica { position: absolute; left: 12px; right: 12px; display: flex; justify-content: center; pointer-events: none; }
.scan-dica span { padding: 6px 12px; border-radius: 999px; background: rgba(13,14,18,.62); color: #cfd6e2; font-size: 12.5px; font-weight: 600; text-align: center; }
.scan-toast { position: absolute; left: 0; right: 0; bottom: calc(var(--scan-bot) + 124px); display: flex; justify-content: center; pointer-events: none; }
.scan-toast[hidden] { display: none; }
.scan-toast span { display: inline-flex; align-items: center; gap: 10px; padding: 10px 16px; border-radius: 999px; background: rgba(29,33,43,.86); border: 1px solid rgba(255,255,255,.1); backdrop-filter: blur(14px); -webkit-backdrop-filter: blur(14px); font-size: 14px; font-weight: 700; }
.scan-spin { width: 16px; height: 16px; border-radius: 999px; border: 2px solid rgba(255,255,255,.25); border-top-color: #00e5ff; animation: scanGira 1.1s linear infinite; }
/* Sem câmera (2026-12-21): era um texto mandando "Toque em Usar foto", e o
   botão é um ícone sem nome. Agora as saídas estão escritas no meio da tela: a
   foto e a busca pelo nome. Os dois botões redondos da esquerda (galeria e
   leitura automática) saem: um está aqui com texto, o outro não faz nada. */
.scan-semcam { position: absolute; left: 0; right: 0; margin: 0 auto; box-sizing: border-box; width: min(100%, 420px); top: calc(var(--scan-top) + 60px); bottom: calc(var(--scan-bot) + 96px); padding: 0 20px; overflow-y: auto; display: flex; flex-direction: column; gap: 12px; text-align: center; }
.scan-semcam[hidden] { display: none; }
.scan-semcam > :first-child { margin-top: auto; }
.scan-semcam > :last-child { margin-bottom: auto; }
.scan-semcam h2 { margin-bottom: 0; font-size: 20px; color: #f3f5f7; }
.scan-semcam p { margin: 0; color: #cfd6e2; font-size: 14px; line-height: 1.5; }
.scan-semcam-foto { display: flex; align-items: center; justify-content: center; gap: 8px; flex: none; min-height: 48px; padding: 0 16px; border-radius: 9px; background: var(--accent, #dc2626); color: var(--on-accent, #fff); font-size: 15px; font-weight: 800; cursor: pointer; }
.scan-semcam-foto svg { width: 20px; height: 20px; flex: none; }
.scan-semcam-foto:focus-within { outline: 2px solid #fff; outline-offset: 2px; }
.scan-semcam-foto input { position: absolute; width: 1px; height: 1px; opacity: 0; }
.scan-semcam .scan-form { flex: none; }
.scan-semcam .scan-form > * { margin: 0; }
.scan-semcam .scan-field input { text-transform: none; font-weight: 700; }
.scan-semcam-denovo { flex: none; align-self: center; min-height: 44px; padding: 0 14px; border: 0; background: none; color: #f3f5f7; font: inherit; font-size: 14px; font-weight: 700; text-decoration: underline; cursor: pointer; }
.scan-semcam-denovo[hidden] { display: none; }
.scan-modal.is-semcam .scan-bottom-esq { visibility: hidden; }
/* Com o resultado na tela, as saídas sobem pra não ficar atrás dele. */
.scan-modal.is-semcam:has(.scan-res:not([hidden])) .scan-semcam { bottom: calc(var(--scan-bot) + 210px); }
.scan-res { position: absolute; left: 12px; right: 12px; bottom: calc(var(--scan-bot) + 110px); display: flex; align-items: center; gap: 12px; padding: 10px 12px; border-radius: 14px; background: rgba(29,33,43,.86); border: 1px solid rgba(255,255,255,.1); backdrop-filter: blur(14px); -webkit-backdrop-filter: blur(14px); box-shadow: 0 18px 45px rgba(0,0,0,.32); }
.scan-res[hidden] { display: none; }
.scan-res-open { flex: 1; min-width: 0; min-height: 0; display: flex; align-items: center; gap: 12px; padding: 0; border: 0; background: none; color: inherit; text-align: left; font: inherit; cursor: pointer; }
.scan-res-thumb { flex: none; width: 46px; height: 64px; border-radius: 6px; overflow: hidden; background: #262b36; }
.scan-res-thumb img, .scan-res-thumb canvas { width: 100%; height: 100%; object-fit: cover; display: block; }
/* Cartão de LEITURA: a miniatura é o recorte da foto travada no disparo (como o Collectr faz), o texto é o status com o spinner do lado. */
.scan-res.is-lendo .scan-res-sub { display: inline-flex; align-items: center; gap: 8px; white-space: normal; }
.scan-res-text { min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.scan-res-name { font-size: 16px; font-weight: 800; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.scan-res-game { font-size: 10.5px; font-weight: 800; letter-spacing: .03em; text-transform: uppercase; color: #8891a1; border: 1px solid #2d333f; border-radius: 999px; padding: 1px 7px; margin-left: 6px; vertical-align: 2px; }
.scan-res-sub { font-size: 12.5px; color: #9ba4b3; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.scan-res-price { font-size: 14px; font-weight: 800; color: #7ee2b8; }
.scan-res-acoes { flex: none; display: flex; flex-direction: column; gap: 6px; }
.scan-res-add { height: 34px; min-height: 0; padding: 0 12px; border: 0; border-radius: 9px; background: var(--accent, #dc2626); color: var(--on-accent, #fff); font: inherit; font-size: 12.5px; font-weight: 800; white-space: nowrap; cursor: pointer; }
.scan-res-add.done { background: #262b36; color: #7ee2b8; }
.scan-res-alt { height: 30px; min-height: 0; padding: 0 12px; border: 1px solid #2d333f; border-radius: 9px; background: #1d212b; color: #f3f5f7; font: inherit; font-size: 11.5px; font-weight: 700; white-space: nowrap; cursor: pointer; }
.scan-bottom { position: absolute; left: 0; right: 0; bottom: var(--scan-bot); height: 96px; display: grid; grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr); column-gap: 6px; align-items: center; padding: 0 12px; }
.scan-bottom > :first-child { justify-self: start; }
.scan-bottom > :last-child { justify-self: end; }
.scan-round { width: 52px; height: 52px; min-height: 0; flex: none; padding: 0; border: 1px solid rgba(255,255,255,.14); border-radius: 999px; background: rgba(13,14,18,.62); color: #f3f5f7; display: inline-flex; align-items: center; justify-content: center; cursor: pointer; }
.scan-round svg { width: 22px; height: 22px; }
.scan-shutter { width: 94px; height: 94px; min-height: 0; flex: none; justify-self: center; padding: 0; border: 4px solid rgba(255,255,255,.35); border-radius: 999px; background: transparent; display: inline-flex; align-items: center; justify-content: center; cursor: pointer; }
.scan-shutter span { width: 76px; height: 76px; border-radius: 999px; background: #fff; display: block; }
.scan-shutter[disabled] { opacity: .55; cursor: wait; }
.scan-shutter[hidden] { display: none; }
/* Segurar o disparador liga o diagnóstico (2026-11-01): sem o menu do toque longo nem seleção. */
.scan-shutter { -webkit-touch-callout: none; -webkit-user-select: none; user-select: none; touch-action: manipulation; }
/* O botão nunca passa da coluna dele, que tem 115 px num celular de 360: o que não
   couber desce pra segunda linha, e ela fica cortada (2026-12-25). Some primeiro a
   seta, depois o total; a contagem fica. Por isso cada parte ocupa a altura toda. */
.scan-lote { height: 44px; min-height: 0; max-width: 100%; padding: 0 10px; border: 1px solid rgba(255,255,255,.14); border-radius: 999px; background: rgba(13,14,18,.62); color: #f3f5f7; font: inherit; font-size: 13px; font-weight: 700; display: inline-flex; flex-wrap: wrap; align-items: center; align-content: flex-start; justify-content: center; gap: 0 6px; overflow: hidden; cursor: pointer; }
.scan-lote.is-vazio { visibility: hidden; }
/* Leitura automática e lista da sessão (2026-09-28) — o "modo ManaBox": a
   carta entra no quadro, é lida sozinha e vai pra lista; a pessoa revisa e
   adiciona tudo de uma vez. O botão da leitura automática mora ao lado da
   galeria; a lista abre pelo botão da direita, com contagem e total. */
.scan-bottom-esq { display: flex; align-items: center; gap: 6px; }
.scan-round[aria-pressed="true"] { background: rgba(255,255,255,.2); border-color: rgba(255,255,255,.45); }
.scan-lote-t { line-height: 42px; white-space: nowrap; font-variant-numeric: tabular-nums; }
.scan-lista-prefs { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 8px; }
.scan-field select { flex: 1; min-width: 0; height: 40px; padding: 0; border: 0; background: none; color: #f3f5f7; font: inherit; font-size: 16px; font-weight: 800; cursor: pointer; }
.scan-field select option { background: #1d212b; color: #f3f5f7; }
.scan-itens { display: flex; flex-direction: column; gap: 8px; }
.scan-itens:empty { display: none; }
.scan-item { display: grid; grid-template-columns: 40px minmax(0, 1fr) auto; gap: 10px; align-items: center; padding: 8px; border: 1px solid #2d333f; border-radius: 12px; background: #1d212b; }
.scan-item.is-conferir { border-color: rgba(245,179,1,.6); }
.scan-item-thumb { width: 40px; height: 56px; border-radius: 5px; overflow: hidden; background: #262b36; }
.scan-item-thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
.scan-item-txt { min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.scan-item-nome { font-size: 14px; font-weight: 800; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.scan-item-sub { font-size: 12px; color: #9ba4b3; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.scan-item-linha { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; min-width: 0; font-size: 12.5px; }
.scan-item-preco { font-weight: 800; color: #7ee2b8; }
.scan-item-ok { display: inline-flex; align-items: center; gap: 4px; color: #7ee2b8; font-weight: 700; }
.scan-item-ok svg { width: 13px; height: 13px; }
.scan-item-conf { min-height: 44px; padding: 0 12px; border: 1px solid rgba(245,179,1,.6); border-radius: 999px; background: transparent; color: #f5c542; font: inherit; font-size: 12.5px; font-weight: 800; cursor: pointer; }
.scan-item-qtd { display: flex; align-items: center; }
.scan-item-qtd button { width: 44px; height: 44px; min-height: 0; padding: 0; border: 0; border-radius: 999px; background: transparent; color: #f3f5f7; display: inline-flex; align-items: center; justify-content: center; cursor: pointer; }
.scan-item-qtd button svg { width: 18px; height: 18px; }
.scan-item-qtd span { min-width: 20px; text-align: center; font-weight: 800; font-variant-numeric: tabular-nums; }
.scan-lista-acoes { display: flex; gap: 8px; }
.scan-lista-acoes .cta { display: block; flex: 1; min-width: 0; min-height: 46px; line-height: 46px; text-align: center; font-size: 15px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; border: 0; cursor: pointer; }
.scan-lista-acoes .cta[disabled] { opacity: .5; cursor: default; }
.scan-lista-limpar { flex: none; min-height: 46px; padding: 0 14px; border: 1px solid #2d333f; border-radius: 9px; background: #1d212b; color: #f3f5f7; font: inherit; font-size: 14px; font-weight: 700; cursor: pointer; }
.scan-lista-limpar.is-confirma { border-color: #f87171; color: #fca5a5; }
.scan-lista-col { align-self: center; min-height: 44px; display: inline-flex; align-items: center; color: var(--accent-ink, #ef4444); font-weight: 800; }
.scan-lista-col[hidden] { display: none; }
.scan-lote svg { width: 16px; height: 16px; margin: 13px 0; }
/* Por último, pra vencer as regras de cima. Até 379 px a seta do botão da lista dá o
   lugar aos centavos. Até 359 px (iPhone SE de 320): os dois botões da esquerda em 44 px, a
   lista só com a contagem (o total está no topo da folha) e as duas
   preferências da lista uma embaixo da outra. */
@media (max-width: 379px) { .scan-lote svg { display: none; } }
@media (max-width: 359px) {
  .scan-lote svg { display: block; }
  .scan-bottom-esq .scan-round { width: 44px; height: 44px; }
  .scan-lote-t { display: none; }
  .scan-lista-prefs { grid-template-columns: minmax(0, 1fr); }
}
.scan-lote-n { min-width: 22px; height: 22px; margin: 10px 0; padding: 0 5px; border-radius: 999px; background: var(--accent, #dc2626); color: var(--on-accent, #fff); font-size: 12px; font-weight: 800; display: inline-flex; align-items: center; justify-content: center; }
.scan-backdrop { position: absolute; inset: 0; background: rgba(0,0,0,.35); }
.scan-backdrop[hidden] { display: none; }
.scan-sheet { position: absolute; left: 0; right: 0; bottom: 0; max-height: 84%; overflow-y: auto; overscroll-behavior: contain; padding: 12px 12px calc(var(--scan-bot) + 8px); border-radius: 18px 18px 0 0; background: rgba(19,21,27,.96); border-top: 1px solid rgba(255,255,255,.1); backdrop-filter: blur(16px); -webkit-backdrop-filter: blur(16px); display: flex; flex-direction: column; gap: 12px; }
.scan-sheet[hidden] { display: none; }
.scan-sheet-handle { width: 40px; height: 4px; border-radius: 999px; background: #2d333f; margin: 0 auto; flex: none; }
.scan-sheet-head { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; padding: 0 4px; }
.scan-sheet-head strong { font-size: 15px; font-weight: 800; }
.scan-sheet-head span { font-size: 12.5px; color: #9ba4b3; white-space: nowrap; }
.scan-cands { display: flex; gap: 10px; overflow-x: auto; padding: 2px 4px 4px; -webkit-overflow-scrolling: touch; }
.scan-cands:empty { display: none; }
.scan-cand { flex: none; width: 128px; min-height: 0; display: flex; flex-direction: column; align-items: stretch; gap: 6px; padding: 8px; border: 1px solid #2d333f; border-radius: 12px; background: #1d212b; color: #f3f5f7; font: inherit; text-align: left; cursor: pointer; }
/* Clara, e não na cor da página: a folha é sempre escura, e o accent da página neutra no
   tema claro é quase preto. A escolhida ficava com menos borda que as outras. */
.scan-cand.is-on { border: 2px solid #f3f5f7; padding: 7px; }
.scan-cand-img { height: 150px; border-radius: 8px; overflow: hidden; background: #262b36; }
.scan-cand-img img { width: 100%; height: 100%; object-fit: cover; display: block; }
/* Nome e set em até três linhas (2026-12-25): a comum e a promoção de lançamento têm a mesma
   imagem e o mesmo nome, e o que as separa é o fim do nome do set ("… Release Event
   Cards"), que a linha única cortava. O número ganhou a linha dele: ia embora no corte. */
.scan-cand-name, .scan-cand-set { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 3; white-space: normal; overflow: hidden; overflow-wrap: anywhere; line-height: 1.25; }
.scan-cand-name { font-size: 13px; font-weight: 800; }
.scan-cand-set { font-size: 11.5px; color: #9ba4b3; }
.scan-cand-sub { font-size: 11.5px; color: #9ba4b3; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.scan-cand-price { margin-top: auto; font-size: 13px; font-weight: 800; color: #7ee2b8; }
.scan-form { display: flex; gap: 8px; align-items: center; }
.scan-field { flex: 1; min-width: 0; height: 44px; display: flex; align-items: center; gap: 8px; padding: 0 12px; border: 1px solid #2d333f; border-radius: 9px; background: #1d212b; }
.scan-field span { flex: none; font-size: 12px; font-weight: 700; color: #8891a1; }
.scan-field input { flex: 1; min-width: 0; height: 40px; padding: 0; border: 0; background: none; color: #f3f5f7; font: inherit; font-size: 16px; font-weight: 800; text-transform: uppercase; outline: none; }
.scan-field input::placeholder { color: #8891a1; } /* a da página, no tema claro, some no escuro */
.scan-form .lst-mini { min-height: 44px; border-radius: 9px; background: #1d212b; border-color: #2d333f; color: #f3f5f7; }
.scan-sheet-acoes { display: flex; gap: 8px; }
.scan-sheet-acoes[hidden] { display: none; }
/* Bloco, e não o flex do .cta: centrado em flex, um nome longo ("Adicionar Tony Tony.Chopper (Alternate Art) (Manga)") era cortado dos DOIS lados e as reticências nunca apareciam. */
.scan-sheet-acoes .cta { display: block; flex: 1; min-width: 0; min-height: 46px; line-height: 46px; text-align: center; font-size: 15px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.scan-heart { width: 46px; height: 46px; min-height: 0; flex: none; padding: 0; border: 1px solid #2d333f; border-radius: 9px; background: #1d212b; color: #f3f5f7; display: inline-flex; align-items: center; justify-content: center; cursor: pointer; }
.scan-heart svg { width: 20px; height: 20px; }
.scan-heart.done { color: var(--accent-ink, #ef4444); border-color: var(--accent-ink, #ef4444); }
/* Faixa de preço e wishlist (2026-09-28): o som avisa sem olhar; o cartão
   confirma quando se olha — e avisa sozinho quando o som está mudo. */
.scan-res.is-boa { border-color: rgba(245,179,1,.8); box-shadow: 0 0 0 1px rgba(245,179,1,.55), 0 18px 45px rgba(0,0,0,.32); }
.scan-res-wl { display: inline-flex; align-items: center; gap: 4px; margin-left: 8px; font-size: 11.5px; font-weight: 800; color: #ff8fa3; vertical-align: 1px; }
.scan-res-wl svg { width: 12px; height: 12px; }
/* Leitura em DÚVIDA (2026-11-10): a foto não confirmou a carta que o código achou. Âmbar, como o "Conferir" da lista. */
.scan-res.is-duvida { border-color: rgba(245,179,1,.8); }
.scan-res-duv.is-so { margin-left: 0; }
.scan-res-duv { margin-left: 8px; padding: 1px 8px; border: 1px solid rgba(245,179,1,.6); border-radius: 999px; font-size: 11.5px; font-weight: 800; color: #f5c542; vertical-align: 1px; }
/* Painel do som: liga/desliga, as duas faixas na moeda do site e um botão pra ouvir cada aviso. */
.scan-som-liga { display: flex; align-items: center; gap: 12px; min-height: 44px; padding: 0 4px; color: #f3f5f7; font-size: 15px; font-weight: 700; cursor: pointer; }
.scan-som-liga input { width: 22px; height: 22px; margin: 0; flex: none; accent-color: var(--accent, #dc2626); }
.scan-som-faixas { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 8px; }
.scan-som-faixas .scan-field input { text-transform: none; }
.scan-som-faixas .scan-field.is-erro { border-color: #f87171; }
.scan-som-testes { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; }
.scan-som-testes button { min-height: 44px; min-width: 0; padding: 0 6px; border: 1px solid #2d333f; border-radius: 9px; background: #1d212b; color: #f3f5f7; font: inherit; font-size: 12.5px; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; cursor: pointer; }
/* Seletor de set da trava (2026-11-10): travar sem ter lido carta nenhuma — o caminho do jogo que não imprime código. O campo é nome de set, não código: sem a caixa alta do campo de código. */
.scan-sets-campo { flex: none; }
.scan-sets-campo input { text-transform: none; font-weight: 700; }
.scan-sets { display: flex; flex-direction: column; gap: 6px; }
.scan-sets:empty { display: none; }
.scan-set-op { min-height: 48px; display: flex; flex-direction: column; align-items: flex-start; justify-content: center; gap: 2px; padding: 6px 12px; border: 1px solid #2d333f; border-radius: 10px; background: #1d212b; color: #f3f5f7; font: inherit; text-align: left; cursor: pointer; }
.scan-set-op strong { max-width: 100%; font-size: 14px; font-weight: 800; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.scan-set-op span { font-size: 12px; color: #9ba4b3; }
.scan-jogos-dica { flex: none; margin: 0; padding: 0 4px; font-size: 13px; line-height: 1.45; color: #9ba4b3; }
.scan-vazio { margin: 0; padding: 0 4px; font-size: 13px; color: #9ba4b3; line-height: 1.5; }
.scan-vazio[hidden] { display: none; }
.scan-vazio a { color: var(--accent-ink, #ef4444); font-weight: 700; }
.scan-priv { margin: 0; font-size: 11.5px; color: #8891a1; text-align: center; }
/* DIAGNÓSTICO (2026-11-01): o que o leitor viu em cada leitura — as fotos já
   tratadas que foram pro OCR, o texto lido, o jogo e a busca —, pra dizer no
   aparelho se o erro foi de luz, de leitura ou de catálogo. Tracejado ciano
   pra não se confundir com a interface de sempre. O botão fica no canto da
   moldura (posicionaGuia) e abre a folha. */
.scan-diag-btn { position: absolute; min-height: 44px; padding: 0 14px; border: 1px dashed rgba(0,229,255,.75); border-radius: 999px; background: rgba(13,14,18,.78); color: #9eeaf5; font: inherit; font-size: 12.5px; font-weight: 800; cursor: pointer; }
.scan-diag-btn[hidden], .scan-diag[hidden] { display: none; }
.scan-diag { padding: 4px 10px 10px; border: 1px dashed rgba(0,229,255,.45); border-radius: 12px; }
.scan-diag > * + * { margin-top: 8px; }
.scan-diag summary { min-height: 44px; display: flex; align-items: center; color: #9eeaf5; font-size: 13.5px; font-weight: 800; cursor: pointer; }
.scan-diag pre { margin: 0; max-height: 42vh; overflow: auto; white-space: pre-wrap; word-break: break-word; color: #cfd6e2; font: 11.5px/1.45 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; -webkit-user-select: text; user-select: text; }
.scan-diag-imgs { display: flex; flex-direction: column; gap: 8px; }
.scan-diag-imgs:empty { display: none; }
.scan-diag-imgs figure { margin: 0; display: flex; flex-direction: column; gap: 4px; }
.scan-diag-imgs canvas { display: block; max-width: 100%; height: auto; border-radius: 6px; }
.scan-diag-imgs figcaption { color: #8891a1; font: 11px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
.scan-diag .lst-mini { min-height: 44px; border-radius: 9px; background: #1d212b; border-color: #2d333f; color: #f3f5f7; }`;

  const ICO = {
    x: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>',
    bolt: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13 2 4.5 13.5H11L10 22l8.5-11.5H13L13 2z"/></svg>',
    image: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2.5"/><circle cx="9" cy="10" r="1.8"/><path d="m21 16-5.5-5.5L7 19"/></svg>',
    arrow: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14"/><path d="m13 6 6 6-6 6"/></svg>',
    heart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.6l-1-1a5.5 5.5 0 0 0-7.8 7.8l1 1L12 21l7.8-7.6 1-1a5.5 5.5 0 0 0 0-7.8z"/></svg>',
    cadeado: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4.5" y="11" width="15" height="10" rx="2.5"/><path d="M8 11V7.5a4 4 0 0 1 8 0V11"/></svg>',
    cadeadoAberto: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4.5" y="11" width="15" height="10" rx="2.5"/><path d="M8 11V7.5a4 4 0 0 1 7.6-1.7"/></svg>',
    som: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.5 5.5a9 9 0 0 1 0 13"/></svg>',
    auto: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7V5a2 2 0 0 1 2-2h2"/><path d="M17 3h2a2 2 0 0 1 2 2v2"/><path d="M21 17v2a2 2 0 0 1-2 2h-2"/><path d="M7 21H5a2 2 0 0 1-2-2v-2"/><path d="M7 12h10"/></svg>',
    mais: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14"/><path d="M5 12h14"/></svg>',
    menos: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14"/></svg>',
    ok: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>',
    mudo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4z"/><path d="m22 9-6 6"/><path d="m16 9 6 6"/></svg>'
  };
  // Valor de mercado da carta na moeda do site (mesma conta das grades):
  // { value, currency }, ou null quando não há preço carregado pra ela.
  function precoDe(card) {
    try {
      const v = shared.cardValue(card, shared.defaultVariant(card), null);
      return v && v.value > 0 ? v : null;
    } catch (e) { return null; }
  }
  // O mesmo valor já formatado, ou "".
  function valorDe(card) {
    const v = precoDe(card);
    if (!v) return "";
    const n = v.value.toLocaleString(shared.getLocale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return (v.currency === "BRL" ? "R$ " : v.currency === "USD" ? "US$ " : "€ ") + n;
  }

  // ── Som e vibração por FAIXA DE PREÇO (funções PURAS; tests/scan-som.test.mjs) ──
  // O que o ManaBox tem de melhor pra quem tria bulk: três sons por faixa de
  // preço, então dá pra passar carta sem olhar a tela e só parar quando a
  // boa aparece. Lá as faixas são fixas em US$/€ (< 1, 1–10, > 10); aqui
  // valem na moeda do site e a pessoa muda (o padrão em R$ é 5 e 50, o mesmo
  // degrau em reais). Carta que está na WISHLIST tem som próprio, acima de
  // qualquer faixa: é a que a pessoa foi procurar no booster.
  // Faixa: -1 = sem preço, 0 = barata (abaixo de `baixo`), 1 = média, 2 = boa
  // (a partir de `alto`).
  function faixaDePreco(valor, baixo, alto) {
    if (!(valor > 0)) return -1;
    return valor >= alto ? 2 : valor >= baixo ? 1 : 0;
  }
  const FAIXAS_PADRAO = { BRL: [5, 50], USD: [1, 10], EUR: [1, 10] };
  // Configuração guardada (texto do localStorage, pode ser lixo) -> { on,
  // faixas } válida, com as faixas da moeda pedida. Faixas por MOEDA: trocar a
  // moeda do site não pode fazer "5" virar cinco dólares.
  function configSom(texto, moeda) {
    let c = null;
    try { c = JSON.parse(texto || "null"); } catch (e) { c = null; }
    const padrao = FAIXAS_PADRAO[moeda] || FAIXAS_PADRAO.USD;
    const par = c && c.faixas && Array.isArray(c.faixas[moeda]) ? c.faixas[moeda].map(Number) : null;
    const ok = par && par.length === 2 && par.every((n) => Number.isFinite(n) && n >= 0) && par[0] < par[1];
    return { on: !(c && c.on === false), faixas: Object.assign({}, c && c.faixas, { [moeda]: ok ? par : padrao.slice() }) };
  }
  // Notas de cada aviso: [frequência Hz, início s, duração s]. Curtas e
  // subindo com o valor — da nota grave da barata ao arpejo da boa.
  const SONS = {
    "-1": [[660, 0, 0.06]],
    0: [[440, 0, 0.09]],
    1: [[523, 0, 0.08], [659, 0.1, 0.1]],
    2: [[659, 0, 0.08], [784, 0.09, 0.08], [1047, 0.18, 0.16]],
    wl: [[784, 0, 0.08], [988, 0.09, 0.08], [1175, 0.18, 0.08], [1568, 0.27, 0.22]],
    // Leitura que a foto não confirmou (2026-11-10): duas notas DESCENDO, o
    // contrário de todos os avisos de preço — quem tria sem olhar a tela
    // ouve que aquela carta é pra conferir.
    duvida: [[392, 0, 0.1], [294, 0.11, 0.16]]
  };
  // Vibração (Android; o iPhone não vibra pela web e o shared.vibrar cai no
  // toque do switch): mais pulsos quanto melhor a carta.
  const VIBRA = { "-1": 30, 0: 25, 1: [25, 60, 25], 2: [30, 60, 30, 60, 60], wl: [60, 40, 60, 40, 120], duvida: [90, 50, 90] };

  // Motor de som (Web Audio, sem arquivo): criado/retomado num TOQUE da
  // pessoa — o Safari só libera áudio assim —, depois toca sozinho.
  let audio = null;
  function contextoAudio() {
    try {
      if (!audio) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        audio = new AC();
      }
      if (audio.state === "suspended") audio.resume().catch(() => {});
      return audio;
    } catch (e) { return null; }
  }
  function tocar(notas) {
    const ac = contextoAudio();
    if (!ac || !notas) return;
    const t0 = ac.currentTime + 0.01;
    notas.forEach(([f, ini, dur]) => {
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = "triangle";
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t0 + ini);
      g.gain.linearRampToValueAtTime(0.18, t0 + ini + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + ini + dur);
      o.connect(g);
      g.connect(ac.destination);
      o.start(t0 + ini);
      o.stop(t0 + ini + dur + 0.03);
    });
  }
  function miniatura(h) {
    const src = shared.cardImageSources(comJogo(h.card, h.game));
    return shared.localizedImg(src.url, { alt: "", fallback: src.fallback, loading: "lazy", thumb: true });
  }

  // Casas do total no botão da lista: com centavos abaixo de 10. Sem eles, uma
  // carta de R$ 0,45 virava "R$ 0" (visto no S10, 2026-12-25). A conta é sobre o
  // valor já arredondado: 9,996 vira "10", e não "10,00".
  function casasDoTotal(valor) { return Math.round(valor * 100) < 1000 ? 2 : 0; }

  // Embaixo da moldura ficam, nesta ordem, a dica, o cartão do resultado e os
  // controles. `chao` é a distância do pé do cartão até o fim da tela: os controles
  // mais a faixa do sistema, que no Android chega a 48 px. A folga era fixa (244) e
  // não contava nem a dica nem essa faixa: o cartão cobria a dica (S10, 2026-12-25).
  const ALTURA_CARTAO = 92, FAIXA_DICA = 48; // a dica de uma linha com respiro, ou a de duas justa
  function medidaDaGuia(W, H, y, chao) {
    const altMax = Math.max(200, H - y - chao - ALTURA_CARTAO - FAIXA_DICA);
    let w = Math.min(W * 0.86, 440), h = w * 88 / 63;
    if (h > altMax) { h = altMax; w = h * 63 / 88; }
    return { w, h };
  }
  // A dica mora logo abaixo da moldura. Com o cartão na tela e a dica mais alta que a
  // faixa dela (letra grande do Android), sobe até ficar inteira em cima dele.
  function topoDaDica(fimDaMoldura, altura, topoDoCartao) {
    return Math.min(fimDaMoldura + 10, topoDoCartao - altura - 2);
  }

  // O scanner é escuro nos dois temas, então a cor do jogo também é a do tema escuro
  // nos dois (2026-12-25). A do tema claro é calibrada pra fundo branco: nas páginas
  // sem jogo, no Star Wars e no Cyberpunk ela é quase preta, e "+ Coleção" e o contador
  // da lista sumiam; como texto, reprovava em todos os jogos. Tirar o data-theme por um
  // instante lê a cor direto do styles.css, sem uma segunda tabela aqui. Nada chega a
  // pintar: ele volta antes do quadro seguinte.
  const CORES_DO_JOGO = ["--accent", "--accent-dark", "--accent-rgb", "--accent-ink", "--accent-soft", "--on-accent"];
  function coresDoEscuro(el) {
    const raiz = document.documentElement, tema = raiz.getAttribute("data-theme");
    let cores = [];
    if (tema) raiz.removeAttribute("data-theme");
    try {
      const cs = getComputedStyle(el);
      cores = CORES_DO_JOGO.map((nome) => cs.getPropertyValue(nome).trim());
    } finally { if (tema) raiz.setAttribute("data-theme", tema); }
    CORES_DO_JOGO.forEach((nome, i) => { if (cores[i]) el.style.setProperty(nome, cores[i]); });
  }

  // ── O botão VOLTAR do aparelho (tests/scan-voltar.test.mjs) ─────────────────
  // Só a carta tinha entrada no histórico: com o scanner aberto, o voltar do Chrome no
  // Android trocava a página por baixo da câmera (S10, 2026-12-25). Agora o scanner
  // empilha UMA entrada ao abrir. O voltar sai dela e fecha a camada de cima; se ainda
  // sobrou scanner, a gente volta pra dentro dela, e o próximo voltar fecha a seguinte.
  //
  // Uma entrada por folha seria mais direto, mas folha também abre sozinha (leitura sem
  // carta, escolha do jogo), e o Chrome pula no voltar a entrada criada sem toque: aí
  // ele sairia da página (medido no Chrome 151 e no 159).
  //
  // No app da loja o voltar chega como um Escape (app-casca.js) e nem passa por aqui.
  // Quem fecha pelo Escape, pelo × ou por uma folha só mexe no histórico no fim, pra
  // tirar a entrada, e esse popstate é nosso: não conta como mais um voltar.
  const PRAZO_VOLTAR = 800; // o popstate chega em ~20 ms; sem ele, segue a vida
  function pilhaDoVoltar(w) {
    let camada = null;     // com o scanner aberto: fecha a de cima e diz se ele segue aberto
    let dentro = false;    // a página está na entrada do scanner
    let indo = 0;          // +1 ou -1: viagem nossa pelo histórico, ainda não chegou
    let prazo = 0, base = "", espera = null;
    const nossa = (estado) => !!(estado && estado.sleevuScan);
    const noToque = () => { try { return w.matchMedia("(pointer: coarse)").matches; } catch (e) { return false; } };
    function vai(passo) {
      indo = passo;
      prazo = w.setTimeout(() => chegou(false), PRAZO_VOLTAR);
      w.history.go(passo);
    }
    // O scanner pode ter fechado (ou aberto de novo) durante a viagem: confere na chegada.
    function chegou(deVerdade) {
      w.clearTimeout(prazo);
      dentro = deVerdade && indo > 0;
      indo = 0;
      if (deVerdade && dentro !== !!camada) vai(camada ? 1 : -1);
      else if (!camada) acabou();
    }
    function acabou() {
      const f = espera;
      espera = null;
      if (f) f();
    }
    // O popstate é do scanner? Quem pergunta é o ouvinte ao lado do openScanner, no
    // shared.js: ele se registra antes dos da página e segura o evento. Pra ela, nada andou.
    function voltou(ev) {
      if (indo) { chegou(true); return true; }
      if (!camada) return false;
      dentro = nossa(ev.state);
      if (dentro) return true; // chegou depois do prazo
      // Pulou mais de uma tela (o histórico do voltar segurado): fecha tudo, e a página trata.
      if (w.location.href !== base) { while (camada && camada()) { /* folha por folha */ } return false; }
      if (camada()) vai(1);
      return true;
    }
    // Ao abrir e a cada toque no scanner: se a entrada se perdeu, um toque a refaz.
    function arma() {
      if (!camada || dentro || indo || !noToque()) return;
      base = w.location.href;
      try {
        // Página recarregada com o scanner aberto já está numa entrada dele.
        if (!nossa(w.history.state)) w.history.pushState(Object.assign({}, w.history.state, { sleevuScan: 1 }), "");
        dentro = true;
      } catch (e) { /* histórico bloqueado: o voltar segue como o da página */ }
    }
    return {
      arma, voltou,
      abre(fechaCamada) {
        camada = fechaCamada;
        espera = null;
        arma();
      },
      fecha() {
        camada = null;
        if (indo) return;
        if (dentro) vai(-1); else acabou();
      },
      // Roda `f` com a entrada já fora do histórico; sem entrada, na hora.
      depois(f) { if (indo) espera = f; else f(); }
    };
  }
  const voltar = pilhaDoVoltar(window);

  // Por que o getUserMedia recusou, em poucas palavras fixas pro funil. "negada"
  // é a única que a pessoa resolve (permissão); o resto é o aparelho.
  function motivoSemCamera(e) {
    const nome = (e && e.name) || "";
    return /NotAllowed|PermissionDenied|Security/.test(nome) ? "negada"
      : /NotFound|DevicesNotFound|Overconstrained/.test(nome) ? "ausente"
        : /NotReadable|TrackStart|Abort/.test(nome) ? "ocupada" : "erro";
  }

  const ehIOS = () => /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  // Em que aparelho: "ios", "android" ou "pc" e, depois dos dois-pontos, o app que abriu a
  // página (data-iab, do theme.js; "app" é o nosso). O pageview só sabe que é um celular, e
  // não dava pra dizer se o scanner vai bem no iPhone de quem visita.
  function aparelho() {
    const iab = document.documentElement.getAttribute("data-iab");
    return (ehIOS() ? "ios" : /Android/.test(navigator.userAgent) ? "android" : "pc") + (iab ? `:${iab}` : "");
  }

  // ── O RESUMO DO USO (2026-12-27) ───────────────────────────────────────────
  // Os contadores de um uso do scanner (ver `funil`, no abrir) vão num evento só, o
  // `scan_done`, e ele saía no fechar(). Mas quase ninguém fecha: em dezembro, 65 aberturas
  // de visitantes mandaram 17 resumos. Quem larga o scanner aberto e fecha a aba é
  // justamente quem não conseguiu ler, e sumia da conta. Agora sai também quando a página
  // some da frente, que no celular é o último aviso garantido.
  // Quem volta segue no mesmo uso: os contadores recomeçam do zero, e a parte seguinte leva
  // `cont`, pra não contar como outro. Contador novo entra NESTA lista: é ela que manda e
  // que zera, e o que ficasse de fora contaria duas vezes.
  const CONTAGENS = ["n", "lido", "achou", "add", "amb", "vis", "troca", "dig", "auto", "luz", "luzOk", "duv", "corr", "neg", "arte",
    "foto", "nome", "img", "imgMs", "denovo", "denovoOk", "numero", "numeroOk", "leMs", "nImg"];
  function novoUso(agora) {
    const f = { cam: "", t0: agora, desde: agora, t1: 0, partes: 0, sinal: "" };
    CONTAGENS.forEach((k) => { f[k] = 0; });
    return f;
  }
  // A parte a mandar agora, já zerando o que ela leva. `estado` é como o scanner está neste
  // momento: { ap, cam, lt, j }. null = nada de novo desde a parte anterior.
  function parteDoUso(f, estado, agora) {
    const sinal = JSON.stringify(estado);
    if (f.partes && sinal === f.sinal && !CONTAGENS.some((k) => f[k])) return null;
    const p = { ms: Math.max(0, agora - f.desde), t1: Math.max(0, f.t1) };
    CONTAGENS.forEach((k) => { p[k] = f[k]; f[k] = 0; });
    if (f.partes) p.cont = 1;
    if (f.t1) f.t1 = -1; // o tempo até a 1ª carta vai uma vez só
    f.partes += 1;
    f.sinal = sinal;
    f.desde = agora;
    return Object.assign(p, estado);
  }

  // `opc.set` ({ game, setId, set, lang }): já abre travado nesse set — quem
  // chama de dentro de um set sabe qual é.
  function abrir(opc) {
    if (document.querySelector(".scan-modal")) return;
    if (!document.getElementById("scanStyle")) {
      const st = document.createElement("style");
      st.id = "scanStyle";
      st.textContent = ESTILO;
      document.head.appendChild(st);
    }
    let stream = null;
    let ocupado = false;
    let resultados = [];
    let primario = 0;
    let codigoAtual = "";
    let lote = 0;
    let ultimoTexto = ""; // texto do último OCR: a busca manual reaproveita as pistas
    let ultimasOrigens = {}; // código -> onde foi lido ("topo"/"base"), pista do jogo
    // ── Funil (item 7) ───────────────────────────────────────────────────────
    // Contadores da SESSÃO de scanner, mandados num resumo só ao fechar ou ao sair da
    // página (ver parteDoUso). Não é um evento por leitura de propósito: o banco aceita 60
    // eventos/min por pessoa e descarta o resto calado, então medir por carta apagaria
    // exatamente quem abre um booster inteiro — que é quem importa enxergar.
    // PRECISÃO (2026-09-28): "achou" diz que o código casou com ALGUMA carta,
    // não que era a certa. `amb` conta leituras com mais de uma carta pro
    // mesmo código, `vis` as em que a foto mudou qual vem primeiro, `troca` as
    // em que a pessoa trocou o 1º resultado por outra opção (uma vez por
    // leitura) e `dig` as buscas digitadas na folha de correção. Troca e busca
    // à mão são a pessoa dizendo que o scanner errou: é a taxa de erro real.
    // `auto` (2026-09-28): leituras disparadas sozinhas, sem o toque no disparador.
    // `luz` (2026-11-01): leituras cuja foto escolhida tinha pouca luz ou
    // reflexo (o mesmo critério da dica ao vivo), e `luzOk` quantas dessas
    // acharam carta. Responde se o erro do scanner é da luz ou não: em campo
    // a suspeita era a luz, e nada no funil dizia.
    // `duv`, `corr`, `neg` (2026-11-10): a foto como VERIFICADOR de toda
    // leitura — quantas ficaram em dúvida (a foto não confirmou a carta),
    // quantas a foto corrigiu trocando o código por um vizinho, e em quantas
    // ela derrubou um resultado que a busca tinha dado.
    // `cam` (2026-12-21): "ok" ou por que a câmera não abriu (ver motivoSemCamera),
    // com o app quando é navegador embutido ("negada:instagram"). Em 30 dias, 44
    // pessoas abriram o scanner e saíram 7 leituras, sem como saber onde parou.
    // `img`, `imgMs` (2026-12-23): leituras do motor da imagem e a soma do tempo delas.
    // `foto`: fotos escolhidas na galeria; `nome`: saiu pela busca por nome.
    // `leMs` (2026-12-27): a espera inteira das leituras de `n`, do disparo ao resultado. O
    // `imgMs` é só o motor: fica sem os quadros do disparo, a segunda olhada e o número.
    // `nImg`: quantas de `n` saíram pela imagem (`img` conta cada olhar do motor).
    const funil = novoUso(Date.now());
    const ap = aparelho(); // uma vez só: com a página já indo embora, a resposta pode ser outra
    // O resultado na tela não foi confirmado pela foto: "carta" (pode nem ser ela) ou
    // "edicao" (a carta é essa, falta saber a edição). Vazio = confirmado.
    let emDuvida = "";
    let trocaConta = false; // a próxima troca de candidato ainda conta como erro desta leitura
    shared.logEvento("scan_open", { ap });
    // Toda carta que entrar daqui conta como cadastro por scanner (o store não
    // sabe de onde veio o clique). Volta pra "ui" no fechar.
    shared.setOrigemCadastro("scan");
    const stores = { col: {}, wl: {} };
    const sessao = (window.SLEEVU && window.SLEEVU.game) || "";

    const wrap = document.createElement("div");
    wrap.className = "scan-modal";
    wrap.setAttribute("role", "dialog");
    wrap.setAttribute("aria-modal", "true");
    wrap.setAttribute("aria-label", t("scan.title"));
    wrap.innerHTML = `
      <video class="scan-video" autoplay playsinline muted aria-hidden="true" data-scan-video></video>
      <div class="scan-guia" data-scan-guia aria-hidden="true"><i class="tl"></i><i class="tr"></i><i class="bl"></i><i class="br"></i><div class="scan-guia-int"></div></div>
      <button type="button" class="scan-diag-btn" data-scan-diag-abrir hidden>${escapeHtml(t("scan.diag.chip"))}</button>
      <section class="scan-semcam" data-scan-semcam hidden>
        <h2>${escapeHtml(t("scan.nocam.title"))}</h2>
        <p data-scan-semcam-txt role="status"></p>
        <label class="scan-semcam-foto">${ICO.image}<span>${escapeHtml(t("scan.nocam.photo"))}</span><input type="file" accept="image/*" data-scan-file></label>
        <form class="scan-form" data-scan-nome>
          <label class="scan-field"><input type="search" enterkeyhint="search" autocomplete="off" spellcheck="false" aria-label="${escapeAttribute(t("scan.nocam.name"))}" placeholder="${escapeAttribute(t("scan.nocam.name"))}"></label>
          <button type="submit" class="lst-mini">${escapeHtml(t("scan.search"))}</button>
        </form>
        <button type="button" class="scan-semcam-denovo" data-scan-denovo hidden>${escapeHtml(t("scan.nocam.retry"))}</button>
      </section>
      <div class="scan-top">
        <button type="button" class="scan-ico" data-scan-close aria-label="${escapeAttribute(t("export.close"))}" title="${escapeAttribute(t("export.close"))}">${ICO.x}</button>
        <select class="scan-jogo is-auto" data-scan-jogo aria-label="${escapeAttribute(t("scan.gameLabel"))}">
          <option value="">${escapeHtml(t("scan.gameAuto"))}</option>
          ${shared.GAME_SLUGS.map((g) => `<option value="${escapeAttribute(g)}">${escapeHtml(shared.gameLabel(g))}</option>`).join("")}
        </select>
        <span class="scan-set" data-scan-set hidden></span>
        <span class="scan-top-dir">
          <button type="button" class="scan-ico" data-scan-som>${ICO.som}</button>
          <button type="button" class="scan-ico" data-scan-trava aria-pressed="false" aria-label="${escapeAttribute(t("scan.lock"))}" title="${escapeAttribute(t("scan.lock"))}">${ICO.cadeadoAberto}</button>
          <button type="button" class="scan-ico" data-scan-torch aria-pressed="false" aria-label="${escapeAttribute(t("scan.torch"))}" title="${escapeAttribute(t("scan.torch"))}" hidden>${ICO.bolt}</button>
        </span>
      </div>
      <div class="scan-dica" data-scan-dica><span data-scan-status aria-live="polite">${escapeHtml(t("scan.status.camera"))}</span></div>
      <div class="scan-toast" data-scan-toast hidden><span><span class="scan-spin" aria-hidden="true"></span><span data-scan-toast-text></span></span></div>
      <div class="scan-res" data-scan-res hidden></div>
      <div class="scan-bottom">
        <span class="scan-bottom-esq">
          <label class="scan-round" aria-label="${escapeAttribute(t("scan.gallery"))}" title="${escapeAttribute(t("scan.gallery"))}">${ICO.image}<input type="file" accept="image/*" capture="environment" data-scan-file hidden></label>
          <button type="button" class="scan-round" data-scan-auto aria-pressed="false" aria-label="${escapeAttribute(t("scan.auto"))}" title="${escapeAttribute(t("scan.auto"))}">${ICO.auto}</button>
        </span>
        <button type="button" class="scan-shutter" data-scan-captura aria-label="${escapeAttribute(t("scan.capture"))}" title="${escapeAttribute(t("scan.capture"))}" disabled><span></span></button>
        <button type="button" class="scan-lote is-vazio" data-scan-lote><span class="scan-lote-n" data-scan-lote-n>0</span><span class="scan-lote-t" data-scan-lote-t>${escapeHtml(t("scan.list"))}</span>${ICO.arrow}</button>
      </div>
      <div class="scan-backdrop" data-scan-backdrop hidden></div>
      <div class="scan-sheet" data-scan-sheet hidden>
        <div class="scan-sheet-handle"></div>
        <div class="scan-sheet-head"><strong data-scan-sheet-title></strong><span data-scan-sheet-sub></span></div>
        <div class="scan-cands" data-scan-cands></div>
        <p class="scan-vazio" data-scan-vazio hidden></p>
        <form class="scan-form" data-scan-form>
          <label class="scan-field"><span data-scan-codigo-rotulo>${escapeHtml(t("scan.codeLabel"))}</span><input type="text" data-scan-input autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="OP05-119 · 4/102"></label>
          <button type="submit" class="lst-mini">${escapeHtml(t("scan.search"))}</button>
        </form>
        <div class="scan-sheet-acoes" data-scan-sheet-acoes hidden>
          <button type="button" class="cta" data-scan-add="col:0"></button>
          <button type="button" class="scan-heart" data-scan-add="wl:0" aria-label="${escapeAttribute(t("cmdk.addWl"))}" title="${escapeAttribute(t("cmdk.addWl"))}">${ICO.heart}</button>
          <button type="button" class="scan-heart" data-scan-trava-folha aria-pressed="false">${ICO.cadeado}</button>
        </div>
        <details class="scan-diag" data-scan-diag open hidden>
          <summary>${escapeHtml(t("scan.diag.title"))}</summary>
          <pre data-scan-diag-txt></pre>
          <div class="scan-diag-imgs" data-scan-diag-imgs></div>
          <button type="button" class="lst-mini" data-scan-diag-copiar>${escapeHtml(t("scan.diag.copy"))}</button>
          <p class="scan-priv">${escapeHtml(t("scan.diag.private"))}</p>
        </details>
        <p class="scan-priv" data-scan-privacidade>${escapeHtml(t("scan.privacy"))}</p>
      </div>
      <div class="scan-sheet" data-scan-sets hidden>
        <div class="scan-sheet-handle"></div>
        <div class="scan-sheet-head"><strong>${escapeHtml(t("scan.sets.title"))}</strong></div>
        <label class="scan-field scan-sets-campo"><span>${escapeHtml(t("scan.sets.label"))}</span><input type="text" data-scan-sets-input autocomplete="off" spellcheck="false" placeholder="${escapeAttribute(t("scan.sets.search"))}"></label>
        <div class="scan-sets" data-scan-sets-lista></div>
        <p class="scan-vazio" data-scan-sets-vazio hidden>${escapeHtml(t("scan.sets.empty"))}</p>
        <p class="scan-priv">${escapeHtml(t("scan.sets.hint"))}</p>
      </div>
      <div class="scan-sheet" data-scan-jogos hidden>
        <div class="scan-sheet-handle"></div>
        <div class="scan-sheet-head"><strong>${escapeHtml(t("scan.img.pick"))}</strong></div>
        <p class="scan-jogos-dica">${escapeHtml(t("scan.img.pickHint"))}</p>
        <div class="scan-sets" data-scan-jogos-lista></div>
      </div>
      <div class="scan-sheet" data-scan-som-folha hidden>
        <div class="scan-sheet-handle"></div>
        <div class="scan-sheet-head"><strong data-scan-som-titulo>${escapeHtml(t("scan.sound"))}</strong></div>
        <label class="scan-som-liga"><input type="checkbox" data-scan-som-on><span>${escapeHtml(t("scan.soundToggle"))}</span></label>
        <div class="scan-som-faixas">
          <label class="scan-field"><span>${escapeHtml(t("scan.soundLow"))}</span><input type="text" inputmode="decimal" data-scan-som-baixo autocomplete="off"></label>
          <label class="scan-field"><span>${escapeHtml(t("scan.soundHigh"))}</span><input type="text" inputmode="decimal" data-scan-som-alto autocomplete="off"></label>
        </div>
        <div class="scan-som-testes">
          <button type="button" data-scan-som-teste="0">${escapeHtml(t("scan.tier0"))}</button>
          <button type="button" data-scan-som-teste="1">${escapeHtml(t("scan.tier1"))}</button>
          <button type="button" data-scan-som-teste="2">${escapeHtml(t("scan.tier2"))}</button>
          <button type="button" data-scan-som-teste="wl">${escapeHtml(t("scan.tierWl"))}</button>
        </div>
        <p class="scan-priv" data-scan-som-nota></p>
      </div>
      <div class="scan-sheet" data-scan-lista hidden>
        <div class="scan-sheet-handle"></div>
        <div class="scan-sheet-head"><strong>${escapeHtml(t("scan.listTitle"))}</strong><span data-scan-lista-resumo></span></div>
        <div class="scan-lista-prefs">
          <label class="scan-field"><span>${escapeHtml(t("scan.listCond"))}</span><select data-scan-lista-cond>${(shared.CARD_CONDITIONS || ["NM"]).map((c) => `<option value="${escapeAttribute(c)}">${escapeHtml(c)}</option>`).join("")}</select></label>
          <label class="scan-field"><span>${escapeHtml(t("scan.listVariant"))}</span><select data-scan-lista-var><option value="padrao">${escapeHtml(t("scan.varDefault"))}</option><option value="foil">${escapeHtml(t("scan.varFoil"))}</option><option value="reverse">${escapeHtml(t("scan.varReverse"))}</option></select></label>
        </div>
        <div class="scan-itens" data-scan-itens></div>
        <p class="scan-vazio" data-scan-lista-vazio>${escapeHtml(t("scan.listEmpty"))}</p>
        <div class="scan-lista-acoes">
          <button type="button" class="cta" data-scan-lista-add></button>
          <button type="button" class="scan-lista-limpar" data-scan-lista-limpar>${escapeHtml(t("scan.listClear"))}</button>
        </div>
        <a class="scan-lista-col" href="collection" data-scan-lista-col hidden>${escapeHtml(t("scan.listSeeCollection"))}</a>
      </div>`;
    document.body.appendChild(wrap);
    coresDoEscuro(wrap);
    document.body.classList.add("preview-open");
    // A barra do Safari (e a faixa do gesto de home) se pinta com a meta
    // theme-color do site — clara, no tema claro. Com a câmera em tela cheia
    // sobrava uma tarja da cor do site embaixo do vídeo (2026-09-14). Enquanto
    // o scanner está aberto a meta fica no escuro do próprio scanner; ao
    // fechar volta o que era (ou some, se só havia as duas tags com media).
    const metaTema = document.querySelector('meta[name="theme-color"]:not([media])');
    const temaAntes = metaTema ? metaTema.getAttribute("content") : null;
    const metaScan = metaTema || document.head.appendChild(Object.assign(document.createElement("meta"), { name: "theme-color" }));
    metaScan.setAttribute("content", "#0b0d12");

    const $ = (sel) => wrap.querySelector(sel);
    const video = $("[data-scan-video]");
    const guia = $("[data-scan-guia]");
    const topo = $(".scan-top");
    const dica = $("[data-scan-dica]");
    const status = $("[data-scan-status]");
    const toast = $("[data-scan-toast]");
    const toastTexto = $("[data-scan-toast-text]");
    const btnLer = $("[data-scan-captura]");
    const btnTorch = $("[data-scan-torch]");
    const btnLote = $("[data-scan-lote]");
    const selJogo = $("[data-scan-jogo]");
    const jogoFixo = () => (selJogo.value === "*" ? "" : selJogo.value);
    const resCard = $("[data-scan-res]");
    const folha = $("[data-scan-sheet]");
    const fundo = $("[data-scan-backdrop]");
    const cands = $("[data-scan-cands]");
    const vazio = $("[data-scan-vazio]");
    const input = $("[data-scan-input]");
    const acoesFolha = $("[data-scan-sheet-acoes]");

    // A dica sob a moldura some com a mensagem vazia (o [hidden] global vence o
    // display:flex). "Encaixe a carta na moldura…" é instrução de PRIMEIRA
    // vez: depois da primeira leitura ela não volta — voltava a cada leitura
    // e encavalava com o cartão de resultado, que ocupa o mesmo lugar.
    let jaLeu = false;
    let sugestao = ""; // sugestão de trava de set: toma o lugar da dica depois das leituras
    // Leitura automática (ligada por padrão; a escolha é do aparelho) e as duas
    // dicas que ela traz: a do QUADRO ao vivo (pouca luz, reflexo) e a da
    // leitura automática que não achou código (afaste, evite reflexo).
    const CHAVE_AUTO = "tcg-scan-auto-v1";
    let autoLigado = (() => { try { return localStorage.getItem(CHAVE_AUTO) !== "0"; } catch (e) { return true; } })();
    let dicaQuadro = "", dicaFalha = "";
    const dizer = (msg) => { status.textContent = msg; dica.hidden = !msg; };
    let dicaArte = ""; // o set travado aprendendo as artes (progresso) ou pronto
    const pronto = () => dizer(dicaDaImagem() || dicaQuadro || dicaArte || (jaLeu ? (dicaFalha || sugestao) : t(autoLigado ? "scan.status.readyAuto" : "scan.status.ready")));
    // Status de uma leitura em curso vai pro cartão "lendo" (miniatura da foto
    // + texto), que ocupa o lugar do resultado; o toast fica pra busca manual.
    let lendoTexto = null;
    // LEITURA QUIETA (2026-12-25): a que o laço faz sem ver carta no quadro (a mesa, depois da
    // última), ou de novo na que já está lida (um reflexo passou, ela foi inclinada). O
    // resultado que a pessoa está usando não pode sumir pra virar "Lendo…" e voltar igual: a
    // tela só muda se aparecer outra carta. Enquanto é quieta, `quieta` é a função que põe o
    // cartão "lendo" e a torna uma leitura como as outras. `repete`: é a da mesma cópia.
    // `volta`: o laço ficou um tempo sem olhar, e a carta pode ser a última lida (ver aoVoltar).
    let quieta = null, repete = false, volta = false;
    let tocou = false; // tocaram no disparador durante uma leitura do laço: se ela não mostrar carta, lê de novo
    const aviso = (msg) => {
      if (quieta) return;
      if (lendoTexto) { lendoTexto.textContent = msg; return; }
      if (msg) { toastTexto.textContent = msg; toast.hidden = false; } else toast.hidden = true;
    };
    // Progresso do motor em linguagem de gente: só as duas fases que demoram
    // (baixar o núcleo e o modelo, na primeira vez) viram texto.
    const progresso = (fase, p) => {
      if (/core|traineddata|initializ/i.test(fase)) {
        const pct = typeof p === "number" && p > 0 && p < 1 ? ` ${Math.round(p * 100)}%` : "";
        dizer(t("scan.status.loading") + pct);
      }
    };
    // ── Trava de set ─────────────────────────────────────────────────────────
    // O cadeado da barra trava no set da carta do resultado (o ManaBox esconde
    // isso nas configurações e pede pra escolher o set numa lista; aqui é um
    // toque sobre a carta que acabou de ler). Vale só nesta sessão do scanner:
    // uma trava esquecida faria a carta de outro set "não existir" na próxima
    // vez. `trava.cartas` é a Promise das cartas do set (null se não deu pra
    // baixar: aí a trava vira filtro da busca normal). `recentes`: o set do 1º
    // resultado das últimas leituras, pra sugerir a trava depois de três.
    let trava = null;
    let recentes = [];
    const btnTrava = $("[data-scan-trava]");
    const rotuloSet = $("[data-scan-set]");
    const chaveSet = (h) => `${h.game}|${h.card.setId || h.card.set || ""}|${h.card.language || "en"}`;
    const nomeSet = (card) => card.set || card.setId || "";
    // Cartas do set, direto do chunk dele (o mesmo que a paleta baixa pra
    // busca por código): o manifest do jogo diz o arquivo. Em dev (sem
    // manifest), o catálogo inteiro do jogo da sessão já está na memória.
    async function cartasDoSet(tr) {
      const doSet = (x) => (tr.setId ? x.setId === tr.setId : x.set === tr.set) && (x.language || "en") === (tr.lang || "en");
      if (sessao === tr.game && Array.isArray(window.TCG_CARDS) && window.TCG_CARDS.length) return window.TCG_CARDS.filter(doSet);
      const manifest = await manifestDe(tr.game);
      const sets = ((manifest && manifest.sets) || []).filter((s) => String(s.id) === (tr.setId || tr.set) && (!s.language || s.language === (tr.lang || s.language)));
      if (!sets.length) return null;
      const chunks = await Promise.all(sets.map((s) => fetch(s.file).then((r) => (r.ok ? r.json() : []))));
      const lista = [].concat.apply([], chunks).filter(doSet);
      return lista.length ? lista : null;
    }
    function pintarTrava() {
      const on = !!trava;
      const rot = on ? t("scan.unlock", { set: trava.nome }) : t("scan.lock");
      btnTrava.setAttribute("aria-pressed", on ? "true" : "false");
      btnTrava.setAttribute("aria-label", rot);
      btnTrava.title = rot;
      btnTrava.innerHTML = on ? ICO.cadeado : ICO.cadeadoAberto;
      btnTrava.classList.toggle("is-sugere", !on && !!sugestao);
      selJogo.hidden = on;
      rotuloSet.hidden = !on;
      rotuloSet.textContent = on ? trava.nome : "";
      if (!folha.hidden) pintarFolha(); // o cadeado da folha espelha a trava
    }
    // `def`: { game, setId, set, lang } — de uma carta lida (travar) ou do
    // seletor de set (o jogo que não imprime código não tem "carta lida").
    function travarEm(def) {
      const tr = {
        game: def.game, setId: def.setId || "", set: def.set || "", lang: def.lang || "en",
        nome: def.set || def.setId || "", chave: `${def.game}|${def.setId || def.set || ""}|${def.lang || "en"}`
      };
      tr.cartas = cartasDoSet(tr).catch(() => null);
      trava = tr;
      sugestao = "";
      pintarTrava();
      // Pela imagem o set já vem pronto do índice; só o leitor de código aprende as artes.
      if (porImagem) { prepararImagem(); if (motorPronto && !ocupado) pronto(); return; }
      aprenderSet(tr);
      if (!ocupado) pronto();
    }
    function travar(h) {
      const c = h.card;
      travarEm({ game: h.game, setId: c.setId || "", set: c.set || "", lang: c.language || "en" });
    }
    function destravar() {
      trava = null;
      recentes = [];
      dicaArte = "";
      clearTimeout(tmArte);
      pintarTrava();
      if (porImagem) { prepararImagem(); if (!motorPronto) return; }
      if (!ocupado) pronto();
    }
    // APRENDER AS ARTES do set travado: a assinatura da miniatura de cada
    // carta, seis de cada vez, enquanto a pessoa já vai lendo pelo código. O
    // que desce são as miniaturas que a página do set já mostraria (~20 KB
    // cada); com a economia de dados do aparelho ligada, não desce nada e o
    // set travado segue só pelo código. Para se a trava mudar ou o scanner
    // fechar.
    let tmArte = 0;
    function pintarArte(tr, fim) {
      if (trava !== tr) return;
      clearTimeout(tmArte);
      const a = tr.arte;
      if (!fim) dicaArte = t("scan.art.learning", { set: tr.nome, n: a.prontas, total: a.total });
      else if (a.sigs.length >= 2) {
        dicaArte = t("scan.art.ready", { set: tr.nome });
        tmArte = setTimeout(() => { dicaArte = ""; if (!ocupado) pronto(); }, 4000);
      } else dicaArte = "";
      if (!ocupado) pronto();
    }
    function aprenderSet(tr) {
      tr.arte = { total: 0, prontas: 0, sigs: [], fim: false };
      if (navigator.connection && navigator.connection.saveData) { tr.arte.fim = true; return; }
      tr.cartas.then(async (cartas) => {
        if (!cartas || trava !== tr) { tr.arte.fim = true; return; }
        tr.arte.total = cartas.length;
        let i = 0;
        const fila = async () => {
          while (i < cartas.length && trava === tr && wrap.isConnected) {
            const card = cartas[i++];
            let sig = null;
            try { sig = await assinaturaDaCarta({ card, game: tr.game }, Date.now() + 20000); } catch (e) { sig = null; }
            tr.arte.prontas += 1;
            if (sig) tr.arte.sigs.push({ card, sig });
            if (tr.arte.prontas % 6 === 0) pintarArte(tr, false);
          }
        };
        await Promise.all([fila(), fila(), fila(), fila(), fila(), fila()]);
        tr.arte.fim = true;
        pintarArte(tr, true);
      });
    }
    // A foto contra o SET INTEIRO (escolherPelaArte). Só com o set quase todo
    // aprendido: com metade das cartas, a que falta pode ser a da foto, e a
    // "mais parecida" seria outra. Devolve o que o `entregar` espera, ou null.
    function pelaArteDoSet(tr, fotos) {
      const a = tr && tr.arte;
      if (!a || !a.sigs || !fotos.length || a.sigs.length < 2 || a.prontas < a.total * 0.9) return null;
      const sims = a.sigs.map((x) => {
        let m = -1;
        for (const f of fotos) { const v = semelhanca(f, x.sig); if (v > m) m = v; }
        return m;
      });
      const e = escolherPelaArte(sims);
      if (!e) return null;
      const quais = e.empates.slice(0, 8);
      const achados = quais.map((k) => ({ card: a.sigs[k].card, game: tr.game, exato: true }));
      return {
        codigo: achados[0].card.number || "", achados, sim: e.sim, estado: "certo", forte: true, arte: true, negou: false,
        foto: { mudou: false, claro: e.claro, melhor: e.sim, notas: quais.map((k) => sims[k]) }
      };
    }
    // ── Seletor de set da trava ──────────────────────────────────────────────
    // O cadeado sem carta lida abre a lista de sets (do índice que a busca já
    // baixou): é como se trava um set do jogo que não imprime código, onde
    // não há "primeira carta lida" pra travar por ela.
    const folhaSets = $("[data-scan-sets]");
    const inSets = $("[data-scan-sets-input]");
    let setsNaTela = [];
    function pintarSets() {
      setsNaTela = filtrarSets(indice ? indice.sets : [], inSets.value, jogoFixo(), sessao);
      $("[data-scan-sets-lista]").innerHTML = setsNaTela.map((st, i) => `<button type="button" class="scan-set-op" data-scan-set-op="${i}">
          <strong>${escapeHtml(st.name)}</strong>
          <span>${escapeHtml(shared.dotJoin(shared.gameLabel(st.game), st.lang && st.lang !== "en" ? st.lang.toUpperCase() : "", st.n ? String(st.n) : ""))}</span>
        </button>`).join("");
      $("[data-scan-sets-vazio]").hidden = setsNaTela.length > 0;
    }
    function abrirSets() {
      fecharOutras(folhaSets);
      inSets.value = "";
      pintarSets();
      folhaSets.hidden = false;
      atualizarFundo();
      try { inSets.focus(); } catch (e) { /* teclado não abriu */ }
    }
    function fecharSets() { folhaSets.hidden = true; atualizarFundo(); }
    inSets.addEventListener("input", pintarSets);
    // ── Som por faixa de preço ───────────────────────────────────────────────
    // Configuração do APARELHO (localStorage, conveniência de quem usa; sem ela
    // vale o padrão): liga/desliga e as duas faixas, por moeda.
    const CHAVE_SOM = "tcg-scan-som-v1";
    const moedaAgora = () => (shared.getCurrency ? shared.getCurrency() : "") || "BRL";
    let som = (() => { let tx = null; try { tx = localStorage.getItem(CHAVE_SOM); } catch (e) { /* sem storage */ } return configSom(tx, moedaAgora()); })();
    const faixasAgora = () => som.faixas[moedaAgora()] || configSom(null, moedaAgora()).faixas[moedaAgora()];
    const btnSom = $("[data-scan-som]");
    const folhaSom = $("[data-scan-som-folha]");
    const inSomOn = $("[data-scan-som-on]"), inBaixo = $("[data-scan-som-baixo]"), inAlto = $("[data-scan-som-alto]");
    function salvarSom() { try { localStorage.setItem(CHAVE_SOM, JSON.stringify(som)); } catch (e) { /* sem storage: vale só nesta sessão */ } }
    function pintarSom() {
      const rot = `${t("scan.sound")}: ${t(som.on ? "scan.soundIsOn" : "scan.soundIsOff")}`;
      btnSom.innerHTML = som.on ? ICO.som : ICO.mudo;
      btnSom.setAttribute("aria-label", rot);
      btnSom.title = rot;
    }
    // Número no decimal do IDIOMA da interface (shared.moneyInput), como todo
    // campo de dinheiro do site — o mesmo que o shared.parseMoney lê de volta
    // no lerFaixas. Antes seguia a MOEDA (vírgula em reais, ponto no resto),
    // e quem usa o site em inglês com reais via "5,5" (2026-11-22). O `zero`
    // é porque a faixa de baixo pode ser 0.
    const numeroBr = (n) => (shared.moneyInput ? shared.moneyInput(n, 0, 1) : String(n));
    function abrirSom() {
      const [baixo, alto] = faixasAgora();
      const simbolo = shared.currencySymbol ? shared.currencySymbol() : "";
      inSomOn.checked = som.on;
      inBaixo.value = numeroBr(baixo);
      inAlto.value = numeroBr(alto);
      inBaixo.setAttribute("aria-label", `${t("scan.soundLow")} (${simbolo})`);
      inAlto.setAttribute("aria-label", `${t("scan.soundHigh")} (${simbolo})`);
      $("[data-scan-som-nota]").textContent = t("scan.soundNote", { moeda: simbolo });
      $("[data-scan-som-titulo]").textContent = simbolo ? `${t("scan.sound")} · ${simbolo}` : t("scan.sound");
      fecharOutras(folhaSom);
      folhaSom.hidden = false;
      atualizarFundo();
      contextoAudio(); // o toque que abriu o painel libera o áudio no Safari
    }
    // Fechar o painel devolve aos campos o que está valendo (um par inválido
    // digitado e abandonado não fica na tela fingindo que foi salvo).
    function fecharSom() {
      const [b, a] = faixasAgora();
      inBaixo.value = numeroBr(b);
      inAlto.value = numeroBr(a);
      marcarFaixas(true);
      folhaSom.hidden = true;
      atualizarFundo();
    }
    function marcarFaixas(ok) {
      [inBaixo, inAlto].forEach((el) => {
        el.closest(".scan-field").classList.toggle("is-erro", !ok);
        if (ok) el.removeAttribute("aria-invalid"); else el.setAttribute("aria-invalid", "true");
      });
    }
    // As duas faixas digitadas: número (vírgula ou ponto), a de baixo menor que
    // a de cima. Só salva o PAR que faz sentido, e não desfaz o que foi
    // digitado: quem sobe as duas (5/50 -> 100/1000) digita primeiro a de
    // baixo, que por um instante passa a de cima — desfazer ali apagava o
    // número que a pessoa acabou de escrever.
    function lerFaixas() {
      // Lê na régua do idioma (shared.parseMoney). A conta própria daqui tomava
      // toda vírgula por decimal: em inglês, a faixa "1,000" virava 1. Sem
      // dígito nenhum segue inválido (o parseMoney devolveria 0).
      const num = (el) => (/\d/.test(el.value) ? shared.parseMoney(el.value) : NaN);
      const baixo = num(inBaixo), alto = num(inAlto);
      const ok = Number.isFinite(baixo) && Number.isFinite(alto) && baixo >= 0 && baixo < alto;
      marcarFaixas(ok);
      if (ok) { som.faixas[moedaAgora()] = [baixo, alto]; salvarSom(); }
    }
    // Carta na wishlist: qualquer variante dela.
    function naWishlist(h) {
      try {
        const st = stores.wl[h.game] || (stores.wl[h.game] = shared.createWishlistStore(h.game));
        return st.hasCard ? !!st.hasCard(h.card.id) : !!st.has(h.card.id, shared.defaultVariant(h.card));
      } catch (e) { return false; }
    }
    // O sinal de uma carta: "wl" se está na wishlist, senão a faixa do preço.
    function sinalDe(h) {
      if (naWishlist(h)) return "wl";
      const v = precoDe(h.card);
      const [baixo, alto] = faixasAgora();
      return faixaDePreco(v ? v.value : 0, baixo, alto);
    }
    // Aviso de uma leitura: o som (se ligado) e a vibração da faixa.
    // Leitura em DÚVIDA (a foto não confirmou): o aviso próprio, no lugar do
    // da faixa de preço — "carta boa!" pra uma carta que talvez nem seja ela
    // é o pior aviso que o scanner pode dar.
    function avisar(h, duvida) {
      const sinal = duvida ? "duvida" : sinalDe(h);
      if (som.on) tocar(SONS[sinal]);
      shared.vibrar(VIBRA[sinal]);
    }
    // ── Lista da sessão ──────────────────────────────────────────────────────
    // Toda carta lida entra aqui (o "scanned cards" do ManaBox): a mesma carta
    // lida de novo soma uma cópia; a ambígua (mesmo código, e a foto sem folga
    // pra decidir) fica marcada pra conferir. A pessoa revisa, escolhe a
    // condição e a variante da sessão e adiciona tudo de uma vez. No aparelho
    // fica só o id de cada carta (nada da foto), por 24 h: fechar o scanner
    // sem querer não pode custar o booster inteiro.
    const CHAVE_LISTA = "tcg-scan-lista-v1";
    const folhaLista = $("[data-scan-lista]");
    const itensEl = $("[data-scan-itens]");
    const selCond = $("[data-scan-lista-cond]"), selVar = $("[data-scan-lista-var]");
    const btnListaAdd = $("[data-scan-lista-add]"), btnLimpar = $("[data-scan-lista-limpar]");
    let lista = [];
    let prefCond = shared.DEFAULT_CONDITION, prefVar = "padrao";
    let itemAtual = null;       // item da leitura mais recente: é ele que o "+N opções" corrige
    let editando = null;        // item aberto pelo "Conferir" da lista
    let voltarPraLista = false; // a folha de correção veio da lista: fechar volta pra ela
    const chaveItem = (game, card, variante) => `${game}|${card.id}|${variante}`;
    const pendentes = (it) => Math.max(0, it.qtd - it.adicionadas);
    const varianteDaSessao = (card) => varianteDe(shared.cardVariants(card), prefVar);
    function fmtPreco(v, casas) {
      const n = v.value.toLocaleString(shared.getLocale(), { minimumFractionDigits: casas, maximumFractionDigits: casas });
      return (v.currency === "BRL" ? "R$ " : v.currency === "USD" ? "US$ " : "€ ") + n;
    }
    function totalLista() {
      let total = 0, moeda = "";
      lista.forEach((it) => { const v = precoDe(it.card); if (v) { total += v.value * it.qtd; moeda = v.currency; } });
      return total > 0 ? { value: total, currency: moeda } : null;
    }
    function salvarLista() {
      try {
        localStorage.setItem(CHAVE_LISTA, JSON.stringify({
          t: Date.now(), cond: prefCond, v: prefVar,
          itens: lista.map((it) => ({ g: it.game, id: it.card.id, v: it.variante, q: it.qtd, a: it.adicionadas, c: it.conferir ? 1 : 0 }))
        }));
      } catch (e) { /* sem storage: a lista vale só nesta sessão */ }
    }
    function pintarBotaoLista() {
      const n = lista.reduce((soma, it) => soma + it.qtd, 0);
      const total = totalLista();
      btnLote.classList.toggle("is-vazio", !n);
      $("[data-scan-lote-n]").textContent = String(n);
      $("[data-scan-lote-t]").textContent = total ? fmtPreco(total, casasDoTotal(total.value)) : t("scan.list");
      if (!folhaLista.hidden) pintarLista();
    }
    // Soma `qtd` cópias de `h` na lista, na variante da sessão (junta com o
    // item igual que já existir).
    function somarItem(h, qtd, conferir, alternativas) {
      const variante = varianteDaSessao(h.card);
      const chave = chaveItem(h.game, h.card, variante);
      let it = lista.find((x) => x.chave === chave);
      if (it) {
        it.qtd += qtd;
        if (conferir) it.conferir = true;
        if (alternativas && alternativas.length > it.alternativas.length) it.alternativas = alternativas.slice(0, 12);
      } else {
        it = { chave, game: h.game, card: h.card, variante, qtd, adicionadas: 0, conferir: !!conferir, alternativas: (alternativas || [h]).slice(0, 12) };
        lista.unshift(it);
      }
      return it;
    }
    function registrar(achados, foto, duvida) {
      itemAtual = somarItem(achados[0], 1, !!duvida || (achados.length > 1 && !(foto && foto.claro)), achados);
      itemAtual.era = null;
      salvarLista();
      pintarBotaoLista();
    }
    // A pessoa disse qual era a carta (folha "+N opções" ou "Conferir"): move
    // `unidades` do item pra ela — UMA quando corrige a leitura mais recente
    // (as cópias lidas antes estavam certas), todas quando confere o item. O
    // que já foi pra coleção fica lá; a lista não desfaz o que foi gravado.
    function corrigirItem(it, h, unidades) {
      if (!it || !h) return it;
      if (it.card.id === h.card.id && it.game === h.game) { it.conferir = false; salvarLista(); pintarBotaoLista(); return it; }
      const mover = Math.min(pendentes(it), unidades);
      if (mover <= 0) return it;
      it.qtd -= mover;
      if (it.qtd <= 0) lista.splice(lista.indexOf(it), 1);
      const novo = somarItem(h, mover, false, it.alternativas);
      novo.conferir = false;
      novo.era = it.era || it; // lida de novo, a carta pode sair como a errada (ver ehDaUltima)
      salvarLista();
      pintarBotaoLista();
      return novo;
    }
    function pintarLista() {
      const n = lista.reduce((soma, it) => soma + it.qtd, 0);
      const total = totalLista();
      $("[data-scan-lista-resumo]").textContent = !n ? "" : total ? t("scan.listSummary", { n, valor: fmtPreco(total, 2) }) : t("scan.listSummaryNoValue", { n });
      $("[data-scan-lista-vazio]").hidden = n > 0;
      selCond.value = prefCond;
      selVar.value = prefVar;
      itensEl.innerHTML = lista.map((it, i) => {
        const v = precoDe(it.card);
        const preco = v ? fmtPreco({ value: v.value * it.qtd, currency: v.currency }, 2) : "";
        const ok = it.adicionadas ? `<span class="scan-item-ok">${ICO.ok}${escapeHtml(t("scan.inCollection", { n: it.adicionadas }))}</span>` : "";
        const conf = it.conferir ? `<button type="button" class="scan-item-conf" data-scan-conferir="${i}">${escapeHtml(t("scan.check"))}</button>` : "";
        const variante = shared.variantDisplayLabel ? shared.variantDisplayLabel(it.card, it.variante) : it.variante;
        return `<div class="scan-item${it.conferir ? " is-conferir" : ""}">
            <span class="scan-item-thumb">${miniatura(it)}</span>
            <span class="scan-item-txt">
              <span class="scan-item-nome">${escapeHtml(it.card.name)}</span>
              <span class="scan-item-sub">${escapeHtml(shared.dotJoin(it.card.set, it.card.number, variante))}</span>
              <span class="scan-item-linha">${preco ? `<span class="scan-item-preco">${escapeHtml(preco)}</span>` : ""}${ok}${conf}</span>
            </span>
            <span class="scan-item-qtd">
              <button type="button" data-scan-menos="${i}" aria-label="${escapeAttribute(t("scan.qtyMinus", { nome: it.card.name }))}">${ICO.menos}</button>
              <span>${it.qtd}</span>
              <button type="button" data-scan-mais="${i}" aria-label="${escapeAttribute(t("scan.qtyPlus", { nome: it.card.name }))}">${ICO.mais}</button>
            </span>
          </div>`;
      }).join("");
      const falta = lista.reduce((soma, it) => soma + pendentes(it), 0);
      btnListaAdd.disabled = !falta;
      btnListaAdd.textContent = falta || !n ? t("scan.listAdd", { n: falta }) : t("scan.listAllAdded");
      desarmarLimpar();
    }
    const folhas = () => [folha, folhaSom, folhaLista, folhaSets, folhaJogos];
    const atualizarFundo = () => {
      const tinha = !fundo.hidden;
      fundo.hidden = folhas().every((f) => f.hidden);
      if (tinha && fundo.hidden) aoVoltar(); // com a folha aberta o laço não olhava
    };
    const fecharOutras = (esta) => folhas().forEach((f) => { if (f !== esta) f.hidden = true; });
    function abrirLista() {
      fecharOutras(folhaLista);
      pintarLista();
      $("[data-scan-lista-col]").hidden = !(lote > 0);
      folhaLista.hidden = false;
      atualizarFundo();
    }
    function fecharLista() { folhaLista.hidden = true; atualizarFundo(); }
    // Tudo que ainda não foi pra coleção, com a condição da sessão.
    function adicionarLista() {
      let total = 0;
      lista.forEach((it) => {
        const q = pendentes(it);
        if (!q) return;
        const st = stores.col[it.game] || (stores.col[it.game] = shared.createCollectionStore(it.game));
        st.add(it.card.id, it.variante, prefCond, q);
        it.adicionadas += q;
        total += q;
      });
      if (!total) return;
      if (!funil.t1) funil.t1 = Math.max(1, Date.now() - funil.t0);
      lote += total;
      funil.add += total;
      shared.vibrar(20);
      salvarLista();
      pintarBotaoLista();
      pintarLista();
      pintarResultado();
      $("[data-scan-lista-col]").hidden = false;
    }
    // Limpar pede um segundo toque (3 s): a lista pode ser um booster inteiro.
    let limparArmado = false, tmLimpar = 0;
    function desarmarLimpar() {
      limparArmado = false;
      clearTimeout(tmLimpar);
      btnLimpar.classList.remove("is-confirma");
      btnLimpar.textContent = t("scan.listClear");
    }
    function limparLista() {
      if (!limparArmado) {
        limparArmado = true;
        btnLimpar.classList.add("is-confirma");
        btnLimpar.textContent = t("scan.listClearConfirm");
        tmLimpar = setTimeout(desarmarLimpar, 3000);
        return;
      }
      lista = [];
      itemAtual = null;
      salvarLista();
      pintarBotaoLista();
      pintarLista();
    }
    // A variante preferida vale pro que ainda não foi pra coleção: cada item
    // pendente muda de variante (e se junta a um igual); o que já foi fica.
    function mudarVariantePreferida(pref) {
      prefVar = pref;
      const antigos = lista.slice().reverse(); // do mais antigo pro mais novo: somarItem põe na frente
      lista = [];
      antigos.forEach((it) => {
        if (it.adicionadas) lista.unshift(Object.assign({}, it, { qtd: it.adicionadas }));
        const q = pendentes(it);
        if (q) somarItem({ card: it.card, game: it.game }, q, it.conferir, it.alternativas);
      });
      itemAtual = null;
      salvarLista();
      pintarBotaoLista();
      pintarLista();
    }
    // A lista de antes (até 24 h, com algo ainda por adicionar) volta ao abrir.
    async function restaurarLista() {
      let salvo = null;
      try { salvo = JSON.parse(localStorage.getItem(CHAVE_LISTA) || "null"); } catch (e) { salvo = null; }
      if (!salvo || !Array.isArray(salvo.itens) || !(Date.now() - salvo.t < 86400000)) return;
      if (!salvo.itens.some((x) => x.q > (x.a || 0))) return; // tudo já foi pra coleção: começa vazia
      if (shared.CARD_CONDITIONS && shared.CARD_CONDITIONS.indexOf(salvo.cond) >= 0) prefCond = salvo.cond;
      if (["padrao", "foil", "reverse"].indexOf(salvo.v) >= 0) prefVar = salvo.v;
      const porJogo = {};
      salvo.itens.forEach((x) => { (porJogo[x.g] = porJogo[x.g] || []).push(x.id); });
      let cat = null;
      try { cat = await shared.loadOwnedAcrossGames(porJogo); } catch (e) { return; }
      const porId = new Map(((cat && cat.cards) || []).map((c) => [c.id, c]));
      const restaurados = salvo.itens.map((x) => {
        const card = porId.get(x.id);
        if (!card) return null;
        const q = Math.max(1, Number(x.q) || 1);
        return { chave: chaveItem(x.g, card, x.v), game: x.g, card, variante: x.v, qtd: q, adicionadas: Math.min(q, Math.max(0, Number(x.a) || 0)), conferir: !!x.c, alternativas: [{ card, game: x.g }] };
      }).filter(Boolean);
      // O que foi lido enquanto a lista carregava fica na frente (é mais novo).
      lista = lista.concat(restaurados.filter((r) => !lista.some((x) => x.chave === r.chave)));
      pintarBotaoLista();
    }

    // ── Laço da leitura automática ───────────────────────────────────────────
    const btnAuto = $("[data-scan-auto]");
    const telaAmostra = document.createElement("canvas");
    telaAmostra.width = 192;
    telaAmostra.height = 264;
    const ctxAmostra = telaAmostra.getContext("2d", { willReadFrequently: true });
    let estAuto = { armado: true, parados: 0 };
    let amostraAnt = null;
    let escuras = 0; // amostras seguidas com pouca luz
    // O recorte da moldura agora: `q` (192×264), `g` (48×66, a das medidas), as medidas dela
    // contra a `ant` e a cena, que se compara com a da foto lida.
    function amostrar(rec, ant) {
      ctxAmostra.drawImage(video, rec.sx, rec.sy, rec.sw, rec.sh, 0, 0, 192, 264);
      const q = cinzaDe(ctxAmostra.getImageData(0, 0, 192, 264).data), g = reduz(q, 192, 264, 4);
      return { q, g, m: medirQuadro(g, 48, 66, ant), cena: cenaDe(q) };
    }
    let tmAuto = 0;
    let motorPronto = false;
    function pintarAuto() {
      const rot = `${t("scan.auto")}: ${t(autoLigado ? "scan.soundIsOn" : "scan.soundIsOff")}`;
      btnAuto.setAttribute("aria-pressed", autoLigado ? "true" : "false");
      btnAuto.setAttribute("aria-label", rot);
      btnAuto.title = rot;
    }
    // A ESPIADA: com a cena se mexendo, os dois laços olham também no meio do intervalo, só pra
    // achar a carta duas vezes. Quem tem pressa tira a de cima da pilha em meio segundo, e as
    // três ou quatro amostras nem sempre pegavam um bom pedaço das duas: com a espiada contam
    // nove pilhas a mais em cada cem.
    function espiar(st, rec) {
      if (vendoDuas(st, amostrar(rec).cena)) st.dupla = true;
    }
    // A CENA vigiada durante uma leitura, quando o laço está parado: conta os PULOS (a carta
    // da `foto`, uma amostra, saiu do quadro, trocou ou foi mexida depressa) com a régua dele.
    // A cada pulo a conta recomeça da cena nova. Inclinar devagar não é pulo, e o "talvez" do
    // laço fica pro fim da leitura. SAÍDAS são os pulos que andaram o bastante pra vir outra
    // cópia (ver mesmaCopia); os menores também ficam em "talvez": o reflexo que some no meio
    // da leitura contava mais uma em até 57 das 273 (2026-12-26). A lanterna idem, e a dica
    // de pouca luz manda acendê-la bem nessa hora (ver outraLuz). `dupla`: alguma saída foi de
    // uma pilha de iguais.
    function vigiarCena(rec, foto) {
      let a = foto, pulos = 0, saidas = 0, dupla = false, tm = 0, st = depoisDeLer(foto && foto.cena);
      const mede = (espia) => {
        let mexe = false;
        try {
          if (espia) espiar(st, rec);
          else {
            a = amostrar(rec, a && a.g);
            st = Date.now() < calmaAte ? { armado: false, lida: a.cena, talvez: true } : passoAuto(st, Object.assign(a.m, { cena: a.cena })).st;
            if (st.armado && !st.talvez) {
              // Pulo pequeno, mas sem carta no quadro: ela foi tirada, e a que vier é outra.
              const mesma = mesmaCopia(st) && temCarta(a.q, a.m.brilho);
              pulos += 1;
              if (!mesma) saidas += 1;
              dupla = dupla || !!st.dupla;
              st = { armado: false, lida: a.cena, base: st.base, talvez: mesma };
            }
            mexe = a.m.movimento >= AUTO.parada && podeSerDupla(st);
          }
        } catch (e) { /* o vídeo caiu: fica a última medida */ }
        tm = setTimeout(mede, espia || mexe ? AUTO.intervalo / 2 : AUTO.intervalo, mexe);
      };
      mede();
      return {
        pulos: () => pulos, saidas: () => saidas, dupla: () => dupla, talvez: () => !!st.talvez, mexendo: () => !!a && a.m.movimento > AUTO.parada, amostra: () => a, para: () => clearTimeout(tm),
        longe: (f) => (a && f ? diferenca(a.cena.g, f.cena.g, CENA_L, CENA_A) : NaN) // quanto a cena está diferente da daquela foto
      };
    }
    // As dicas ao vivo (pouca luz, reflexo) rodam com a leitura automática
    // DESLIGADA também (2026-11-01): antes o laço inteiro parava, e quem usa o
    // disparador — o caso de luz ruim, em que a pessoa mira com calma — ficava
    // sem aviso nenhum. Desligada, só não dispara.
    function tickAuto(espia) {
      tmAuto = 0;
      if (!wrap.isConnected) return;
      const pausado = !motorPronto || !stream || !video.videoWidth || ocupado || disparando
        || !fundo.hidden || document.hidden || Date.now() < calmaAte;
      let mexe = false;
      if (!pausado && espia) {
        try { espiar(estAuto, recorteDaGuia(video, wrap, guia)); } catch (e) { /* o vídeo ainda não tem quadro */ }
      } else if (!pausado) {
        try {
          const { q, g, m, cena } = amostrar(recorteDaGuia(video, wrap, guia), amostraAnt);
          amostraAnt = g;
          Object.assign(m, { cena, imagem: comImagem() });
          // Tem carta no quadro? Só quando a resposta muda alguma coisa: o disparo, com o laço
          // armado, ou a dica de pouca luz.
          if ((autoLigado && estAuto.armado) || (m.imagem && m.brilho < AUTO.brilho)) m.carta = temCarta(q, m.brilho);
          // No escuro a carta some do detector numa amostra ou noutra: "Pouca luz" espera meio
          // segundo seguido, senão pisca.
          let chaveDica = dicaDoQuadro(m);
          escuras = chaveDica === "scan.hint.dark" ? escuras + 1 : 0;
          if (escuras && escuras < 4) chaveDica = "";
          const escuro = !!escuras && !!chaveDica;
          // Sem lanterna (iPhone pela web), a dica não manda acendê-la.
          const dq = chaveDica ? t(escuro && btnTorch.hidden ? "scan.hint.darkNoTorch" : chaveDica) : "";
          sugerirLanterna(escuro);
          let r = null;
          // Na volta o vídeo demora a andar. A amostra idêntica não prova que a carta já lida
          // continua no lugar.
          if (autoLigado && !(m.movimento === 0 && !estAuto.armado && Date.now() < voltaAte)) {
            r = passoAuto(estAuto, m);
            // A cena mudou (carta trocada): a dica da leitura que falhou sai.
            if (!estAuto.armado && r.st.armado && dicaFalha) { dicaFalha = ""; if (!dq) pronto(); }
            estAuto = r.st;
            mexe = m.movimento >= AUTO.parada && podeSerDupla(estAuto);
            // A última carta lida está no lugar, parada: a próxima já é outra cópia.
            if (!estAuto.armado && !estAuto.vazia && estAuto.parados >= AUTO.quadros) voltaAte = 0;
          }
          if (dq !== dicaQuadro) { dicaQuadro = dq; pronto(); }
          if (r && r.disparar) lerAgora(true);
        } catch (e) { /* o vídeo ainda não tem quadro */ }
      }
      tmAuto = setTimeout(tickAuto, espia || mexe ? AUTO.intervalo / 2 : AUTO.intervalo, mexe);
    }
    // Jogos permitidos na busca: o escolhido no seletor, ou o que a carta diz.
    function jogosDaBusca(codigos) {
      if (trava) return [trava.game];
      if (jogoFixo()) return [jogoFixo()];
      const d = detectarJogo(ultimoTexto, codigos, sessao, ultimasOrigens, indice);
      return d.restritos.length ? d.jogos.filter((g) => d.pontos[g] >= 2) : [];
    }
    // O índice de sets do catálogo (indiceDeSets), resolvido: null até os
    // manifests chegarem — e a leitura espera por ele (ver ler).
    let indice = null;
    indiceDeSets().then((m) => { indice = m; });
    selJogo.addEventListener("change", () => {
      selJogo.classList.toggle("is-auto", !selJogo.value);
      if (porImagem) { guardarJogo(); prepararImagem(); return; }
      if (codigoAtual && !ocupado) buscarManual(codigoAtual);
    });

    // ── Motor da imagem nesta sessão ─────────────────────────────────────────
    // Ele procura dentro de UM jogo: acerta mais e baixa menos (o índice de todos são
    // 15 MB a mais). Então aqui o jogo se escolhe antes, e o "Automático" sai da lista.
    // Vale, nesta ordem: o set travado, o jogo da página, o último escaneado; sem
    // nenhum, a folha de jogos abre sozinha.
    const CHAVE_IMG_JOGO = "tcg-scan-jogo-v1";
    let porImagem = imagemLigada();
    let semIndice = "";      // jogo que ainda não tem carta no índice: lê pelo código
    let imgJogo = null;      // o jogo pronto ou baixando ("" = todos)
    let imgPronto = null;    // Promise: true quando dá pra ler por imagem
    let porqueImagem = false; // o resultado na tela veio do motor da imagem
    const folhaJogos = $("[data-scan-jogos]");
    const jogoDaImagem = () => (trava ? trava.game : selJogo.value === "*" ? "" : selJogo.value || null);
    function pintarOpcoesJogo() {
      const vazia = selJogo.querySelector('option[value=""]'), todos = selJogo.querySelector('option[value="*"]');
      vazia.textContent = t(porImagem ? "scan.img.choose" : "scan.gameAuto");
      vazia.hidden = porImagem;
      if (porImagem && !todos) selJogo.add(new Option(t("scan.img.all"), "*"));
      if (!porImagem && todos) { if (selJogo.value === "*") selJogo.value = ""; todos.remove(); }
      selJogo.classList.toggle("is-auto", !selJogo.value);
      $("[data-scan-privacidade]").textContent = t(porImagem ? "scan.img.privacy" : "scan.privacy");
    }
    function guardarJogo() { try { localStorage.setItem(CHAVE_IMG_JOGO, selJogo.value); } catch (e) { /* vale nesta sessão */ } }
    function jogoInicial() {
      let ultimo = "";
      try { ultimo = localStorage.getItem(CHAVE_IMG_JOGO) || ""; } catch (e) { /* sem storage */ }
      // Nas páginas de todos os jogos a "sessão" não é um jogo, e aí vale o último.
      return [sessao, ultimo].find((v) => v === "*" || shared.GAME_SLUGS.includes(v)) || "";
    }
    // Os jogos da coleção primeiro, do que tem mais cartas pro que tem menos.
    function abrirJogos() {
      const qtd = (g) => { try { return shared.createCollectionStore(g).totalQuantity(); } catch (e) { return 0; } };
      const jogos = shared.GAME_SLUGS.map((g, i) => ({ g, i, n: qtd(g) })).sort((a, b) => b.n - a.n || a.i - b.i);
      $("[data-scan-jogos-lista]").innerHTML = jogos.map((j) => `<button type="button" class="scan-set-op" data-scan-jogo-op="${escapeAttribute(j.g)}"><strong>${escapeHtml(shared.gameLabel(j.g))}</strong></button>`).join("")
        + `<button type="button" class="scan-set-op" data-scan-jogo-op="*"><strong>${escapeHtml(t("scan.img.all"))}</strong><span>${escapeHtml(t("scan.img.allHint"))}</span></button>`;
      fecharOutras(folhaJogos);
      folhaJogos.hidden = false;
      atualizarFundo();
    }
    // Fechar sem escolher larga a foto que esperava pelo jogo: ela não pode aparecer
    // lida minutos depois, no meio de outra coisa.
    function fecharJogos() { folhaJogos.hidden = true; fotoEsperando = null; atualizarFundo(); }
    function escolherJogo(v) {
      const foto = fotoEsperando;
      fecharJogos();
      selJogo.value = v;
      selJogo.classList.toggle("is-auto", !selJogo.value);
      guardarJogo();
      prepararImagem();
      if (foto) foto();
    }
    let fotoEsperando = null; // foto da galeria escolhida antes do jogo
    // Idioma que ganha o empate entre versões (idiomaNaFrente).
    const CHAVE_IMG_LANG = "tcg-scan-lang-v1";
    let idiomaPref = "";
    try { idiomaPref = localStorage.getItem(CHAVE_IMG_LANG) || ""; } catch (e) { /* sem storage */ }
    idiomaPref = idiomaPref || (/^pt/i.test(shared.getLocale()) ? "pt" : "en");
    function lembrarIdioma(card) {
      idiomaPref = card.language || "en";
      try { localStorage.setItem(CHAVE_IMG_LANG, idiomaPref); } catch (e) { /* vale nesta sessão */ }
    }
    // O leitor de código, que é o de quem não usa o motor da imagem e a reserva dele.
    function ligarOcr() {
      return obterWorker(progresso).then(() => { prontoPraLer(); }).catch(() => dizer(t("scan.error")));
    }
    function prontoPraLer() {
      motorPronto = true;
      // Sem câmera (só a galeria), o "Preparando o leitor…" ficava na tela pra
      // sempre: quem tira a dica de progresso é o pronto(), que só rodava
      // com câmera.
      if (!ocupado) { if (stream) pronto(); else if (funil.cam) dizer(""); }
      if (!tmAuto) tickAuto();
    }
    // Baixa e abre o que o jogo escolhido precisa. Devolve a Promise de "dá pra ler
    // por imagem": false = jogo sem índice ou motor que não abriu, e a leitura segue
    // pelo código.
    function prepararImagem() {
      const jogo = jogoDaImagem();
      if (jogo === null) { motorPronto = false; dizer(t("scan.img.pick")); return Promise.resolve(false); }
      if (imgPronto && imgJogo === jogo) return imgPronto;
      imgJogo = jogo;
      semIndice = "";
      motorPronto = false;
      if (!ocupado) dizer(t("scan.img.opening"));
      // Vindo do aparelho termina num instante: o texto de download só aparece depois de
      // 0,7 s, com o último número que chegou (a rede pode ter empacado antes disso).
      let ultimo = null, mostrar = false;
      const progImg = (p) => {
        ultimo = p;
        if (!mostrar || !p || imgJogo !== jogo || motorPronto || !comImagem() || !wrap.isConnected) return;
        const pct = Math.floor((p.feito / p.total) * 100);
        const msg = pct >= 100 ? t("scan.img.opening") : t("scan.img.loading", { pct, mb: Math.round(p.total / 1e6) });
        if (ocupado) aviso(msg); else dizer(msg);
      };
      setTimeout(() => { mostrar = true; progImg(ultimo); }, 700);
      let pedido;
      try { pedido = motorDaImagem().pede({ op: "prepara", jogo }, progImg); } catch (e) { pedido = Promise.reject(e); }
      const este = imgPronto = pedido.then((r) => {
        if (imgPronto !== este || !wrap.isConnected) return false;
        if (r.cartas) { prontoPraLer(); return true; }
        semIndice = jogo;
        return ligarOcr().then(() => false);
      }, (e) => {
        if (imgPronto !== este || !wrap.isConnected) return false;
        return desistirDaImagem(e).then(() => false);
      });
      return este;
    }
    // O motor não abriu (aparelho sem suporte, rede que caiu) ou quebrou no meio: a
    // sessão segue no leitor de código, e o rastreio de erros fica sabendo por quê.
    function desistirDaImagem(e) {
      porImagem = false;
      imgPronto = null;
      motorPronto = false;
      if (window.__sleevuErroPoe) window.__sleevuErroPoe({ k: "promise", m: `scanner por imagem: ${(e && e.message) || e}` });
      pintarOpcoesJogo();
      if (!folhaJogos.hidden) fecharJogos();
      if (trava) aprenderSet(trava); // o leitor de código confere pela arte do set
      return ligarOcr().then(() => { if (wrap.isConnected && !ocupado && motorPronto) dizer(t("scan.img.fallback")); });
    }
    // Enquanto falta o jogo ou o motor não abriu, é isso que a dica diz: a câmera fica
    // pronta antes, e o "ponha a carta na moldura" dela prometia uma leitura que não vinha.
    const dicaDaImagem = () => (!porImagem || motorPronto ? "" : t(jogoDaImagem() === null ? "scan.img.pick" : "scan.img.opening"));
    const comImagem = () => porImagem && !(semIndice && semIndice === jogoDaImagem());
    // Uma leitura pela imagem. null = não deu (jogo sem índice, motor fora do ar): quem
    // chamou segue pelo código.
    // A EDIÇÃO (2026-12-25): a rede reconhece a arte, e a inglesa, a japonesa e a
    // reimpressão têm a mesma. O worker compara a foto com a imagem oficial de cada uma
    // (src/scan-edicao.js); aqui só se buscam as cartas e os endereços. Devolve { diz,
    // cartas, … }, ou null quando não havia o que conferir ou não deu (rede, prazo), e aí
    // vale a leitura como ela veio.
    async function conferirDePerto(r, cartas, tr) {
      const motor = motorDaImagem(), chave = (h) => `${h.game}:${h.card.id}`, tem = new Map(cartas.map((h) => [chave(h), h]));
      let acabou = false;
      const compara = async (mais) => {
        const quais = await motor.pede(Object.assign({ op: "irmas", n: r.n }, mais));
        const faltam = quais.filter((q) => !tem.has(`${q.jogo}:${q.id}`));
        if (faltam.length && !acabou) (await cartasDoMotor(faltam)).forEach((h) => tem.set(chave(h), h));
        const hs = quais.map((q) => tem.get(`${q.jogo}:${q.id}`)).filter((h) => h && (!tr || chaveSet(h) === tr.chave));
        if (!hs.length || acabou) return null;
        const p = await motor.pede({ op: "perto", n: r.n, livre: !!mais, cartas: hs.map((h) => ({ jogo: h.game, id: h.card.id, nome: h.card.name || "", set: h.card.set || "", setId: h.card.setId || "", numero: h.card.number || "", urls: urlsDaEdicao(h.card, h.game), emprestada: imagemEmprestada(h.card) })) });
        if (p && p.alinhou) r.contorno = true; // a imagem oficial encaixou: é carta, mesmo com a borda sumida na mesa
        return p && Object.assign(p, { todas: hs, cartas: p.ordem.map((o) => Object.assign({}, hs[o.i], { mesma: true, empate: o.empate })) });
      };
      const faz = async () => {
        let p = await compara();
        // Mais uma ou duas voltas quando a certa pode ter ficado de fora: o texto não bateu
        // com nenhuma (entram as outras primeiras da leitura), ou a escolhida é de outra
        // arte que a 1ª (faltam as edições dela).
        for (let volta = 0; p && p.cartas.length && p.diz !== "carta" && volta < 2; volta++) {
          const tudo = p.nenhuma && !volta;
          if (!tudo && !p.outra) break;
          const q = await compara(tudo ? { tudo: true } : { de: { jogo: p.cartas[0].game, id: p.cartas[0].card.id } });
          if (!q || q.diz === "carta" || !q.cartas.length) break;
          p = q;
          if (!tudo) break;
        }
        if (!p || p.diz === "fica") return null;
        if (p.diz === "carta") {
          const de = r.achados.slice(0, 6), faltam = de.filter((q) => !tem.has(`${q.jogo}:${q.id}`));
          if (faltam.length) (await cartasDoMotor(faltam)).forEach((h) => tem.set(chave(h), h));
          p.cartas = de.map((q) => tem.get(`${q.jogo}:${q.id}`)).filter((h) => h && (!tr || chaveSet(h) === tr.chave));
        }
        return p.cartas.length ? p : null;
      };
      try { return await Promise.race([faz(), new Promise((ok) => setTimeout(() => { acabou = true; ok(null); }, PRAZO_PERTO))]); }
      catch (e) { return null; } // o worker caiu no meio: a próxima leitura abre outro
    }
    // LER O NÚMERO (2026-12-25): quando só ele separa as edições que sobraram, o pedaço da
    // carta em que ele fica volta pro worker na resolução da câmera. Sem resposta a tempo,
    // ou sem certeza, vale o que a comparação já tinha dito.
    async function lerNumero(p, fonte, q, n) {
      // Lendo direto do vídeo (reserva de quem não conseguiu congelar o quadro), ele já andou.
      if (!p || !p.ler || fonte === video) return p;
      const ps = p.ler.pedacos.map((b) => pedacoDoQuadro(fonte, q.de, b));
      if (ps.some((x) => !x)) return p;
      funil.numero += 1;
      aviso(t("scan.img.number"));
      const t0 = performance.now();
      const l = await Promise.race([
        motorDaImagem().pede({ op: "numero", n, qual: p.ler.qual, pedacos: ps }, null, ps.map((x) => x.rgba)).catch(() => null),
        new Promise((ok) => setTimeout(() => ok(null), PRAZO_NUMERO[p.diz]))
      ]);
      const r = comNumero(p, l);
      if (r.diz === "certo" && l && l.lido) funil.numeroOk += 1;
      if (l) l.espera = performance.now() - t0;
      return r;
    }
    // Um olhar: a leitura do motor em um quadro e, havendo o que conferir, a comparação de
    // perto. { r, res, … }: o que o motor disse e o que vai pra tela. null = o motor caiu.
    // `tr`, `so`: o set travado e os ids dele. `antes`: o olhar que ficou em dúvida, se
    // este não é o 1º; o aviso pra inclinar a carta fica na tela até ela ser reconhecida.
    async function olhar(fonte, rec, auto, tr, so, antes) {
      const t0 = performance.now(), q = quadroDaImagem(fonte, rec), quadro = performance.now() - t0;
      let r;
      try {
        r = await motorDaImagem().pede({ op: "le", auto, jogo: imgJogo, rgba: q.rgba, w: q.w, h: q.h, guia: q.guia, so, antes: antes ? antes.r.n : 0 }, null, [q.rgba]);
      } catch (e) {
        await desistirDaImagem(e);
        return null;
      }
      funil.img += 1;
      funil.imgMs += r.ms.total;
      // Sozinho, o laço não mostra palpite de quadro sem carta. No toque a pessoa pediu
      // a leitura: vão as mais parecidas, marcadas como dúvida. Sem o contorno de uma carta
      // no quadro (ver contorno, no worker), sozinho ele só mostra a certeza que a imagem
      // oficial provar: mesa e mão também saem parecidas com alguma carta.
      const nada = auto && (r.estado === "nada" || (!r.contorno && !repete && !volta && r.estado !== "certo"));
      let t1 = performance.now();
      let doMotor = nada ? [] : await cartasDoMotor(quaisDaImagem(r));
      // Set travado cuja lista não baixou: o motor procurou no jogo inteiro, e aqui sai
      // o que é de outro set (a mesma arte em outro idioma, a reimpressão).
      if (tr) doMotor = doMotor.filter((h) => chaveSet(h) === tr.chave);
      const cartas = performance.now() - t1;
      // Relida, a carta que já está na tela vale mesmo sem contorno.
      const aMesma = (repete || volta) && doMotor.some(ehDaUltima), semCarta = () => auto && !r.contorno && !aMesma;
      if (semCarta() && r.estado !== "certo") doMotor = [];
      // A leitura quieta achou o que mostrar: outra carta, ou uma que o laço não tinha visto.
      if (quieta && r.contorno && !aMesma && (doMotor.length || !repete)) quieta();
      // O nome já aparece no cartão enquanto a edição é conferida. O resultado entra uma
      // vez só, no fim: trocar a carta depois de mostrada confundiria, e um "+ Coleção"
      // rápido gravaria a errada.
      let perto = null;
      // Sem dúvida na tela, a mesma carta não tem mais o que conferir.
      if (doMotor.length && r.n && !(quieta && aMesma && !emDuvida)) {
        if (r.estado === "certo") { nomeNoLendo(doMotor); aviso(t("scan.img.edition")); } else if (!antes) aviso(t("scan.img.closer"));
        t1 = performance.now();
        perto = await conferirDePerto(r, doMotor, tr);
        if (perto) perto.espera = performance.now() - t1;
        perto = await lerNumero(perto, fonte, q, r.n);
      }
      if (semCarta()) { perto = null; doMotor = []; }
      return { r, res: resultadoDaImagem(r, perto ? perto.cartas : doMotor, idiomaPref, perto), perto, quadro, cartas, caixa: r.contorno ? caixaDoMotor(r.quad, q.de, rec) : null, ms: performance.now() - t0, pulos: 0, antes: 0, posto: 1 };
    }
    // Enquanto não se sabe qual é a CARTA, a câmera olha de novo (ver DE_NOVO), e fica o
    // melhor olhar. O "nada" também tenta: quem segue o aviso e afasta o reflexo devagar
    // não faz a cena nova que o laço automático espera pra ler outra vez.
    async function olharDeNovo(o, fonte, rec, auto, tr, so, cena, dg) {
      const jogo = imgJogo, desde = performance.now(), ha = () => performance.now() - desde;
      // Fechou, trocou de jogo ou de set, abriu uma folha: a pessoa está em outra coisa.
      const segue = () => wrap.isConnected && !!stream && !document.hidden && fundo.hidden && porImagem && imgJogo === jogo && trava === tr;
      const tela = fonte === video ? document.createElement("canvas") : fonte; // a foto do 1º olhar já serviu
      const olhares = [o];
      let cedo = DE_NOVO.parado, foto = captura && captura.amostra, hora;
      while (o.res.estado !== "certo" && segue()) {
        const m = captura && captura.quadros[captura.escolhido], escuro = !!m && dicaDoQuadro(m) === "scan.hint.dark";
        nomeNoLendo([]);
        aviso(t(!escuro ? "scan.img.again" : btnTorch.hidden ? "scan.hint.darkNoTorch" : "scan.hint.dark"));
        while ((hora = horaDeOlhar(ha(), cedo, cena.mexendo(), cena.longe(foto))) === "espera" && segue()) await proximoQuadro(60);
        if (hora === "chega" || !segue()) break;
        cedo = ha() + DE_NOVO.parado;
        // Um pulo no meio da rajada conta contra os dois lados: pode ser outra carta na foto,
        // e pode ser outra depois dela.
        const antes = cena.saidas(), cap = await rajada(rec, RAJADA.auto, tela), pulos = cena.pulos();
        const n = cap && segue() ? await olhar(tela, rec, auto, tr, so, o) : null;
        if (!n) break;
        foto = cap.amostra;
        Object.assign(n, { pulos, antes });
        olhares.push(n);
        const um = n.res.achados[0];
        if (um && !mesmaCarta(o, n)) n.posto = await motorDaImagem().pede({ op: "posto", antes: o.r.n, jogo: um.game, carta: um.card.id }).catch(() => 1);
        // Certa, e de outra carta: a pessoa já passou pra próxima, e o laço lê essa.
        if (n.res.estado === "certo" && !mesmaCarta(o, n)) break;
        if (!olharMelhor(o, n)) continue;
        o = n;
        captura = cap;
        if (dg) { dg.quadros = cap.quadros; dg.escolhido = cap.escolhido; dg.recorte = copiaDiag(tela, rec.sx, rec.sy, rec.sw, rec.sh, 240); }
      }
      if (fonte === video) tela.width = tela.height = 0;
      if (olhares.length > 1) {
        funil.denovo += 1;
        if (o.res.estado === "certo") funil.denovoOk += 1;
        o.res.inclinou = true;
        o.olhares = olhares.map((x) => ({ estado: x.res.estado, nota: x.r.nota, folga: x.r.folga, ms: x.ms, pulos: x.pulos, posto: x.posto }));
      }
      return o;
    }
    async function lerPelaImagem(fonte, rec, auto, dg) {
      const cena = rec.galeria || !stream ? null : vigiarCena(rec, captura && captura.amostra);
      try {
        const abrindo = !motorPronto;
        if (abrindo) aviso(t("scan.img.opening"));
        // Trocar de jogo com a leitura esperando o download aposenta aquela espera: vale a
        // do jogo novo, não o leitor de código.
        let espera, deu;
        do { espera = prepararImagem(); deu = await espera; } while (!deu && porImagem && wrap.isConnected && imgPronto && espera !== imgPronto && jogoDaImagem() !== null);
        if (!deu) return null;
        if (abrindo) disparo = performance.now(); // baixar o índice não é tempo de leitura
        aviso(t("scan.status.reading"));
        const tr = trava, cartas = tr ? await tr.cartas : null, so = cartas ? cartas.map((c) => c.id) : null;
        let o = await olhar(fonte, rec, auto, tr, so);
        if (!o) return null;
        if (cena) {
          // Sozinho, sem carta no quadro ou relendo a mesma, não há por que pedir pra inclinar.
          if (!quieta && !(auto && !o.r.contorno)) o = await olharDeNovo(o, fonte, rec, auto, tr, so, cena, dg);
          // O laço segue da cena deste momento, e não da de antes da leitura, senão leria a
          // mesma carta outra vez. A releitura que não reconheceu nada, com o contorno ali, não
          // é quadro vazio: a carta já lida continua no lugar.
          const foto = captura && captura.amostra, agora = cena.amostra(), vazia = !o.res.achados.length && !(repete && o.r.contorno);
          const saiu = cena.saidas() !== o.antes && (cena.dupla() ? "dupla" : "saiu");
          estAuto = depoisDeLer(foto && foto.cena, agora && agora.cena, saiu, vazia, cena.talvez(), o.caixa);
          amostraAnt = agora && agora.g;
        }
        if (dg) dg.imagem = Object.assign({}, o.r, { jogo: imgJogo, quadro: o.quadro, cartas: o.cartas, achados: o.r.achados.slice(0, 6), perto: o.perto, olhares: o.olhares });
        return o.res;
      } finally { if (cena) cena.para(); }
    }

    // ── Captura e diagnóstico ────────────────────────────────────────────────
    // O jogo que já se sabe antes de ler (trava, seletor, página): decide a
    // faixa onde o código mora — o topo no Gundam, o rodapé nos outros.
    const jogoSabido = () => (trava ? trava.game : (jogoFixo() || sessao));
    let poi = "";            // ponto de foco/luz pedido à câmera ("x,y" do quadro), pro relatório
    let disparando = false;  // a rajada do disparo está colhendo quadros
    let disparo = 0;         // quando a leitura em curso começou (ver `leMs`)
    let captura = null;      // a rajada da leitura em curso: { quadros, escolhido, amostra, ruim }
    // FOCO E LUZ NA FAIXA DO CÓDIGO (2026-11-01), onde o Android/Chrome deixa
    // pedir (pointsOfInterest, coordenadas 0-1 do quadro). Sem isso a câmera
    // mede a luz da cena inteira: a carta clara na mesa escura sai estourada,
    // e a faixa escura do código do DBFW (cinza-claro miúdo sobre azul-
    // marinho) sai escura demais. O iPhone não tem a API e segue como estava.
    async function focarNoCodigo() {
      try {
        const tr = stream && stream.getVideoTracks()[0];
        const sup = navigator.mediaDevices.getSupportedConstraints ? navigator.mediaDevices.getSupportedConstraints() : {};
        if (!tr || !sup.pointsOfInterest || !video.videoWidth) return;
        const rec = recorteDaGuia(video, wrap, guia);
        const x = (rec.sx + rec.sw / 2) / video.videoWidth;
        const y = (rec.sy + rec.sh * (jogoSabido() === "gundam" ? RODAPE / 2 : 1 - RODAPE / 2)) / video.videoHeight;
        await tr.applyConstraints({ advanced: [{ pointsOfInterest: [{ x, y }] }] });
        poi = `${x.toFixed(2)},${y.toFixed(2)}`;
      } catch (e) { poi = ""; }
    }
    // No escuro, o raio da lanterna ganha o anel de sugestão (o mesmo do
    // cadeado) — só com a lanterna apagada e num aparelho que tem uma.
    function sugerirLanterna(escuro) {
      btnTorch.classList.toggle("is-sugere", escuro && !btnTorch.hidden && btnTorch.getAttribute("aria-pressed") !== "true");
    }
    // MELHOR DE N QUADROS (2026-11-01). O disparo congelava UM quadro, o do
    // instante do toque — justo o que sai tremido (o dedo empurra o celular),
    // e no escuro a câmera alonga a exposição e qualquer tremor vira borrão.
    // Agora o disparo colhe uma rajada curta (4 quadros no toque; 3 na leitura
    // automática, que já esperou a carta parar), com 90 ms ou mais entre eles,
    // e fica com o mais NÍTIDO na faixa do código. Só UM quadro inteiro vive
    // na memória: o canvas é redesenhado quando chega um mais nítido. Custa
    // ~0,3 s antes do OCR, que leva 1-3 s.
    const RAJADA = { toque: 4, auto: 3, intervalo: 90 };
    // Espera um quadro NOVO do vídeo, pelo menos `ms` depois (requestVideo-
    // FrameCallback onde há; senão, só o tempo). Com teto: vídeo parado (aba
    // escondida, câmera caiu) não trava a leitura.
    function proximoQuadro(ms) {
      return new Promise((ok) => {
        const t0 = performance.now();
        if (!video.requestVideoFrameCallback) { setTimeout(ok, ms); return; }
        const teto = setTimeout(ok, ms * 4);
        const novo = () => {
          if (performance.now() - t0 < ms) { video.requestVideoFrameCallback(novo); return; }
          clearTimeout(teto);
          ok();
        };
        video.requestVideoFrameCallback(novo);
      });
    }
    // `tela`: o canvas de uma rajada anterior, pra não ter dois quadros inteiros vivos.
    async function rajada(rec, n, tela) {
      const c = tela || document.createElement("canvas");
      if (c.width !== video.videoWidth || c.height !== video.videoHeight) {
        c.width = video.videoWidth;
        c.height = video.videoHeight;
      }
      const ctx = c.getContext("2d");
      // A nitidez é medida na faixa do código reduzida a até 480 px (reduzir
      // também tira parte do ruído do escuro, que inflaria o laplaciano); a
      // luz e o reflexo, na carta inteira, como na dica ao vivo.
      const fw = Math.max(8, Math.min(480, Math.round(rec.sw)));
      const fh = Math.max(8, Math.round((rec.sh * RODAPE * fw) / rec.sw));
      // Pro motor da imagem o que importa é a arte: a faixa medida é a do meio.
      const fy = rec.sy + (comImagem() ? rec.sh * 0.35 : jogoSabido() === "gundam" ? 0 : rec.sh * (1 - RODAPE));
      const faixa = document.createElement("canvas");
      faixa.width = fw;
      faixa.height = fh;
      const cf = faixa.getContext("2d", { willReadFrequently: true });
      const quadros = [];
      let escolhido = -1, amostra = null;
      for (let k = 0; k < n; k++) {
        if (k) await proximoQuadro(RAJADA.intervalo);
        if (!stream || !video.videoWidth) break;
        cf.drawImage(video, rec.sx, fy, rec.sw, rec.sh * RODAPE, 0, 0, fw, fh);
        const a = amostrar(rec), m = a.m;
        m.nitidez = nitidez(cinzaDe(cf.getImageData(0, 0, fw, fh).data), fw, fh);
        quadros.push(m);
        if (escolhido < 0 || m.nitidez > quadros[escolhido].nitidez) {
          escolhido = k;
          ctx.drawImage(video, 0, 0);
          amostra = a;
        }
      }
      if (escolhido < 0) { c.width = c.height = 0; return null; }
      amostra.cena.caixa = cartaNaCena(amostra.q, amostra.m.brilho);
      return { canvas: c, quadros, escolhido, amostra, ruim: !!dicaDoQuadro(quadros[escolhido]) };
    }

    // DIAGNÓSTICO (2026-11-01). Em campo, com cartas de DBFW e Pokémon, o
    // scanner errou e a suspeita era a luz — mas nada dizia em que etapa: o
    // OCR não leu, leu errado, leu e o catálogo não casou, ou casou a versão
    // errada. Segurar o disparador (ou abrir com ?scandiag=1; =0 desliga)
    // liga um modo que guarda, da ÚLTIMA leitura, a foto escolhida, a nitidez
    // da rajada, cada recorte já tratado que foi pro OCR, o texto lido, o jogo
    // e a busca; o botão "Diagnóstico" no canto da moldura abre a folha com
    // tudo e um "Copiar relatório" (só o texto). Fica SÓ na memória, troca a
    // cada leitura e morre ao fechar: a foto continua sem sair do aparelho.
    const CHAVE_DIAG = "tcg-scan-diag-v1";
    let diagLigado = false;
    try {
      const q = /[?&]scandiag=([01])\b/.exec(location.search);
      diagLigado = q ? q[1] === "1" : localStorage.getItem(CHAVE_DIAG) === "1";
      if (q) localStorage.setItem(CHAVE_DIAG, q[1]);
    } catch (e) { /* sem storage: vale o que o endereço disse */ }
    let diagAtual = null; // relatório da última leitura, com as miniaturas dos recortes
    let tmDiagAviso = 0;
    const btnDiag = $("[data-scan-diag-abrir]");
    const caixaDiag = $("[data-scan-diag]");
    btnDiag.hidden = !diagLigado;
    function alternarDiag() {
      diagLigado = !diagLigado;
      try { localStorage.setItem(CHAVE_DIAG, diagLigado ? "1" : "0"); } catch (e) { /* vale só nesta sessão */ }
      if (!diagLigado) diagAtual = null;
      btnDiag.hidden = !diagLigado;
      shared.vibrar(diagLigado ? [20, 40, 20] : 20);
      dizer(t(diagLigado ? "scan.diag.on" : "scan.diag.off"));
      clearTimeout(tmDiagAviso);
      tmDiagAviso = setTimeout(() => { if (!ocupado) pronto(); }, 4000);
    }
    // Cópia reduzida de um retângulo de `fonte` pro relatório: o recorte que
    // foi pro OCR tem até 1800 px, e a folha só precisa mostrar.
    function copiaDiag(fonte, sx, sy, sw, sh, largura) {
      const k = Math.min(1, largura / sw);
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(sw * k));
      c.height = Math.max(1, Math.round(sh * k));
      c.getContext("2d").drawImage(fonte, sx, sy, sw, sh, 0, 0, c.width, c.height);
      return c;
    }
    function pintarDiag() {
      caixaDiag.hidden = !diagLigado;
      if (!diagLigado) return;
      $("[data-scan-diag-txt]").textContent = diagAtual ? relatorio(diagAtual) : t("scan.diag.empty");
      const copiar = $("[data-scan-diag-copiar]");
      copiar.textContent = t("scan.diag.copy");
      copiar.hidden = !diagAtual;
      const imgs = $("[data-scan-diag-imgs]");
      imgs.textContent = "";
      if (!diagAtual) return;
      [{ c: diagAtual.recorte, nome: "foto" }]
        .concat(diagAtual.passos.map((p, i) => ({ c: p.img, nome: `#${i + 1} ${p.nome}` })))
        .forEach((f) => {
          if (!f.c) return;
          const fig = document.createElement("figure");
          const cap = document.createElement("figcaption");
          cap.textContent = f.nome;
          fig.appendChild(f.c);
          fig.appendChild(cap);
          imgs.appendChild(fig);
        });
    }
    // Copia só o TEXTO. Sem a API da área de transferência (http, webview
    // antiga), seleciona o relatório pra pessoa copiar à mão.
    function copiarDiag(btn) {
      const txt = relatorio(diagAtual);
      if (!txt) return;
      const seleciona = () => { try { window.getSelection().selectAllChildren($("[data-scan-diag-txt]")); } catch (e) { /* fica à vista */ } };
      try { navigator.clipboard.writeText(txt).then(() => { btn.textContent = t("scan.diag.copied"); }, seleciona); }
      catch (e) { seleciona(); }
    }

    // Moldura: 86 % da largura (teto de 440 px), limitada pela altura que sobra
    // entre a barra de cima e a área do resultado + disparador. Em JS porque
    // width + aspect-ratio + max-height não fecham em CSS puro.
    let fimDaMoldura = 0;
    function posicionaGuia() {
      const W = wrap.clientWidth, H = wrap.clientHeight;
      const y = topo.getBoundingClientRect().bottom + 12;
      const { w, h } = medidaDaGuia(W, H, y, parseFloat(getComputedStyle(resCard).bottom) || 126);
      fimDaMoldura = y + h;
      guia.style.width = `${Math.round(w)}px`;
      guia.style.height = `${Math.round(h)}px`;
      guia.style.top = `${Math.round(y)}px`;
      btnDiag.style.top = `${Math.round(y + 8)}px`;
      btnDiag.style.left = `${Math.round((W - w) / 2 + 8)}px`;
      posicionaDica();
    }
    // A moldura não muda de tamanho quando o cartão aparece; quem cede é a dica.
    function posicionaDica() {
      dica.style.top = `${Math.round(topoDaDica(fimDaMoldura, dica.offsetHeight, resCard.hidden ? Infinity : resCard.offsetTop))}px`;
    }
    posicionaGuia();
    window.addEventListener("resize", posicionaGuia);
    // O cartão entra, sai e muda de altura em vários pontos, e a dica troca de texto: em
    // vez de lembrar de chamar em cada um, quem avisa é o tamanho dos dois.
    const olhoNaDica = window.ResizeObserver ? new ResizeObserver(posicionaDica) : null;
    if (olhoNaDica) { olhoNaDica.observe(resCard); olhoNaDica.observe(dica); }

    // Onde o leitor está, pra saber em que ponto parou quem não leu nada: esperando a
    // pessoa escolher o jogo ("jogo"), ainda abrindo ("abrindo"), ou pronto, pela imagem
    // ("img") ou pelo código ("cod").
    const ondeOLeitorEsta = () => (motorPronto ? (comImagem() ? "img" : "cod") : porImagem && jogoDaImagem() === null ? "jogo" : "abrindo");
    function mandarResumo() {
      const p = parteDoUso(funil, { ap, cam: funil.cam, lt: ondeOLeitorEsta(), j: trava ? trava.game : selJogo.value }, Date.now());
      if (p) shared.logEvento("scan_done", p);
    }
    // O tempo longe da página não é tempo de scanner: na volta o relógio da parte recomeça.
    const aoSumir = () => { if (document.hidden) mandarResumo(); else funil.desde = Date.now(); };
    document.addEventListener("visibilitychange", aoSumir);
    window.addEventListener("pagehide", mandarResumo);

    function fechar() {
      shared.setOrigemCadastro("ui");
      mandarResumo();
      document.removeEventListener("visibilitychange", aoSumir);
      window.removeEventListener("pagehide", mandarResumo);
      clearTimeout(tmAuto);
      clearTimeout(tmLimpar);
      clearTimeout(tmDiagAviso);
      diagAtual = null; // as miniaturas do diagnóstico morrem com o scanner
      desligarCamera();
      document.removeEventListener("visibilitychange", aoMudarVista);
      wrap.remove();
      document.body.classList.remove("preview-open");
      if (temaAntes == null) metaScan.remove(); else metaScan.setAttribute("content", temaAntes);
      document.removeEventListener("keydown", tecla, true);
      window.removeEventListener("resize", posicionaGuia);
      if (olhoNaDica) olhoNaDica.disconnect();
      voltar.fecha();
    }
    // Sair pra outra página: a entrada do voltar sai do histórico antes. Senão o voltar
    // de lá cairia nela, e a pessoa teria de apertar duas vezes.
    const sair = (url) => { fechar(); voltar.depois(() => { window.location.href = url; }); };
    // Fecha a folha aberta (só uma por vez) e diz se havia: a mesma conta pro Escape, pro
    // voltar e pro toque fora.
    function fecharFolhaDeCima() {
      if (!folhaJogos.hidden) fecharJogos();
      else if (!folhaSets.hidden) fecharSets();
      else if (!folhaLista.hidden) fecharLista();
      else if (!folhaSom.hidden) fecharSom();
      else if (!folha.hidden) fecharFolha();
      else return false;
      return true;
    }
    // Na captura e sem passar adiante: com uma carta aberta por baixo (Ctrl+K no
    // computador), o mesmo Escape fechava a folha daqui e a carta de lá.
    const tecla = (ev) => {
      if (ev.key !== "Escape") return;
      ev.stopPropagation();
      if (!fecharFolhaDeCima()) fechar();
    };
    document.addEventListener("keydown", tecla, true);
    voltar.abre(() => fecharFolhaDeCima() || (fechar(), false));
    wrap.addEventListener("click", voltar.arma, true);

    function semCamera(motivo) {
      // "app" é o NOSSO aplicativo (theme.js): lá a permissão é do aparelho.
      const embutido = document.documentElement.getAttribute("data-iab");
      const deApp = !!embutido && embutido !== "app";
      funil.cam = motivo + (deApp ? ":" + embutido : "");
      video.hidden = true;
      guia.hidden = true;
      btnLer.hidden = true;
      wrap.classList.add("is-semcam");
      $("[data-scan-semcam-txt]").textContent = t(deApp ? "scan.nocam.app" : motivo === "negada" ? "scan.nocam.denied" : "scan.nocam.other");
      $("[data-scan-denovo]").hidden = deApp || motivo === "semapi";
      $("[data-scan-semcam]").hidden = false;
      dizer("");
    }
    // A CÂMERA SÓ VIVE COM A TELA À VISTA (2026-12-23, medido no Galaxy S10).
    // Ninguém desligava a câmera quando a pessoa saía do app: ela seguia em 4K
    // por trás, gastando bateria, até o Android cortar sozinho (~1 min). Na
    // volta o vídeo estava parado e nada o religava: o scanner parecia
    // procurar, pra sempre. Agora sair desliga e voltar reabre.
    // <camera-fora>
    let voltaCamera = false; // saiu com a câmera ligada: reabre na volta
    let abertaEm = 0;        // quando a câmera atual abriu
    let calmaAte = 0;        // até quando a leitura automática espera a imagem assentar
    // O LAÇO FICOU SEM OLHAR: a pessoa foi a outro app, ou abriu uma folha (a lista, a
    // correção). O celular anda nesse meio tempo, e a volta é um pulo só, igual ao de trocar
    // de carta: a que já estava lida contava outra vez. Fechar a lista com ele 30 % fora do
    // lugar somava em 18 de 22 (2026-12-26). Até `voltaAte`, ou até a carta aparecer parada,
    // a última lida ainda é ela: a de antes, ou uma nova lida com a pessoa ainda mirando. Vale
    // também pra que a pessoa acabou de tirar da lista: ela não volta sozinha.
    const FOLGA_VOLTA = 10000;
    let voltaAte = 0;
    function aoVoltar() { voltaAte = Date.now() + FOLGA_VOLTA; estAuto.parados = 0; }
    // No iPhone quem pausa e retoma a câmera é o sistema, e pedir de novo pode
    // reabrir a pergunta de permissão: lá só se reabre se ela tiver morrido.
    const sistemaPausa = ehIOS();
    function desligarCamera() {
      if (stream) stream.getTracks().forEach((tr) => tr.stop());
      stream = null;
      btnTorch.setAttribute("aria-pressed", "false"); // a lanterna apaga junto
    }
    function aoMudarVista() {
      if (document.hidden) {
        if (stream && !sistemaPausa) { voltaCamera = true; desligarCamera(); }
        return;
      }
      aoVoltar();
      if (voltaCamera) { voltaCamera = false; abrirCamera(); }
    }
    // A câmera caiu sem ninguém pedir (outro app tomou, ou o aparelho cortou).
    // Tenta de novo uma vez; se a que caiu mal tinha aberto, insistir viraria
    // laço, e aí a tela diz o que houve e oferece o "tentar de novo".
    function aoCairCamera(tr) {
      if (!stream || !stream.getTracks().includes(tr)) return;
      desligarCamera();
      if (document.hidden) voltaCamera = true;
      else if (Date.now() - abertaEm > 5000) abrirCamera();
      else semCamera("ocupada");
    }
    // </camera-fora>
    document.addEventListener("visibilitychange", aoMudarVista);

    async function abrirCamera() {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { semCamera("semapi"); return; }
      video.hidden = false;
      guia.hidden = false;
      btnLer.hidden = false;
      wrap.classList.remove("is-semcam");
      $("[data-scan-semcam]").hidden = true;
      try {
        // O que decide a nitidez do código é a resolução NATIVA do vídeo: em
        // retrato, a moldura ocupa ~40 % da altura do quadro, e a 1920×1440
        // a carta sobrava com ~760 px de largura (o código do One Piece, ~1,8
        // mm, com ~20 px — trocava dígito). Pede 4K (ideal, não exigido: o
        // navegador dá o modo mais próximo que a câmera tem).
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: "environment" }, width: { ideal: 3840 }, height: { ideal: 2880 } }
        });
      } catch (e) { if (wrap.isConnected) semCamera(motivoSemCamera(e)); return; }
      if (!wrap.isConnected) { stream.getTracks().forEach((tr) => tr.stop()); return; }
      aoMudarVista(); // saiu enquanto a câmera abria: desliga já, e reabre na volta
      if (!stream) return;
      funil.cam = "ok";
      // Câmera religada: por um instante o vídeo não tem imagem, e a amostra repetia a de antes
      // de sair. O laço dava a carta por parada no lugar, e ela contava de novo. Só olha depois
      // de o vídeo novo tocar.
      const reabriu = !!video.srcObject;
      if (reabriu) calmaAte = Date.now() + 5000;
      abertaEm = Date.now();
      stream.getTracks().forEach((tr) => tr.addEventListener("ended", () => aoCairCamera(tr)));
      video.srcObject = stream;
      // Foco contínuo e lanterna onde a API deixa pedir (Android/Chrome); no
      // resto, ignora — o botão da lanterna só aparece se o aparelho tem uma.
      try {
        const tr = stream.getVideoTracks()[0];
        const caps = tr.getCapabilities ? tr.getCapabilities() : {};
        if (caps.focusMode && caps.focusMode.includes("continuous")) await tr.applyConstraints({ advanced: [{ focusMode: "continuous" }] });
        if (caps.torch) btnTorch.hidden = false;
      } catch (e) { /* sem controle de foco/lanterna */ }
      await new Promise((r) => { if (video.readyState >= 1) r(); else video.onloadedmetadata = () => r(); });
      try { await video.play(); } catch (e) { /* autoplay já cuidou */ }
      if (!stream) return; // saiu de novo antes de o vídeo tocar
      // E ela começa escura e clareia: pra leitura automática isso é "a carta mudou". Com a
      // pausa, a comparação é com o último quadro de antes de sair. A folga da volta conta
      // daqui: tem celular que leva segundos pra abrir a câmera, e a que caiu sozinha também
      // deixou o laço sem olhar.
      if (reabriu) { calmaAte = Date.now() + 1000; aoVoltar(); }
      focarNoCodigo();
      if (ocupado) return; // lendo uma foto: quem libera o botão é o fim dela
      btnLer.disabled = false;
      pronto();
    }
    btnTorch.addEventListener("click", async () => {
      if (!stream) return;
      const on = btnTorch.getAttribute("aria-pressed") !== "true";
      calmaAte = Date.now() + 3000; // o laço não olha enquanto a luz muda
      try {
        await stream.getVideoTracks()[0].applyConstraints({ advanced: [{ torch: on }] });
        btnTorch.setAttribute("aria-pressed", on ? "true" : "false");
        amostraAnt = null;
        sugerirLanterna(false);
        // No meio de uma leitura, quem vê a luz mudar é a vigia da cena (vigiarCena).
        if (!ocupado && !disparando) {
          estAuto = outraLuz(estAuto, emDuvida);
          if (dicaQuadro) { dicaQuadro = ""; pronto(); } // a dica era da luz de antes
        }
      } catch (e) { /* aparelho recusou */ }
      calmaAte = Date.now() + 700; // e a câmera ainda acerta a exposição
    });

    // ── Resultado e folha ────────────────────────────────────────────────────
    function textoAdd(h) {
      const st = stores.col[h.game];
      const v = varianteDaSessao(h.card);
      const n = st ? st.variantTotal(h.card.id, v) : 0;
      return n > 0 ? `✓ ×${n}` : t("cmdk.addCol");
    }
    // Cartão de leitura (2026-09-10, como no Collectr): no disparo a foto vai
    // pro canto, como miniatura pequena do recorte da moldura, com o status ao
    // lado — o vídeo continua ao vivo e a pessoa pode soltar a carta. Quando
    // acha, o mesmo cartão vira o resultado (miniatura do catálogo), no mesmo
    // tamanho: a foto não ocupa a tela. A miniatura é um canvas minúsculo
    // (~92 px) e morre com o cartão; o quadro inteiro nunca aparece.
    function pintarLendo(fonte, rec) {
      resCard.innerHTML = `<span class="scan-res-thumb"></span><span class="scan-res-text"><span class="scan-res-name" data-scan-lendo-nome hidden></span><span class="scan-res-sub"><span class="scan-spin" aria-hidden="true"></span><span data-scan-lendo aria-live="polite"></span></span></span>`;
      try {
        const c = document.createElement("canvas");
        c.width = 92;
        c.height = Math.max(1, Math.min(160, Math.round(92 * rec.sh / rec.sw)));
        c.getContext("2d").drawImage(fonte, rec.sx, rec.sy, rec.sw, rec.sh, 0, 0, c.width, c.height);
        resCard.querySelector(".scan-res-thumb").appendChild(c);
      } catch (e) { /* sem miniatura: o cartão fica só com o status */ }
      resCard.classList.add("is-lendo");
      resCard.hidden = false;
      lendoTexto = resCard.querySelector("[data-scan-lendo]");
    }
    // A carta já reconhecida, com a edição ainda por conferir: o nome vai no idioma da
    // pessoa, porque o da 1ª da rede é sorteio (saía em chinês e virava inglês).
    function nomeNoLendo(cartas) {
      const el = resCard.querySelector("[data-scan-lendo-nome]"), de = (l) => cartas.find((h) => (h.card.language || "en") === l);
      if (!el) return;
      el.hidden = !cartas.length; // vazia: a que ele mostrava voltou a ser dúvida
      if (cartas.length) el.textContent = (de(idiomaPref) || de("en") || cartas[0]).card.name;
    }
    function pintarResultado() {
      lendoTexto = null;
      resCard.classList.remove("is-lendo");
      const h = resultados[primario];
      if (!h) { resCard.hidden = true; return; }
      const preco = valorDe(h.card);
      const n = resultados.length;
      const jaTem = textoAdd(h);
      const sinal = sinalDe(h);
      // Em dúvida, o cartão não comemora (anel dourado) nem promete: ganha a
      // borda âmbar e o selo "Conferir", o mesmo da lista.
      resCard.classList.toggle("is-boa", !emDuvida && (sinal === 2 || sinal === "wl"));
      resCard.classList.toggle("is-duvida", !!emDuvida);
      const wl = emDuvida ? `<span class="scan-res-duv${preco ? "" : " is-so"}">${escapeHtml(t(emDuvida === "edicao" ? "scan.img.which" : "scan.check"))}</span>`
        : sinal === "wl" ? `<span class="scan-res-wl">${ICO.heart}${escapeHtml(t("scan.inWishlist"))}</span>` : "";
      resCard.innerHTML = `
        <button type="button" class="scan-res-open" data-scan-open>
          <span class="scan-res-thumb">${miniatura(h)}</span>
          <span class="scan-res-text">
            <span class="scan-res-name">${escapeHtml(h.card.name)}<span class="scan-res-game">${escapeHtml(shared.gameLabel(h.game))}</span></span>
            <span class="scan-res-sub">${escapeHtml(shared.dotJoin(h.card.set, h.card.number))}</span>
            ${preco || wl ? `<span class="scan-res-price">${escapeHtml(preco)}${wl}</span>` : ""}
          </span>
        </button>
        <span class="scan-res-acoes">
          <button type="button" class="scan-res-add${jaTem.startsWith("✓") ? " done" : ""}" data-scan-add="col:${primario}">${escapeHtml(jaTem)}</button>
          <button type="button" class="scan-res-alt" data-scan-more>${escapeHtml(n > 1 ? shared.tn("scan.more", n - 1) : t("scan.notThis"))}</button>
        </span>`;
      resCard.hidden = false;
    }
    function pintarFolha() {
      const n = resultados.length;
      $("[data-scan-sheet-title]").textContent = n < 2 ? t("scan.sheetFix")
        : !porqueImagem ? t("scan.sheetMany", { n, q: codigoAtual })
          : t(resultados.every((h) => h.mesma) ? "scan.img.versions" : "scan.img.many", { n });
      // Pela imagem ninguém leu código nenhum: o número é o da carta reconhecida.
      $("[data-scan-codigo-rotulo]").textContent = t(porqueImagem ? "scan.img.code" : "scan.codeLabel");
      $("[data-scan-sheet-sub]").textContent = n > 1 ? t("scan.tapRight") : "";
      cands.innerHTML = resultados.map((h, i) => {
        const preco = valorDe(h.card);
        return `<button type="button" class="scan-cand${i === primario ? " is-on" : ""}" data-scan-cand="${i}">
            <span class="scan-cand-img">${miniatura(h)}</span>
            <span class="scan-cand-name">${escapeHtml(h.card.name)}</span>
            <span class="scan-cand-set">${escapeHtml(h.card.set || "")}</span>
            ${h.card.number ? `<span class="scan-cand-sub">${escapeHtml(h.card.number)}</span>` : ""}
            ${preco ? `<span class="scan-cand-price">${escapeHtml(preco)}</span>` : `<span class="scan-cand-sub">${escapeHtml(shared.gameLabel(h.game))}</span>`}
          </button>`;
      }).join("");
      const q = codigoAtual || input.value.trim();
      if (!n) {
        // Com o set travado, "não achei" é "não achei NESTE set" — e o
        // número sozinho basta pra buscar de novo.
        const msg = !q ? t(porImagem ? "scan.img.none" : "scan.noCode") : trava ? t("scan.emptyLocked", { set: trava.nome }) : t("scan.empty");
        vazio.innerHTML = `${escapeHtml(msg)}${q
          ? ` <a href="explore?q=${encodeURIComponent(q)}">${escapeHtml(t("cmdk.explore", { q }))}</a>` : ""}`;
        vazio.hidden = false;
      } else vazio.hidden = true;
      input.value = codigoAtual;
      const h = resultados[primario];
      acoesFolha.hidden = !h;
      if (h) {
        const add = acoesFolha.querySelector("[data-scan-add^='col']");
        add.dataset.scanAdd = `col:${primario}`;
        const jaTem = textoAdd(h);
        add.textContent = jaTem.startsWith("✓") ? jaTem : `${t("scan.addNamed")} ${h.card.name}`;
        add.classList.toggle("done", jaTem.startsWith("✓"));
        const wl = acoesFolha.querySelector("[data-scan-add^='wl']");
        wl.dataset.scanAdd = `wl:${primario}`;
        const stw = stores.wl[h.game] || (stores.wl[h.game] = shared.createWishlistStore(h.game));
        wl.classList.toggle("done", !!(stw.has && stw.has(h.card.id, shared.defaultVariant(h.card))));
        // Cadeado da folha: trava no set da carta escolhida (é aqui que se vê
        // que "4/102" existe em mais de um set) ou destrava, se já é ele.
        const cad = acoesFolha.querySelector("[data-scan-trava-folha]");
        const nesta = !!(trava && trava.chave === chaveSet(h));
        const rot = nesta ? t("scan.unlock", { set: trava.nome }) : t("scan.lockIn", { set: nomeSet(h.card) });
        cad.setAttribute("aria-pressed", nesta ? "true" : "false");
        cad.setAttribute("aria-label", rot);
        cad.title = rot;
        cad.classList.toggle("done", nesta);
      }
      pintarDiag();
    }
    // `semFoco`: aberta pelo botão do diagnóstico — é pra ler, não pra digitar.
    function abrirFolha(semFoco) {
      pintarFolha();
      fecharOutras(folha);
      folha.hidden = false;
      atualizarFundo();
      if (!resultados.length && !semFoco) { try { input.focus(); } catch (e) { /* teclado não abriu */ } }
    }
    // Fechar a folha que veio do "Conferir" da lista volta pra lista.
    function fecharFolha() {
      folha.hidden = true;
      editando = null;
      if (voltarPraLista) { voltarPraLista = false; abrirLista(); } else atualizarFundo();
    }
    // `r`: o que a busca devolveu — { codigo, achados, foto, estado,
    // corrigido, forte }. `estado` "duvida" = a foto não confirmou a carta.
    // Quando a câmera pede pra inclinar a carta, a pessoa ainda está mexendo nela quando o
    // resultado sai, e o laço automático lê a mesma outra vez. Até `inclinadaAte`, a mesma
    // carta de novo é a mesma cópia, não mais uma.
    const FOLGA_INCLINADA = 4000;
    let inclinadaAte = 0;
    // `h` é a carta da última leitura? Com ela em dúvida, vale qualquer das opções que deu.
    // Se a pessoa corrigiu a carta, vale também a errada: a leitura pode insistir nela.
    const ehDaUltima = (h) => (emDuvida ? resultados : [resultados[primario], itemAtual, itemAtual && itemAtual.era]).some((x) => !!x && x.game === h.game && x.card.id === h.card.id);
    function entregar(r, auto) {
      const codigo = r.codigo, achados = r.achados || [], foto = r.foto || null;
      const duvida = r.estado === "duvida";
      // Pela imagem a edição em aberto virou exceção (4 % das fotos): dá pra avisar no
      // cartão, e não só marcar na lista. Outra edição tem outro preço e outro set.
      const incerta = duvida ? "carta" : r.imagem && achados.length > 1 && !(foto && foto.claro) ? "edicao" : "";
      // A mesma cópia, lida de novo. O que está na tela só muda se ela estava em dúvida e agora
      // não está mais. Na volta, a leitura que não achou carta nenhuma também não apaga a de
      // antes: a pessoa ainda está mirando, e a mesa passa na frente.
      const nada = !achados.length, denovo = (repete || volta) && achados.some(ehDaUltima);
      if (nada ? quieta || (volta && !(codigo && r.forte)) : denovo && (!emDuvida || incerta)) {
        if (quieta) return;
        if (r.inclinou) inclinadaAte = Date.now() + FOLGA_INCLINADA;
        pintarResultado(); // sai o "lendo", e volta a carta que estava ali
        if (nada) { if (!repete) estAuto.vazia = true; dicaFalha = t(r.imagem ? "scan.img.retry" : "scan.hint.retry"); }
        return;
      }
      if (achados.length) tocou = false; // é a carta que ele queria
      const mesma = auto && (denovo || (Date.now() < inclinadaAte && !!achados.length && ehDaUltima(achados[0])));
      funil.n += 1;
      funil.leMs += Math.round(performance.now() - disparo); // a espera, do disparo até aqui
      porqueImagem = !!r.imagem;
      if (r.imagem) funil.nImg += 1;
      if (codigo || (r.imagem && achados.length)) funil.lido += 1; // o OCR extraiu um código (ou a imagem apontou carta)
      if (achados.length) funil.achou += 1;     // e ele casou com o catálogo
      if (achados.length > 1) funil.amb += 1;   // com mais de uma carta
      if (foto && foto.mudou) funil.vis += 1;   // e a foto mudou qual vem primeiro
      if (auto) funil.auto += 1;                // leitura disparada sozinha
      if (duvida) funil.duv += 1;               // a foto não confirmou: foi pra conferir
      if (r.corrigido) funil.corr += 1;         // a foto trocou o código lido por um vizinho
      if (r.negou) funil.neg += 1;              // a foto derrubou um resultado da busca
      if (r.arte) funil.arte += 1;              // achada pela arte do set travado, sem código
      if (captura && captura.ruim) {            // a foto escolhida tinha pouca luz ou reflexo
        funil.luz += 1;
        if (achados.length) funil.luzOk += 1;
      }
      trocaConta = achados.length > 1;
      codigoAtual = codigo || "";
      resultados = achados;
      primario = 0;
      emDuvida = incerta;
      // Três leituras seguidas com o 1º resultado no mesmo set: quem abre
      // booster ganha a sugestão de travar (a dica sob a moldura e um anel no
      // cadeado). Leitura sem carta não quebra a sequência; a em dúvida não
      // conta (o set dela pode ser o errado).
      if (!trava && achados.length && !emDuvida) {
        recentes = recentes.concat(chaveSet(achados[0])).slice(-3);
        const mesmo = recentes.length === 3 && recentes.every((k) => k === recentes[0]);
        sugestao = mesmo ? t("scan.lockSuggest", { set: nomeSet(achados[0].card) }) : "";
        btnTrava.classList.toggle("is-sugere", !!sugestao);
      }
      inclinadaAte = r.inclinou || (mesma && !denovo) ? Date.now() + FOLGA_INCLINADA : 0;
      if (mesma) { if (!emDuvida) itemAtual = corrigirItem(itemAtual, achados[0], 1); } // a dúvida, se havia, acabou
      else if (achados.length) registrar(achados, foto, duvida); else itemAtual = null;
      pintarResultado();
      if (achados.length) { if (!mesma) avisar(achados[0], !!emDuvida); return; } // som e vibração da faixa de preço, da wishlist ou da dúvida
      // Sem carta. Com código de formato de jogo lido, a folha abre pra
      // corrigir (é leitura errada, não carta ausente). Leitura AUTOMÁTICA sem
      // código — ou só com código fraco, que a foto derrubou — não abre nada:
      // o laço pode ter pego a carta ainda chegando, e a folha no meio de um
      // booster interrompe por causa de um "4/3" lido do texto da carta. Vira
      // dica até a cena mudar.
      if (!repete) estAuto.vazia = true;
      if (auto && !(codigo && r.forte)) { dicaFalha = t(r.imagem ? "scan.img.retry" : "scan.hint.retry"); return; }
      abrirFolha();
    }
    function adicionar(tipo, i, btn) {
      const h = resultados[i];
      if (!h) return;
      const v = tipo === "wl" ? shared.defaultVariant(h.card) : varianteDaSessao(h.card);
      if (tipo === "wl") {
        const st = stores.wl[h.game] || (stores.wl[h.game] = shared.createWishlistStore(h.game));
        const on = st.toggle(h.card.id, v);
        btn.classList.toggle("done", on);
        if (!btn.classList.contains("scan-heart")) btn.textContent = on ? "✓ " + t("cmdk.wl") : t("cmdk.addWl");
        return;
      }
      const st = stores.col[h.game] || (stores.col[h.game] = shared.createCollectionStore(h.game));
      st.add(h.card.id, v, prefCond, 1);
      // Tempo até a 1ª carta: da câmera aberta até a coleção ganhar algo. É o
      // "quanto demora pra o scanner servir pra alguma coisa".
      if (!funil.t1) funil.t1 = Math.max(1, Date.now() - funil.t0);
      lote += 1;
      funil.add += 1;
      // Na lista, a cópia desta leitura passa a "na coleção".
      const it = lista.find((x) => x.chave === chaveItem(h.game, h.card, v));
      if (it) { it.adicionadas = Math.min(it.qtd, it.adicionadas + 1); salvarLista(); pintarBotaoLista(); }
      shared.vibrar(20);
      pintarResultado();
      if (!folha.hidden) fecharFolha();
    }
    selCond.addEventListener("change", () => { prefCond = selCond.value; salvarLista(); pintarResultado(); });
    selVar.addEventListener("change", () => { mudarVariantePreferida(selVar.value); pintarResultado(); });

    // Com o set travado: as cartas do set já estão na memória — o código
    // inteiro primeiro, senão o número (noSet). Se o set não baixou, a busca
    // normal no jogo, filtrada pelo set.
    async function procurarNoSet(codigos) {
      const tr = trava;
      const cartas = await tr.cartas;
      if (cartas) {
        const r = noSet(cartas, codigos, shared.cardCodeForms);
        return r ? { codigo: r.codigo, achados: r.cartas.slice(0, 12).map((card) => ({ card, game: tr.game })) }
          : { codigo: codigos[0] || "", achados: [] };
      }
      for (const c of codigos) {
        aviso(t("scan.status.searching", { q: c }));
        const achados = (await buscar(c, [tr.game])).filter((h) => chaveSet(h) === tr.chave);
        if (achados.length) return { codigo: c, achados };
      }
      return { codigo: codigos[0] || "", achados: [] };
    }
    // Lê UM candidato de cada vez até algum achar carta; devolve o vencedor.
    async function procurar(codigos) {
      if (trava) return procurarNoSet(codigos);
      const jogos = jogosDaBusca(codigos);
      for (const c of codigos) {
        aviso(t("scan.status.searching", { q: c }));
        const achados = await buscar(c, jogos);
        if (achados.length) return { codigo: c, achados };
      }
      // Restrito a um jogo detectado e nada achado: uma segunda chance sem o
      // filtro (a pista pode ter vindo de um reflexo ou de um texto errado).
      if (jogos.length && !jogoFixo()) {
        for (const c of codigos) {
          const achados = await buscar(c, []);
          if (achados.length) return { codigo: c, achados };
        }
      }
      return { codigo: codigos[0] || "", achados: [] };
    }

    // ── A FOTO COMO VERIFICADOR DE TODA LEITURA (2026-11-10) ─────────────────
    // Antes a foto só entrava quando o código casava com MAIS de uma carta, pra
    // escolher a versão. Com uma carta só, nada conferia: um dígito trocado
    // que cai numa carta que existe ("76" lido "16"), uma fração inventada do
    // texto da carta ("4/3") ou um resultado que a borda achou pelo nome
    // entravam na lista com som de carta boa — e, na leitura automática,
    // ninguém está olhando. Agora toda tentativa passa pela foto
    // (estadoDaFoto): a que a foto confirma vence na hora; a que ela não
    // confirma fica de reserva enquanto a busca tenta os outros candidatos,
    // os outros jogos e os VIZINHOS do código; se nada melhor aparece, entra
    // marcada "Conferir", com aviso próprio.
    //
    // Uma TENTATIVA: o código nos jogos dados -> os resultados que casam com
    // ele -> a foto. null se a busca não achou nada.
    // `memo`: as tentativas desta leitura (código + jogos) — a busca roda a
    // cada passada do OCR, e o mesmo código não vai duas vezes à borda nem à
    // foto.
    async function tentar(c, jogos, fotos, ate, memo) {
      const k = `${c.codigo}|${jogos.join(",")}`;
      if (memo && memo.has(k)) return memo.get(k);
      const pr = (async () => {
        const achados = await buscar(c.codigo, jogos);
        if (!achados.length) return null;
        let foto = null;
        try { foto = await conferirPelaFoto(fotos, achados, ate); } catch (e) { foto = null; }
        const sim = foto ? foto.melhor : null;
        const forte = !!achados[0].exato && c.peso >= 1;
        return { codigo: c.codigo, achados, foto, sim, peso: c.peso, forte, estado: estadoDaFoto(sim, forte, c.peso) };
      })();
      if (memo) {
        memo.set(k, pr);
        // Tentativa que ficou sem foto (a miniatura não chegou a tempo) não
        // fica guardada: a próxima passada tenta de novo, com a miniatura já
        // no cache.
        pr.then((r) => { if (r && typeof r.sim !== "number") memo.delete(k); }, () => memo.delete(k));
      }
      return pr;
    }
    // As cartas de `lista` ([{ card, game }]) contra a foto: a mais parecida,
    // se a foto a CONFIRMA; senão null. É como entram os resultados que não
    // vieram do código lido (vizinhos, número solto, palavras do set travado).
    async function melhorPelaFoto(lista, fotos, ate) {
      if (!lista.length || !fotos.length) return null;
      const sims = await semelhancas(fotos, lista, Math.min(ate || Infinity, Date.now() + PRAZO_FOTO));
      let i = -1;
      sims.forEach((x, k) => { if (typeof x === "number" && (i < 0 || x > sims[i])) i = k; });
      // Pro diagnóstico: o que a foto disse de cada carta que entrou por ela.
      if (diagAtual && diagAtual.reparos) diagAtual.reparos.push(lista.map((h, k) => `${h.codigo || h.card.number || "?"}:${typeof sims[k] === "number" ? sims[k].toFixed(2) : "?"}`).join(" "));
      if (i < 0 || sims[i] < FOTO_CONFIRMA + FOLGA_REPARO) return null;
      // …e com FOLGA sobre a melhor carta de OUTRO código. Aqui a foto escolhe
      // entre uma dúzia ou duas de cartas que ninguém leu, e com a foto ruim
      // (escura, borrada) toda carta do mesmo jogo fica parecida: na bancada,
      // as duas erradas sem aviso do cenário duro entraram assim, a 0,60 e
      // 0,62, com a segunda colocada a 0,05 ou menos. As correções certas
      // passam de 0,68, com 0,13 ou mais de distância.
      const rival = sims.reduce((m, x, k) => (k !== i && typeof x === "number" && (lista[k].codigo || k) !== (lista[i].codigo || i) && x > m ? x : m), -1);
      if (sims[i] - rival < MARGEM_REPARO) return null;
      return { h: lista[i], sim: sims[i] };
    }
    // Um resultado que entrou pela FOTO (vizinho, número solto): todas as
    // versões do código dele, na ordem que a foto dá.
    async function entregaPelaFoto(v, codigo, hs, fotos, ate, negou) {
      const achados = hs && hs.length ? hs.slice() : [v.h];
      let foto = null;
      try { foto = await conferirPelaFoto(fotos, achados, ate); } catch (e) { foto = null; }
      const f = foto && typeof foto.melhor === "number" ? foto : { mudou: false, claro: achados.length === 1, melhor: v.sim, notas: [v.sim] };
      return { codigo, achados, foto: Object.assign({}, f, { mudou: true }), sim: f.melhor, estado: "certo", forte: true, corrigido: true, negou };
    }
    // Vizinhos de `codigos` que EXISTEM em `jogos`, sem ida à borda: o set a um
    // caractere do lido (só pra código cujo set esses jogos não têm) e, com
    // `numero`, o número a um dígito. Um grupo por código vizinho, com todas
    // as versões dele (a foto pode ser da arte alternativa), até 24 cartas.
    async function vizinhosQueExistem(codigos, jogos, numero) {
      const ids = indice && indice.ids ? [].concat.apply([], (jogos.length ? jogos : Object.keys(indice.ids)).map((g) => indice.ids[g] || [])) : [];
      const temSet = (c) => {
        const k = chaveDoSet(c);
        return !k || !indice || !indice.size || (indice.get(k) || []).some((g) => !jogos.length || jogos.indexOf(g) >= 0);
      };
      const lista = [];
      codigos.forEach((c) => { if (!temSet(c)) vizinhosDoSet(c, ids).slice(0, 4).forEach((v) => lista.push(v)); });
      if (numero) codigos.slice(0, 1).forEach((c) => vizinhosDoNumero(c).forEach((v) => lista.push(v)));
      const grupos = [];
      let n = 0;
      for (const v of lista) {
        if (n >= 24) break;
        let hs = [];
        try { hs = (await buscar(v, jogos, true)).filter((h) => h.exato).slice(0, 4); } catch (e) { hs = []; }
        hs.forEach((h) => { h.codigo = v; });
        if (hs.length) { grupos.push({ codigo: v, hs }); n += hs.length; }
      }
      return grupos;
    }
    async function repararPelaFoto(codigos, jogos, numero, fotos, ate, negou) {
      if (!codigos.length || !fotos.length || Date.now() >= ate) return null;
      const grupos = await vizinhosQueExistem(codigos, jogos, numero);
      let v = await melhorPelaFoto([].concat.apply([], grupos.map((g) => g.hs)), fotos, ate);
      // A REIMPRESSÃO mora noutro set: o "OP05-019" de uma coleção premium tem
      // o mesmo código e outra arte, e o que está na memória é só o set do
      // prefixo. Pros vizinhos mais prováveis (as trocas que o OCR mais faz),
      // a borda devolve todas as impressões do código.
      if (!v && numero && Date.now() < ate) {
        const vistos = new Set([].concat.apply([], grupos.map((g) => g.hs.map((h) => `${h.game}:${h.card.id}`))));
        const provaveis = vizinhosDoNumero(codigos[0]).slice(0, 8);
        const daBorda = await Promise.all(provaveis.map((c) => buscar(c, jogos, false).then((hs) => ({ codigo: c, hs: hs.filter((h) => h.exato && !vistos.has(`${h.game}:${h.card.id}`)).slice(0, 4) }), () => ({ codigo: c, hs: [] }))));
        daBorda.forEach((g) => { g.hs.forEach((h) => { h.codigo = g.codigo; }); if (g.hs.length) grupos.push(g); });
        v = await melhorPelaFoto([].concat.apply([], daBorda.map((g) => g.hs)), fotos, ate);
      }
      if (!v) return null;
      // Todas as versões do código vencedor, juntando o que veio da memória e
      // da borda.
      const hs = [].concat.apply([], grupos.filter((x) => x.codigo === v.h.codigo).map((x) => x.hs));
      return entregaPelaFoto(v, v.h.codigo, hs, fotos, ate, negou);
    }
    // O jogo é certo e do código só se salva o NÚMERO: a fração do Lorcana e
    // do Magic traz o total IMPRESSO ("71/204"), que não é o do catálogo (216,
    // com as cartas além da numeração). As cartas daquele número no jogo vão
    // pra foto, e só entra a que ela confirmar.
    async function pelaFotoDoNumero(lista, jogo, fotos, ate, negou) {
      const fr = lista.map((c) => /^(\d+)[A-D]?\/\d+$/.exec(c.codigo)).find(Boolean);
      if (!fr || !fotos.length || Date.now() >= ate) return null;
      const n = parseInt(fr[1], 10);
      let hs = [];
      try { hs = (await buscar(String(n), [jogo], false, 24)).filter((h) => numeroDe(h.card.number) === n); } catch (e) { hs = []; }
      const v = await melhorPelaFoto(hs, fotos, ate);
      return v ? entregaPelaFoto(v, fr[0], [v.h], fotos, ate, negou) : null;
    }
    // Busca de uma LEITURA: `cands` ([{ codigo, peso }], do mais forte pro
    // mais fraco, já filtrados pelo índice), `orfaos` (os "SET NÚMERO" de set
    // que não existe), `fotos` (as assinaturas do quadro), `deteccao` (o
    // jogo) e `texto` (tudo o que o OCR leu). Devolve o que o `entregar` espera.
    // `opc.rapido`: a busca do meio das passadas — as camadas de jogos e o set
    // a um caractere, sem os vizinhos de dígito nem os órfãos em todos os
    // jogos, que ficam pra busca final. `opc.memo`: as tentativas já feitas
    // nesta leitura. O prazo das comparações (ORCAMENTO_FOTO) é de cada
    // busca: contado da leitura inteira, as passadas do OCR o gastavam antes
    // de a foto ser consultada.
    async function procurarComFoto(cands, orfaos, fotos, deteccao, texto, opc) {
      if (trava) return procurarNoSetComFoto(cands, fotos, texto);
      const o = opc || {};
      const ate = Date.now() + ORCAMENTO_FOTO;
      const topo = cands[0] || orfaos[0] || null;
      const nada = { codigo: topo ? topo.codigo : "", achados: [], estado: "nada", forte: !!(topo && topo.peso >= 3), negou: false };
      // Camadas de jogos, da mais estreita pra mais larga: o jogo que a carta
      // IMPRIME (antes, com a fração dando +2 a três jogos, o "71/204" de uma
      // carta com "© Disney" achava um Pokémon chinês de set com 204 cartas),
      // os jogos que o formato admite e, por fim, todos.
      const camadas = [];
      if (jogoFixo()) camadas.push([jogoFixo()]);
      else {
        if (deteccao.confiante) camadas.push([deteccao.jogos[0]]);
        const restritos = deteccao.restritos.length ? deteccao.jogos.filter((g) => deteccao.pontos[g] >= 2) : [];
        if (restritos.length && !(camadas.length && restritos.length === 1)) camadas.push(restritos);
        camadas.push([]);
      }
      // Peso 0 (fração de total minúsculo, prefixo de uma letra) é o que o
      // lixo do OCR mais produz: só entra se não houver nada melhor.
      const bons = cands.filter((c) => c.peso >= 1);
      const lista = bons.length ? bons : cands;
      let reserva = null, negou = false;
      // Com o jogo IMPRESSO na carta, um resultado de OUTRO jogo contradiz o
      // que ela diz de si: só entra se a foto confirmar — nem "sem foto pra
      // conferir" vale (era um Pokémon chinês sem miniatura entrando calado
      // no lugar de uma carta com "© Disney").
      const exigeFoto = (k) => k > 0 && deteccao.confiante && !jogoFixo();
      for (let k = 0; k < camadas.length; k++) {
        const jogos = camadas[k];
        for (const c of lista) {
          aviso(t("scan.status.searching", { q: c.codigo }));
          const r = await tentar(c, jogos, fotos, ate, o.memo);
          if (!r) continue;
          if (r.estado === "certo") return r;
          if (r.estado === "negado" || exigeFoto(k)) { negou = true; continue; }
          if (!reserva || (r.estado === "duvida" && reserva.estado === "duvida" && r.sim > reserva.sim)) reserva = r;
        }
        // O jogo é sabido e nele não há carta com o código lido. Antes de
        // procurar noutros jogos: o SET a um caractere ("P-063" num Gundam é
        // "RP-063"; "OMU 257" num Magic é "DMU 257") e, com o jogo impresso,
        // o número sozinho.
        if (k === 0 && jogos.length && !reserva) {
          aviso(t("scan.status.comparing"));
          let v = await repararPelaFoto(lista.slice(0, 1).concat(orfaos.slice(0, 2)).map((c) => c.codigo), jogos, false, fotos, ate, negou);
          if (!v && deteccao.confiante && !jogoFixo()) v = await pelaFotoDoNumero(lista, jogos[0], fotos, ate, negou);
          if (v) return v;
        }
        // Sem imagem pra conferir, vale a busca, como sempre valeu. E uma
        // dúvida no jogo certo não melhora procurando o código noutros jogos.
        if (reserva) break;
      }
      if (reserva && reserva.estado === "semfoto") return reserva;
      if (o.rapido) return reserva ? Object.assign({}, reserva, { negou }) : Object.assign(nada, { negou });
      // VIZINHOS do código mais forte: a foto desmentiu (ou não confirmou) o
      // que a busca achou, e o erro mais comum do OCR é um dígito.
      const base = reserva || lista.find((c) => c.peso >= 2);
      if (base) {
        aviso(t("scan.status.comparing"));
        const v = await repararPelaFoto([base.codigo], reserva ? [reserva.achados[0].game] : camadas[0], true, fotos, ate, negou);
        if (v) return v;
      }
      // Os "SET NÚMERO" de set que não existe, agora em qualquer jogo.
      if (!reserva && orfaos.length) {
        const v = await repararPelaFoto(orfaos.slice(0, 2).map((c) => c.codigo), [], false, fotos, ate, negou);
        if (v) return v;
      }
      if (reserva) return Object.assign({}, reserva, { negou });
      return Object.assign(nada, { negou });
    }
    // Com o SET TRAVADO: o código inteiro ou o número, nas cartas do set
    // (noSet); se a foto não confirmar, as PALAVRAS do texto que são número de
    // carta do set (cartasPelasPalavras), que só entram confirmadas pela foto.
    async function procurarNoSetComFoto(cands, fotos, texto) {
      const tr = trava;
      const cartas = await tr.cartas;
      const codigos = cands.map((c) => c.codigo);
      const nada = { codigo: codigos[0] || "", achados: [], estado: "nada", forte: !!(cands[0] && cands[0].peso >= 2), negou: false };
      let reserva = null;
      if (!cartas) {
        // O set não baixou: a busca normal no jogo, filtrada pelo set.
        const r0 = await procurarNoSet(codigos);
        if (!r0.achados.length) return nada;
        let foto = null;
        try { foto = await conferirPelaFoto(fotos, r0.achados); } catch (e) { foto = null; }
        const sim = foto ? foto.melhor : null;
        return { codigo: r0.codigo, achados: r0.achados, foto, sim, forte: true, estado: estadoDaFoto(sim, true, 3) };
      }
      const r = noSet(cartas, codigos, shared.cardCodeForms);
      if (r) {
        const achados = r.cartas.slice(0, 12).map((card) => ({ card, game: tr.game, exato: true }));
        let foto = null;
        try { foto = await conferirPelaFoto(fotos, achados); } catch (e) { foto = null; }
        const sim = foto ? foto.melhor : null;
        reserva = { codigo: r.codigo, achados, foto, sim, forte: true, estado: estadoDaFoto(sim, true, 3) };
        if (reserva.estado !== "duvida") return reserva;
      }
      if (fotos.length) {
        const ja = new Set((reserva ? reserva.achados : []).map((h) => h.card.id));
        const outras = cartasPelasPalavras(cartas, texto).filter((c) => !ja.has(c.id)).slice(0, 16).map((card) => ({ card, game: tr.game, exato: true }));
        const ate = Date.now() + PRAZO_FOTO;
        const v = await melhorPelaFoto(outras, fotos, ate);
        if (v) {
          // As outras versões do mesmo número vão junto, pra foto ordenar.
          const n = numeroDe(v.h.card.number);
          const versoes = [v.h].concat(outras.filter((h) => h !== v.h && numeroDe(h.card.number) === n));
          return Object.assign(await entregaPelaFoto(v, v.h.card.number || "", versoes, fotos, ate, false), { corrigido: !!reserva });
        }
      }
      return reserva || nada;
    }

    // Pipeline de uma leitura, do recorte mais justo pro mais largo, cada um
    // direto da fonte em resolução nativa:
    //   1. RODAPÉ justo (18 % de baixo, ampliado): onde o código mora com a
    //      carta entre as duas molduras. Leitura insegura (confiança baixa) relê
    //      noutra escala e os candidatos das duas votam;
    //   2. FAIXA larga (24 %), só se o rodapé não deu código: carta menor que
    //      a moldura, torta, mais alta na tela;
    //   3. CARTA inteira, só sem código ou sem saber o JOGO (Yu-Gi-Oh imprime
    //      sob a arte; "4/102" é de três jogos e o "© Pokémon" pode estar fora
    //      da faixa).
    // Depois: candidatos -> busca. `fonte` é o vídeo ou uma imagem da galeria.
    async function ler(fonte, rec, auto) {
      if (ocupado) return;
      ocupado = true;
      repete = auto && mesmaCopia(estAuto);
      volta = auto && !!resultados.length && Date.now() < voltaAte;
      quieta = auto && comImagem() && (repete || estAuto.cega) ? () => { quieta = null; btnLer.disabled = true; pintarLendo(fonte, rec); } : null;
      // Qualquer leitura (automática ou no toque) desarma o laço: ele só volta
      // a ler quando a carta desta foto sair do quadro — senão lia a mesma de novo.
      estAuto = depoisDeLer(captura && captura.amostra.cena);
      dicaFalha = "";
      let falhou = false;
      btnLer.disabled = !quieta;
      fecharFolha();
      guia.classList.add("is-lendo");
      if (!quieta) pintarLendo(fonte, rec);
      // Diagnóstico desta leitura (só com o modo ligado): vira o `diagAtual`
      // já no começo, e cada etapa preenche o seu pedaço.
      const t0 = performance.now();
      if (rec.galeria) disparo = t0;
      const dg = diagLigado ? {
        t: Date.now(), modo: rec.galeria ? "galeria" : auto ? "auto" : "toque",
        fonte: [fonte.videoWidth || fonte.width || 0, fonte.videoHeight || fonte.height || 0],
        rec: [rec.sw, rec.sh], poi: rec.galeria ? "" : poi,
        quadros: captura ? captura.quadros : null, escolhido: captura ? captura.escolhido : -1,
        recorte: null, passos: [], reparos: []
      } : null;
      if (dg) {
        try { dg.recorte = copiaDiag(fonte, rec.sx, rec.sy, rec.sw, rec.sh, 240); } catch (e) { /* sem miniatura */ }
        diagAtual = dg;
      }
      try {
        if (comImagem()) {
          const r = await lerPelaImagem(fonte, rec, auto, dg);
          if (dg) dg.ms = performance.now() - t0;
          if (!wrap.isConnected) return; // fechou no meio: não há a quem entregar, nem OCR a baixar
          if (r) { entregar(r, auto); return; }
          if (quieta) return; // o motor caiu numa leitura que ninguém pediu: a próxima já vai pelo código
        }
        aviso(t("scan.status.loading"));
        const worker = await obterWorker(progresso);
        // O índice de sets já vem descendo desde que o scanner abriu; aqui só
        // se espera o que falta, com teto — rede ruim não trava a leitura
        // (sem índice, vale o formato).
        if (!indice) indice = await Promise.race([indiceDeSets(), new Promise((ok) => setTimeout(() => ok(null), 1500))]);
        aviso(t("scan.status.reading"));
        const leituras = [];
        let texto = "";
        // `origem`: onde o recorte fica na carta ("base", "topo"; vazio = a
        // carta inteira) — vira pista do jogo em detectarJogo. `nome`: só pro
        // relatório do diagnóstico.
        const passo = async (canvas, origem, nome) => {
          const t1 = performance.now();
          const r = await ocr(worker, canvas);
          texto += (texto ? "\n" : "") + r.texto;
          const lidos = extrair(r.texto, r.palavras).map((x) => Object.assign(x, { origem: origem || "" }));
          leituras.push(lidos);
          if (dg) {
            dg.passos.push({
              nome, w: canvas.width, h: canvas.height, ms: performance.now() - t1, texto: r.texto,
              cands: lidos.map((x) => ({ codigo: x.codigo, peso: x.peso, conf: x.conf })),
              img: copiaDiag(canvas, 0, 0, canvas.width, canvas.height, 600)
            });
          }
          // Sai o que o catálogo desmente ("YOU 4": não há set YOU) — antes de
          // o candidato contar como "forte" e encerrar os passes.
          return filtrarPorIndice(juntar(leituras), indice);
        };
        // LÊ, CONFERE, CONTINUA (2026-11-10). Antes as passadas paravam no
        // primeiro candidato "forte" e só então vinha a busca: um "10/41"
        // lido do texto da carta encerrava a leitura antes de o código de
        // verdade aparecer. Agora, a cada passada que traz candidato novo, a
        // busca roda e a FOTO responde: confirmou, acabou; não confirmou,
        // vem a passada seguinte (outro tratamento, outra escala, o topo, a
        // carta inteira). O que a foto não confirmar até o fim passa pela
        // busca completa — vizinhos de dígito e de set — e, se sobrar, entra
        // em dúvida. A carta fácil sai na primeira passada, como antes.
        const carta = cartaNoQuadro(fonte, rec);
        if (dg) dg.carta = carta ? "achada" : "nao";
        const fotos = fotosDoQuadro(fonte, rec, carta);
        const tentados = new Set();
        const memo = new Map();
        let cands = [], deteccao = detectarJogo("", [], sessao, {}, indice), r = null;
        const origens = () => cands.reduce((o, c) => { o[c.codigo] = c.origem; return o; }, {});
        const orfaos = () => orfaosDoIndice(juntar(leituras), indice);
        // SET TRAVADO E APRENDIDO: a foto contra as artes do set, antes de
        // qualquer OCR. Apontou UMA carta, acabou (é a leitura de meio
        // segundo); apontou a arte mas não a versão (foil, reimpressão no
        // mesmo set), o OCR ainda roda pra o código separar, e a arte fica de
        // reserva; não apontou nada, segue pelo código, como antes.
        const pelaArte = trava ? pelaArteDoSet(trava, fotos) : null;
        if (pelaArte && pelaArte.foto.claro) r = pelaArte;
        for (const [nome, fx, fy, fw, fh, largura, modo, origem] of (r ? [] : planoDasPassadas(jogoSabido()))) {
          cands = await passo(recorte(fonte, rec, fx, fy, fw, fh, largura, modo), origem, nome);
          deteccao = detectarJogo(texto, cands.map((c) => c.codigo), sessao, origens(), indice);
          // Só vale buscar de novo se a passada trouxe candidato que ainda
          // não foi tentado (com o set travado, qualquer texto novo serve:
          // as palavras dele são comparadas com os números do set).
          const novos = cands.concat(orfaos()).filter((c) => c.peso >= 1 && !tentados.has(c.codigo));
          if (novos.length || trava) {
            novos.forEach((c) => tentados.add(c.codigo));
            const rr = await procurarComFoto(cands, orfaos(), fotos, deteccao, texto, { rapido: true, memo });
            if (rr.estado === "certo" || rr.estado === "semfoto") { r = rr; break; }
          }
          if (performance.now() - t0 > TETO_PASSADAS) break;
        }
        const codigos = cands.map((c) => c.codigo);
        ultimoTexto = texto;
        ultimasOrigens = origens();
        if (dg) {
          dg.jogo = { pontos: deteccao.pontos, confiante: deteccao.confiante, busca: jogosDaBusca(codigos), trava: trava ? trava.nome : "" };
        }
        // O seletor de jogo é SÓ da pessoa (2026-09-10). Antes, uma detecção
        // confiante gravava o jogo no seletor — e o seletor preenchido vale
        // como filtro FIXO em jogosDaBusca, sem a segunda chance sem filtro.
        // Resultado: lia um Pokémon (achava), o seletor virava "Pokémon", e a
        // carta seguinte de One Piece ou Magic "não existia". Em "Automático"
        // cada leitura detecta o jogo de novo pelas pistas da própria carta
        // (o cartão de resultado já diz qual foi); escolher um jogo no seletor
        // é a forma de FORÇAR um só, quando a detecção errar.
        // Sem código nenhum só há o que procurar com o set travado (as
        // palavras do texto contra os números do set).
        if (!r && !cands.length && !trava && !orfaos().length) { if (dg) dg.ms = performance.now() - t0; entregar({ codigo: "", achados: [], estado: "nada" }, auto); return; }
        // A foto confere TODA leitura, ANTES de o resultado aparecer — trocar
        // a carta depois de mostrada confundiria, e um "+ Coleção" rápido
        // gravaria a errada. O quadro congelado ainda está vivo aqui. Nada
        // confirmado nas passadas: a busca completa, com os vizinhos.
        if (!r) r = await procurarComFoto(cands, orfaos(), fotos, deteccao, texto, { memo });
        // O código não fechou e a arte tinha apontado a carta: vale a arte,
        // com as versões pra conferir.
        if (pelaArte && r.estado !== "certo") r = pelaArte;
        if (dg) {
          Object.assign(dg, {
            busca: { codigo: r.codigo, n: r.achados.length, cartas: r.achados.slice(0, 3).map((h) => h.card.name) },
            foto: r.foto ? Object.assign({ estado: r.estado, corrigido: !!r.corrigido, arte: !!r.arte }, r.foto) : (r.achados.length || r.negou ? { estado: r.estado, negou: !!r.negou } : null),
            ms: performance.now() - t0
          });
        }
        entregar(r, auto);
      } catch (e) {
        if (dg) Object.assign(dg, { erro: String((e && e.message) || e), ms: performance.now() - t0 });
        if (quieta) return;
        falhou = true;
        lendoTexto = null;
        resCard.classList.remove("is-lendo");
        resCard.hidden = true;
        dizer(t("scan.error"));
      } finally {
        ocupado = false;
        if (!quieta || resultados.length) jaLeu = true;
        quieta = null;
        repete = volta = false;
        lendoTexto = null;
        aviso("");
        guia.classList.remove("is-lendo");
        // Erro fica na tela (a dica só volta a sumir na próxima leitura).
        if (stream) { btnLer.disabled = false; if (!falhou) pronto(); }
      }
    }
    async function buscarManual(q) {
      if (!q || ocupado) return;
      ocupado = true;
      try {
        const { achados } = await procurar([q]);
        codigoAtual = q;
        porqueImagem = false; // daqui pra frente é a busca pelo código digitado
        resultados = achados;
        primario = 0;
        emDuvida = "";      // a pessoa digitou o código: não é mais leitura em dúvida
        trocaConta = false; // o 1º aqui é da busca digitada, não da leitura
        // A folha é "Corrigir leitura": o que foi achado digitando é a carta
        // da leitura mais recente (ou do item em conferência), não uma a mais.
        if (achados.length && !editando) {
          itemAtual = itemAtual ? corrigirItem(itemAtual, achados[0], 1) : somarItem(achados[0], 1, false, achados);
          salvarLista();
          pintarBotaoLista();
        }
        pintarResultado();
        if (!folha.hidden || !achados.length) pintarFolha();
        if (!achados.length) abrirFolha(); else fecharFolha();
      } catch (e) { dizer(t("scan.error")); }
      finally { ocupado = false; aviso(""); }
    }

    // FOTO TRAVADA NO DISPARO (2026-09-10): antes cada passo do OCR (rodapé em
    // duas escalas, faixa, carta inteira) redesenhava do vídeo AO VIVO, então a
    // pessoa tinha de segurar a carta imóvel pelos 2-4 passes — uns segundos —
    // e a "votação" entre as escalas do rodapé comparava quadros diferentes.
    // Agora o toque copia UM quadro do vídeo, em resolução nativa, pra um
    // canvas fora da tela: a leitura inteira sai dele e a pessoa pode soltar
    // a carta (o vídeo segue ao vivo; só a miniatura do cartão mostra a foto).
    // Ao terminar, o canvas é zerado — só memória, só durante a leitura, nada
    // em disco ou cache. Sem canvas (não deve acontecer), lê do vídeo como antes.
    function congelar() {
      try {
        const c = document.createElement("canvas");
        c.width = video.videoWidth;
        c.height = video.videoHeight;
        c.getContext("2d").drawImage(video, 0, 0);
        return c;
      } catch (e) { return null; }
    }
    // A foto agora sai da RAJADA (o quadro mais nítido de 3-4, ver rajada); o
    // congelar() de um quadro só fica de reserva, se a rajada falhar.
    async function lerAgora(auto) {
      if (!stream || !video.videoWidth || ocupado || disparando) return;
      if (porImagem && jogoDaImagem() === null) { abrirJogos(); return; }
      const rec = recorteDaGuia(video, wrap, guia);
      disparo = performance.now();
      disparando = true;
      btnLer.disabled = !auto;
      guia.classList.add("is-lendo");
      let cap = null;
      try { cap = await rajada(rec, auto ? RAJADA.auto : RAJADA.toque); } catch (e) { cap = null; }
      disparando = false;
      // Fechou, ou a busca digitada ocupou o leitor durante a rajada: descarta.
      if (!stream || ocupado) {
        tocou = false;
        if (cap) cap.canvas.width = cap.canvas.height = 0;
        guia.classList.remove("is-lendo");
        if (stream) btnLer.disabled = false;
        return;
      }
      captura = cap;
      const quadro = cap ? cap.canvas : congelar();
      try { await ler(quadro || video, rec, auto); }
      finally { captura = null; if (quadro) quadro.width = quadro.height = 0; } // zerar libera o buffer (~44 MB em 4K)
      if (tocou) { tocou = false; await lerAgora(false); }
    }
    // Segurar o disparador ~1,2 s liga/desliga o diagnóstico; o clique que
    // vem ao soltar não lê (o `segurou` engole ele).
    let tmSegura = 0, segurou = false;
    btnLer.addEventListener("pointerdown", () => {
      segurou = false;
      clearTimeout(tmSegura);
      tmSegura = setTimeout(() => { segurou = true; alternarDiag(); }, 1200);
    });
    ["pointerup", "pointerleave", "pointercancel"].forEach((tipo) => btnLer.addEventListener(tipo, () => clearTimeout(tmSegura)));
    btnLer.addEventListener("contextmenu", (ev) => ev.preventDefault());
    btnLer.addEventListener("click", async () => {
      if (segurou) { segurou = false; return; } // foi o toque longo do diagnóstico
      if (som.on) contextoAudio(); // dentro do toque: é o que o Safari exige pra tocar depois
      if (disparando || quieta) { tocou = true; return; } // ninguém vê a leitura quieta: o toque espera, em vez de se perder
      await lerAgora(false);
    });
    // Com a leitura automática ninguém toca no disparador: qualquer toque no
    // scanner (a lista, o "+ Coleção", a própria tela) serve pra liberar o
    // áudio do Safari antes da próxima carta.
    wrap.addEventListener("pointerdown", () => { if (som.on) contextoAudio(); }, { passive: true });
    btnAuto.addEventListener("click", () => {
      autoLigado = !autoLigado;
      try { localStorage.setItem(CHAVE_AUTO, autoLigado ? "1" : "0"); } catch (e) { /* vale só nesta sessão */ }
      estAuto = { armado: true, parados: 0 }; // ligou com a carta já no quadro: lê
      dicaFalha = "";
      pintarAuto();
      if (!ocupado) pronto();
    });
    // Dois campos: o ícone da barra e o botão com texto da tela sem câmera.
    wrap.querySelectorAll("[data-scan-file]").forEach((el) => el.addEventListener("change", async (ev) => {
      const file = ev.target.files && ev.target.files[0];
      ev.target.value = "";
      if (!file) return;
      funil.foto += 1;
      let img;
      try { img = await bitmapDoArquivo(file); } catch (e) { dizer(t("scan.error")); return; }
      const w = img.width || img.naturalWidth, h = img.height || img.naturalHeight;
      // `galeria`: a foto é livre (sem moldura), a conferência pela imagem
      // procura a carta num leque maior de tamanhos e posições.
      const le = async () => {
        await ler(img, { sx: 0, sy: 0, sw: w, sh: h, galeria: true });
        if (img.close) img.close();
      };
      if (porImagem && jogoDaImagem() === null) { fotoEsperando = le; abrirJogos(); return; }
      await le();
    }));
    // Pelo nome quem responde é o Explorar: todos os jogos, com foto e preço.
    $("[data-scan-nome]").addEventListener("submit", (ev) => {
      ev.preventDefault();
      const q = ev.target.querySelector("input").value.trim();
      if (!q) return;
      funil.nome = 1;
      sair(`/explore?q=${encodeURIComponent(q)}`);
    });
    $("[data-scan-denovo]").addEventListener("click", abrirCamera);
    inSomOn.addEventListener("change", () => { som.on = inSomOn.checked; salvarSom(); pintarSom(); if (som.on) contextoAudio(); });
    inBaixo.addEventListener("input", lerFaixas);
    inAlto.addEventListener("input", lerFaixas);
    $("[data-scan-form]").addEventListener("submit", (ev) => {
      ev.preventDefault();
      funil.dig += 1;
      buscarManual(input.value.trim().toUpperCase());
    });
    wrap.addEventListener("click", (ev) => {
      if (ev.target.closest("[data-scan-close]")) { fechar(); return; }
      if (ev.target.closest("[data-scan-diag-abrir]")) { abrirFolha(true); return; }
      const copiar = ev.target.closest("[data-scan-diag-copiar]");
      if (copiar) { copiarDiag(copiar); return; }
      if (ev.target.closest("[data-scan-backdrop]") || ev.target.closest(".scan-sheet-handle")) {
        fecharFolhaDeCima();
        return;
      }
      // Os links das folhas ("Ver coleção", "Buscar no Explorar"). Com Ctrl ou Shift é
      // outra aba: segue sozinho.
      const link = ev.target.closest("a[href]");
      if (link) {
        if (ev.ctrlKey || ev.metaKey || ev.shiftKey || ev.altKey) return;
        ev.preventDefault();
        sair(link.href);
        return;
      }
      const qtd = ev.target.closest("[data-scan-mais], [data-scan-menos]");
      if (qtd) {
        const mais = qtd.hasAttribute("data-scan-mais");
        const it = lista[Number(mais ? qtd.dataset.scanMais : qtd.dataset.scanMenos)];
        if (!it) return;
        if (mais) it.qtd += 1;
        else {
          it.qtd -= 1;
          it.adicionadas = Math.min(it.adicionadas, it.qtd); // a lista é histórico: a coleção não muda
          if (it.qtd <= 0) { lista.splice(lista.indexOf(it), 1); if (itemAtual === it) itemAtual = null; }
        }
        salvarLista();
        pintarBotaoLista();
        return;
      }
      const conf = ev.target.closest("[data-scan-conferir]");
      if (conf) {
        const it = lista[Number(conf.dataset.scanConferir)];
        if (!it) return;
        resultados = it.alternativas.slice();
        emDuvida = "";
        primario = Math.max(0, resultados.findIndex((h) => h.card.id === it.card.id && h.game === it.game));
        codigoAtual = it.card.number || "";
        porqueImagem = porImagem;
        trocaConta = false;
        folhaLista.hidden = true;
        abrirFolha();
        editando = it;
        voltarPraLista = true;
        return;
      }
      if (ev.target.closest("[data-scan-lista-add]")) { adicionarLista(); return; }
      if (ev.target.closest("[data-scan-lista-limpar]")) { limparLista(); return; }
      if (ev.target.closest("[data-scan-som]")) { abrirSom(); return; }
      const teste = ev.target.closest("[data-scan-som-teste]");
      if (teste) { const k = teste.dataset.scanSomTeste; tocar(SONS[k]); shared.vibrar(VIBRA[k]); return; }
      if (ev.target.closest("[data-scan-more]")) { abrirFolha(); return; }
      if (ev.target.closest("[data-scan-trava]")) {
        if (trava) destravar();
        else if (resultados[primario]) travar(resultados[primario]);
        // Sem carta lida: a lista de sets. Sem índice (dev, rede fora), só a dica.
        else indiceDeSets().then((m) => { indice = m; if (m.sets && m.sets.length) abrirSets(); else dizer(t("scan.lockHint")); });
        return;
      }
      const opJogo = ev.target.closest("[data-scan-jogo-op]");
      if (opJogo) { escolherJogo(opJogo.dataset.scanJogoOp); return; }
      const op = ev.target.closest("[data-scan-set-op]");
      if (op) {
        const st = setsNaTela[Number(op.dataset.scanSetOp)];
        fecharSets();
        if (st) travarEm({ game: st.game, setId: st.id, set: st.name, lang: st.lang });
        return;
      }
      if (ev.target.closest("[data-scan-trava-folha]")) {
        const h = resultados[primario];
        if (h && trava && trava.chave === chaveSet(h)) destravar(); else if (h) travar(h);
        return;
      }
      if (ev.target.closest("[data-scan-lote]")) { abrirLista(); return; }
      const add = ev.target.closest("[data-scan-add]");
      if (add) {
        const [tipo, i] = String(add.dataset.scanAdd).split(":");
        adicionar(tipo, Number(i), add);
        return;
      }
      const cand = ev.target.closest("[data-scan-cand]");
      if (cand) {
        const i = Number(cand.dataset.scanCand);
        if (i !== primario && trocaConta) { funil.troca += 1; trocaConta = false; }
        if (i !== primario && porqueImagem && resultados[i] && resultados[i].mesma) lembrarIdioma(resultados[i].card);
        primario = i;
        emDuvida = ""; // a pessoa escolheu a carta: a dúvida acabou
        // Escolher a certa corrige a lista: o item em conferência inteiro, ou
        // só a cópia da leitura mais recente.
        if (editando && resultados[i]) corrigirItem(editando, resultados[i], Infinity);
        else if (itemAtual && resultados[i]) itemAtual = corrigirItem(itemAtual, resultados[i], 1);
        pintarResultado();
        fecharFolha();
        return;
      }
      if (ev.target.closest("[data-scan-open]")) {
        const h = resultados[primario];
        if (!h) return;
        sair(shared.detailUrl("set", h.card.set, null, h.game, { setId: h.card.setId }));
      }
    });

    pintarSom();
    pintarAuto();
    restaurarLista();
    if (porImagem) selJogo.value = "";
    pintarOpcoesJogo();
    if (porImagem) { selJogo.value = jogoInicial(); selJogo.classList.toggle("is-auto", !selJogo.value); }
    abrirCamera();
    if (opc && opc.set && opc.set.game) travarEm(opc.set);
    if (porImagem) {
      if (jogoDaImagem() === null) { dizer(t("scan.img.pick")); abrirJogos(); } else prepararImagem();
      return;
    }
    // Aquece o motor enquanto a pessoa enquadra: na primeira vez é o download
    // dos ~3,5 MB, que assim acontece ANTES do toque no disparador.
    // A leitura automática começa quando o motor está pronto (antes disso o
    // laço só atrapalharia a dica de "Preparando o leitor").
    ligarOcr();
  }

  window.TCGScan = {
    abrir, extrair, extrairCodigos, juntar, soDigitos, detectarJogo,
    integral, assinatura, semelhanca, assinaturasDoQuadro, ordemPelaFoto,
    numeroDe, noSet,
    casaCodigo, chaveDoSet, filtrarPorIndice, orfaosDoIndice, escolherPelaArte, filtrarSets, vizinhosDoNumero, vizinhosDoSet, estadoDaFoto, cartasPelasPalavras, montarIndice,
    faixaDePreco, configSom, SONS, VIBRA,
    reduz, diferenca, medirQuadro, cenaDe, semelhancaDeCena, outraCoisa, temCarta, cartaNaCena, caixaDoMotor, duasNaCena, DUAS, podeSerDupla, vendoDuas, passoAuto, mesmaCopia, outraLuz, depoisDeLer, dicaDoQuadro, varianteDe, AUTO,
    cinzaDe, nitidez, relatorio,
    motivoSemCamera, aparelho, CONTAGENS, novoUso, parteDoUso, acharCarta, realcarLocal, planoDasPassadas,
    casasDoTotal, medidaDaGuia, topoDaDica, pilhaDoVoltar, voltou: voltar.voltou, CORES_DO_JOGO, coresDoEscuro,
    imagemLigada, molduraDaImagem, quadroDaImagem, pedacoDoQuadro, comNumero, idiomaNaFrente, resultadoDaImagem, quaisDaImagem, urlsDaEdicao, imagemEmprestada, DE_NOVO, horaDeOlhar, mesmaCarta, olharMelhor
  };
})();
