# ONNX Runtime Web (auto-hospedado)

Roda no navegador as duas redes do scanner que reconhece a carta pela imagem
(`src/scan-motor.js`, plano em `docs/PLANO-SCANNER-2.md`). Auto-hospedado porque
a CSP do site é `script-src 'self'` — nada vem de CDN. A pasta leva a versão no
nome (`/assets/*` é immutable por um ano): pra atualizar, crie outra pasta e
aponte o `VENDOR` do `scan-motor.js` pra ela.

| Arquivo | Origem | Licença |
|---|---|---|
| `ort.wasm.bundle.min.mjs` | npm `onnxruntime-web@1.31.1` (`dist/`) | MIT (`LICENSE-onnxruntime.txt`) |
| `ort-wasm-simd-threaded.wasm.gz` | idem, `ort-wasm-simd-threaded.wasm` com `gzip -9` | idem |

O WASM vai comprimido no próprio arquivo (14,8 MB viram 3,8 MB) e o worker abre
com `DecompressionStream`. Servido cru, o peso dependeria de a borda comprimir na
hora, e o progresso do download não teria um total pra mostrar. Quem não tem
`DecompressionStream` (Safari antes do 16.4) também não tem o SIMD que este WASM
exige: nos dois casos o scanner segue no leitor de código (Tesseract).

O arquivo é a versão com threads, a única publicada, mas roda com uma só: threads
pedem página isolada (COOP/COEP), o que derrubaria as imagens de fora do site.
