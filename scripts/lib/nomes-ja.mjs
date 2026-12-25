// Nome IMPRESSO das cartas japonesas antigas do Pokémon (25/12/2026,
// tabela em scripts/data/pokemon-ja-nomes.json). Quem usa é o enrich-ja.
//
// A TCGdex não digitou os sets de 1996 a 2001: passou o nome inglês num
// tradutor. A Oddish do Neo 1 veio "奇妙な" ("esquisita") no lugar de
// ナゾノクサ, a Hoppip veio "ホッピップ", e parte ficou em inglês mesmo
// ("Pineco"). Com a foto da carta na tela (PR #568) o erro ficou visível, e
// quem buscava pelo nome que está na carta não achava nada.
//
// Mora numa tabela, e não nos chunks de data/sets/ja, porque o sync-tcgdex
// reescreve o chunk com o nome da fonte em todo build completo. Ao contrário do
// resto do enrich-ja, que só preenche campo vazio, aqui a tabela VENCE a fonte:
// o nome impresso numa carta de 2000 não muda mais.

// Põe na carta o que a tabela diz dela, no lugar. Devolve os campos alterados
// ([] = nada a fazer) ou null quando a carta desse id não é mais a da tabela: a
// Pokédex não bate, então a fonte trocou a carta, e colar o nome antigo nela
// seria pior que deixar o da fonte.
export function aplicaNomeImpresso(card, tabela) {
  const certo = tabela && card && tabela[card.id];
  if (!certo) return [];
  const dex = Math.trunc(Number(card.dexId)) || 0;
  if (dex !== (certo.dex || 0)) return null;
  const mudou = [];
  const poe = (campo, valor) => {
    if (!valor || card[campo] === valor) return;
    card[campo] = valor; mudou.push(campo);
  };
  // pokemonName é cópia do nome nos treinadores e, no Pokémon, até o merge pôr
  // a espécie em inglês: fica junto, senão a busca segue achando a carta pelo
  // nome traduzido. A espécie já canonizada ("Oddish") não se toca.
  const especie = !dex || card.pokemonName === card.name ? certo.ja : "";
  poe("name", certo.ja);
  poe("pokemonName", especie);
  // O nameEn também: o enrich-ja tirava dele o nome que a fonte deixou em
  // letras latinas, e os Unown viravam "a", "d", "f" no "Nome em inglês" da carta.
  poe("nameEn", certo.en);
  poe("number", certo.numero);
  return mudou;
}
