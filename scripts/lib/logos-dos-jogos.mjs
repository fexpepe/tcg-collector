// Logo de cada JOGO (assets/games/game_<slug>.webp), lido do GAME_LOGO do
// src/app.js — o dono do mapa (é ele que põe o logo do jogo nas telas de
// explorar). O build-releases.mjs usa pra pôr o logo do jogo em cada linha do
// calendário de lançamentos sem uma segunda cópia do mapa que esqueceria o
// próximo jogo novo.
//
// Num calendário o logo do JOGO não finge ser o logo do set (o que a política
// de logos de set proíbe desde 2026-07-27): é o escudo do time na tabela de
// jogos — diz DE QUEM é aquela data, numa lista que mistura 20 e tantos jogos.
//
// Devolve { slug: "assets/games/<arquivo>" }; jogo com entrada vazia fica de fora.
export function logosDosJogos(textoDoAppJs) {
  const ini = textoDoAppJs.indexOf("const GAME_LOGO = {");
  if (ini < 0) return {};
  const fim = textoDoAppJs.indexOf("};", ini);
  const bloco = textoDoAppJs.slice(ini, fim < 0 ? undefined : fim);
  const out = {};
  for (const m of bloco.matchAll(/([a-z0-9_]+):\s*"([^"]*)"/g)) {
    if (m[2]) out[m[1]] = "assets/games/" + m[2];
  }
  return out;
}
