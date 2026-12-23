# Redes do scanner 2

O `scripts/scan-indice.mjs` usa a `rede` pra calcular a impressão digital de cada
carta e publica as duas no R2; o site baixa de lá. Esta pasta não vai pro Pages.

| Arquivo | O que faz | Entrada | Saída |
|---|---|---|---|
| `rede-r1.onnx` | Carta recortada -> impressão digital | `x`: n x 3 x 224 x 160, RGB, normalizada (médias do ImageNet) | `e`: n x 256, comprimento 1 |
| `cantos-r1.onnx` | Foto -> os 4 cantos da carta | igual, com o recorte da moldura aumentado em 1,35 | `q`: n x 4 x 2 (sup. esq., sup. dir., inf. dir., inf. esq.), de -1 a 1 dentro do recorte |

Pesos em 16 bits; entrada e saída em 32. Carta deitada gira 90° no sentido
horário antes de entrar.

**Trocar de rede:** arquivos com nome novo (`rede-r2.onnx`), `versao` nova no
`rede.json`. O job recalcula o catálogo inteiro numa pasta nova e só vira a chave
quando todos os jogos fecharem. Impressões de redes diferentes não se comparam.

**Treino (23/12/2026):** 418 mil imagens do nosso catálogo, todos os jogos e
idiomas, com fotos simuladas (perspectiva, dedo, toploader, foil, reflexo, pouca
luz, SAMPLE posto e tirado). As cartas das fotos de teste ficaram de fora. Os
números estão no [plano](../../docs/PLANO-SCANNER-2.md); os scripts, na pasta
local `data/.cache/scan-lab-2026-12/`, fora do git.

**Origem e licença:** as duas partem dos pesos MobileNetV4 publicados pelo projeto
timm, treinados no ImageNet-1k e modificados aqui (cabeça nova e novo treino):
[mobilenetv4_conv_small.e2400_r224_in1k](https://huggingface.co/timm/mobilenetv4_conv_small.e2400_r224_in1k)
e [mobilenetv4_conv_small_050.e3000_r224_in1k](https://huggingface.co/timm/mobilenetv4_conv_small_050.e3000_r224_in1k).
Licença Apache 2.0, em [LICENSE-timm](LICENSE-timm).
