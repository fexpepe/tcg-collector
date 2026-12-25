// Os arquivos do /admin 2.0 fora do navegador. Os gráficos e a parte pura do painel
// (endereços, avisos, contas) se expõem em window antes de procurar a página, então
// rodam aqui sem DOM nenhum.
import { readFileSync } from "node:fs";
import vm from "node:vm";

const RAIZ = new URL("../../", import.meta.url);
// Sempre em LF: no checkout do Windows o texto chega com CRLF.
export const lerFonte = (p) => readFileSync(new URL(p, RAIZ), "utf8").replace(/\r\n/g, "\n");

function roda(fonte) {
  const document = { getElementById: () => null };
  const window = { document, location: { pathname: "/admin", hash: "" } };
  vm.runInNewContext(fonte, { window, document, location: window.location, history: {}, console, Intl });
  return window;
}
export const graficos = () => roda(lerFonte("src/admin-graficos.js")).TCGAdminCharts;
export const mundo = () => roda(lerFonte("src/admin-mundo.js")).TCGMundo;
export const painel = () => roda(lerFonte("src/admin-painel.js")).SleevuAdmin;
// [["acessos", "Acessos", ["geral", …]], …]: as categorias e as telas de cada uma.
export const categorias = () => Array.from(painel().CATEGORIAS, (c) => [c.id, c.nome, Array.from(c.abas, (a) => a[0])]);
