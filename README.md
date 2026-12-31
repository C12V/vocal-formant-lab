# vocal-formant-lab

[![CI](https://github.com/C12V/vocal-formant-lab/actions/workflows/ci.yml/badge.svg)](https://github.com/C12V/vocal-formant-lab/actions/workflows/ci.yml)

Laboratório web offline para analise micro-acústica de voz, perturbacao vocal e mapeamento de formantes LPC no trapézio vocálico F2 x F1.

Funciona diretamente no navegador sem dependências externas, sem CDNs e sem envio de áudio para servidores. Os dados de diario ficam exclusivamente em `localStorage`.

> Aviso: ferramenta voltada exclusivamente para estudo de acústica, processamento de sinais e treinamento vocal exploratorio. Não constitui diagnostico medico nem fonoaudiologico.

## Arquitetura DSP

1. **Fontes de sinal (`js/audio-worklet.js`, `js/vocal-synth.js`, `js/app.js`)**
   - Microfone via `AudioWorklet` carregado do arquivo local `./js/audio-worklet.js` (compativel com CSP `script-src 'self'`, sem `blob:`), com fallback automático para `AnalyserNode.getFloatTimeDomainData`.
   - Leitor WAV RIFF/PCM local (8, 16, 24 e 32 bits float).
   - Sintetizador glotal Rosenberg acoplado a tres ressonadores biquad (`F1`, `F2`, `F3`) com controles de `F0`, vogal, Jitter, Shimmer e soprosidade para uso imediato sem microfone.

2. **Pitch YIN e perturbacao vocal (`js/dsp-pitch.js`)**
   - Estimativa de `F0` via YIN com diferença media cumulativa normalizada e interpolacao parabolica.
   - Gate de voz combinando RMS e aperiodicidade YIN (`< 0.25`).
   - Rastreamento de ciclos glotais calculando **Jitter Local / RAP (%)** e **Shimmer Local / APQ3 (%)**.
   - **HNR (dB)** pelo método de Boersma, dividindo a autocorrelacao do sinal janelado pela autocorrelacao da janela Hann para remover o vies de atenuacao.

3. **Formantes LPC (`js/dsp-lpc.js`)**
   - Filtro Butterworth passa-baixas de 4a ordem (duas seções biquad em cascata) antes da decimacao para ~10 kHz.
   - Pre-enfase (`1 - 0.97 z^-1`) e janela Hamming.
   - Ordem LPC adaptativa (`p=10` para `F0 > 180 Hz`, `p=12` caso contrario) resolvida por Levinson-Durbin regularizado (`R[0] * (1 + 1e-6)`).
   - Raizes complexas obtidas via Durand-Kerner, filtradas em `[180, 4200] Hz` com largura de banda `< 500 Hz`, suavizadas por mediana de 5 frames.

4. **Trapézio vocálico e prosodia (`js/vowel-data.js`, `js/dsp-prosody.js`, `js/charts.js`)**
   - Trapézio SVG interativo com `F2` invertido no eixo X e `F1` invertido no eixo Y (escala em Hz ou Bark via formula de Traunmuller).
   - Conjuntos calibrados para 7 vogais orais do Portugues Brasileiro (`/i e ɛ a ɔ o u/`), pares tense/lax do Ingles e referências de Canto Lirico.
   - Curva de entonacao em semitons (ref. 110 Hz), taxa silabica (envoltoria 300-3000 Hz) e diario local comparando registros de inicio e fim do dia.

## Estrutura do projeto

```text
vocal-formant-lab/
  index.html
  vercel.json
  css/vocal.css
  js/audio-worklet.js
  js/vowel-data.js
  js/dsp-pitch.js
  js/dsp-lpc.js
  js/dsp-prosody.js
  js/vocal-synth.js
  js/charts.js
  js/app.js
  tests/verify.py
```

## Execução local

Sirva a pasta por HTTP estático (necessario para `AudioWorklet` e captura de microfone em `localhost`):

```bash
python3 -m http.server 8080
```

Acesse `http://localhost:8080`. O sintetizador Rosenberg inicia automaticamente para demonstracao imediata.

## Deploy e seguranca

O `vercel.json` configura:
- `Content-Security-Policy` com `default-src 'self'`, `script-src 'self'`, `style-src 'self'`, `object-src 'none'`, `frame-ancestors 'none'`
- `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`
- `Referrer-Policy: strict-origin-when-cross-origin`
- `Permissions-Policy` liberando apenas `microphone=(self)` e bloqueando demais APIs
- `Cross-Origin-Opener-Policy: same-origin` e `Cross-Origin-Resource-Policy: same-origin`

## Verificação

```bash
python3 tests/verify.py
```

## Licença

MIT - 2026 Carlos.
