(function (global) {
  'use strict';

  const SVG_NS = 'http://www.w3.org/2000/svg';
  const pitchApi = global.VL.pitch;
  const lpcApi = global.VL.lpc;
  const prosodyApi = global.VL.prosody;
  const synthApi = global.VL.synth;
  const vowelSets = global.VL.vowels.SETS;
  const chartsApi = global.VL.charts;

  const state = {
    sourceMode: 'synth',
    activeSetId: 'ptbr',
    useBark: false,
    selectedVowel: vowelSets.ptbr.vowels[3],
    synthParams: { f0: 140, jitter: 0.4, shimmer: 2.0, breathiness: 0.04 },
    audioPlaying: false,
    audioCtx: null,
    synthTimer: null,
    mic: { ctx: null, stream: null, node: null, analyser: null, raf: 0, mode: '' },
    wav: { samples: null, sampleRate: 22050, offset: 0, name: '' },
    smoother: lpcApi.createMedianSmoother(5),
    trail: [],
    pitchHistory: [],
    lastMetrics: null,
    lastFormants: null,
    lastFrame: null,
    diary: prosodyApi.loadDiary()
  };

  const el = {};

  function byId(id) {
    return document.getElementById(id);
  }

  let toastTimer = null;
  function showToast(msg) {
    el.toast.textContent = msg;
    el.toast.classList.remove('hidden');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      el.toast.classList.add('hidden');
    }, 3000);
  }

  function buildBrandMark() {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', '22');
    svg.setAttribute('height', '22');
    svg.setAttribute('fill', 'none');

    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', 'M3 13 C5 13, 6 5, 8 5 C10 5, 11 19, 13 19 C15 19, 16 8, 18 8 C19.5 8, 20 13, 21 13');
    path.setAttribute('stroke', '#22d3ee');
    path.setAttribute('stroke-width', '2');
    path.setAttribute('stroke-linecap', 'round');
    svg.appendChild(path);

    const dot = document.createElementNS(SVG_NS, 'circle');
    dot.setAttribute('cx', '18');
    dot.setAttribute('cy', '8');
    dot.setAttribute('r', '2');
    dot.setAttribute('fill', '#fbbf24');
    svg.appendChild(dot);

    el.brandMark.replaceChildren(svg);
  }

  function currentSet() {
    return vowelSets[state.activeSetId] || vowelSets.ptbr;
  }

  function renderVowelChips() {
    const list = currentSet().vowels;
    el.vowelChips.replaceChildren();
    list.forEach(function (v) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'vowel-chip' + (v.symbol === state.selectedVowel.symbol ? ' active' : '');
      btn.textContent = v.ipa + ' ' + v.example;
      btn.addEventListener('click', function () {
        selectVowel(v);
      });
      el.vowelChips.appendChild(btn);
    });
  }

  function selectVowel(v) {
    state.selectedVowel = v;
    state.smoother.reset();
    renderVowelChips();
    if (state.sourceMode === 'synth') {
      runSynthFrame(true);
    } else {
      renderTrapezium();
    }
  }

  function renderTrapezium() {
    const live = state.lastFormants && state.lastMetrics && state.lastMetrics.voiced
      ? { f1: state.lastFormants.f1, f2: state.lastFormants.f2 }
      : { f1: 0, f2: 0 };

    chartsApi.renderVowelTrapezium(el.trapeziumHost, {
      useBark: state.useBark,
      vowels: currentSet().vowels,
      live,
      trail: state.trail,
      selectedSymbol: state.selectedVowel.symbol,
      onSelect: selectVowel
    });
  }

  function processAudioFrame(frame, sampleRate, fullWindow) {
    const metrics = pitchApi.analyzeFrame(frame, sampleRate);
    const rawFormants = lpcApi.estimateFormants(frame, sampleRate, metrics.f0 || state.synthParams.f0);
    const smoothed = metrics.voiced
      ? state.smoother.push(rawFormants.f1, rawFormants.f2, rawFormants.f3)
      : { f1: rawFormants.f1, f2: rawFormants.f2, f3: rawFormants.f3 };

    const formants = {
      order: rawFormants.order,
      sampleRate: rawFormants.sampleRate,
      f1: smoothed.f1 || rawFormants.f1,
      f2: smoothed.f2 || rawFormants.f2,
      f3: smoothed.f3 || rawFormants.f3,
      lpcSpec: rawFormants.lpcSpec,
      fftSpec: rawFormants.fftSpec
    };

    state.lastFrame = frame;
    state.lastMetrics = metrics;
    state.lastFormants = formants;

    const st = metrics.voiced ? prosodyApi.hzToSemitones(metrics.f0, 110) : null;
    state.pitchHistory.push(st);
    if (state.pitchHistory.length > 60) state.pitchHistory.shift();

    if (metrics.voiced && formants.f1 > 0 && formants.f2 > 0) {
      state.trail.push({ f1: formants.f1, f2: formants.f2 });
      if (state.trail.length > 18) state.trail.shift();
    }

    el.gatePill.textContent = metrics.voiced ? 'VOZ ATIVA' : 'SILENCIO / RUIDO';
    el.gatePill.className = 'gate-pill' + (metrics.voiced ? '' : ' off');
    el.rmsLabel.textContent = 'RMS: ' + metrics.rms.toFixed(3);
    el.lblOrder.textContent = String(formants.order);

    if (metrics.voiced) {
      el.mF0.textContent = metrics.f0.toFixed(1) + ' Hz';
      el.mAperiod.textContent = 'aper: ' + metrics.aperiodicity.toFixed(3);
      el.mHnr.textContent = metrics.hnr.toFixed(1) + ' dB';
      el.mJitter.textContent = metrics.jitterLocal.toFixed(2) + ' %';
      el.mRap.textContent = 'RAP: ' + metrics.jitterRap.toFixed(2) + ' %';
      el.mShimmer.textContent = metrics.shimmerLocal.toFixed(2) + ' %';
      el.mApq3.textContent = 'APQ3: ' + metrics.shimmerApq3.toFixed(2) + ' %';
    } else {
      el.mF0.textContent = '- Hz';
      el.mAperiod.textContent = 'aper: ' + metrics.aperiodicity.toFixed(3);
      el.mHnr.textContent = '- dB';
      el.mJitter.textContent = '- %';
      el.mRap.textContent = 'RAP: - %';
      el.mShimmer.textContent = '- %';
      el.mApq3.textContent = 'APQ3: - %';
    }

    el.lblF1.textContent = formants.f1 > 0 ? Math.round(formants.f1) + ' Hz' : '-';
    el.lblF2.textContent = formants.f2 > 0 ? Math.round(formants.f2) + ' Hz' : '-';
    el.lblF3.textContent = formants.f3 > 0 ? Math.round(formants.f3) + ' Hz' : '-';

    const nearest = prosodyApi.findClosestVowel(formants.f1, formants.f2, currentSet().vowels, state.useBark);
    if (nearest && metrics.voiced) {
      el.nearestVowel.textContent = nearest.vowel.ipa + ' (' + nearest.vowel.example + ')';
      el.nearestDistance.textContent = 'dist: ' + nearest.distance.toFixed(state.useBark ? 2 : 0) + (state.useBark ? ' Bk' : ' Hz');
    } else {
      el.nearestVowel.textContent = '-';
      el.nearestDistance.textContent = 'dist: -';
    }

    if (fullWindow && fullWindow.length >= sampleRate * 0.25) {
      const rate = prosodyApi.estimateSyllableRate(fullWindow, sampleRate);
      el.rateLabel.textContent = 'Taxa: ' + rate.toFixed(1) + ' sil/s';
    } else {
      el.rateLabel.textContent = state.sourceMode === 'synth' ? 'Taxa: sustentada' : 'Taxa: - sil/s';
    }

    renderTrapezium();
    chartsApi.renderSpectrumCanvas(el.spectrumCanvas, formants);
    chartsApi.renderWaveformAndPitch(el.waveCanvas, el.pitchCanvas, frame, state.pitchHistory);
  }

  let synthSeed = 1001;
  function runSynthFrame(playAudioBurst) {
    synthSeed = (synthSeed + 17) >>> 0;
    const sr = 22050;
    const buf = synthApi.synthesizeBuffer({
      sampleRate: sr,
      length: playAudioBurst ? 11025 : 2048,
      f0: state.synthParams.f0,
      jitter: state.synthParams.jitter,
      shimmer: state.synthParams.shimmer,
      breathiness: state.synthParams.breathiness,
      vowel: state.selectedVowel,
      seed: synthSeed
    });
    const frame = buf.subarray(0, 2048);
    processAudioFrame(frame, sr, null);

    if (state.audioPlaying && playAudioBurst) {
      playBuffer(buf, sr);
    }
  }

  function playBuffer(samples, sampleRate) {
    try {
      if (!state.audioCtx) {
        const AudioCtor = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtor) return;
        state.audioCtx = new AudioCtor();
      }
      if (state.audioCtx.state === 'suspended') {
        state.audioCtx.resume();
      }
      const ab = state.audioCtx.createBuffer(1, samples.length, sampleRate);
      ab.copyToChannel(samples, 0);
      const src = state.audioCtx.createBufferSource();
      const gain = state.audioCtx.createGain();
      gain.gain.value = 0.25;
      src.buffer = ab;
      src.connect(gain);
      gain.connect(state.audioCtx.destination);
      src.start();
    } catch (e) {}
  }

  function stopSynthLoop() {
    if (state.synthTimer) {
      clearInterval(state.synthTimer);
      state.synthTimer = null;
    }
  }

  function startSynthLoop() {
    stopSynthLoop();
    runSynthFrame(false);
    state.synthTimer = setInterval(function () {
      if (state.sourceMode === 'synth') {
        runSynthFrame(state.audioPlaying);
      }
    }, 520);
  }

  async function startMic() {
    try {
      stopMic();
      stopSynthLoop();
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false }
      });
      const AudioCtor = window.AudioContext || window.webkitAudioContext;
      const ctx = new AudioCtor();
      const src = ctx.createMediaStreamSource(stream);

      state.mic.ctx = ctx;
      state.mic.stream = stream;
      state.smoother.reset();
      state.trail = [];
      state.pitchHistory = [];

      if (ctx.audioWorklet && typeof ctx.audioWorklet.addModule === 'function') {
        try {
          await ctx.audioWorklet.addModule('./js/audio-worklet.js');
          const workletNode = new AudioWorkletNode(ctx, 'pcm-ring-processor', {
            processorOptions: { frameSize: 2048, hopSize: 1024 }
          });
          workletNode.port.onmessage = function (ev) {
            processAudioFrame(ev.data, ctx.sampleRate, null);
          };
          src.connect(workletNode);
          workletNode.connect(ctx.destination);
          state.mic.node = workletNode;
          state.mic.mode = 'AudioWorklet';
        } catch (workletErr) {
          attachAnalyserFallback(ctx, src);
        }
      } else {
        attachAnalyserFallback(ctx, src);
      }

      el.btnStartMic.disabled = true;
      el.btnStopMic.disabled = false;
      el.micInfo.textContent = 'Ativo via ' + state.mic.mode + ' @ ' + ctx.sampleRate + ' Hz.';
      el.captureBadge.textContent = 'Mic: ' + state.mic.mode;
      showToast('Microfone ativado (' + state.mic.mode + ').');
    } catch (err) {
      el.micInfo.textContent = 'Erro ao acessar microfone: ' + err.message;
      showToast('Permissao de microfone negada ou indisponivel.');
    }
  }

  function attachAnalyserFallback(ctx, src) {
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 2048;
    src.connect(analyser);
    const buf = new Float32Array(analyser.fftSize);
    state.mic.analyser = analyser;
    state.mic.mode = 'AnalyserNode fallback';

    function tick() {
      if (!state.mic.analyser) return;
      analyser.getFloatTimeDomainData(buf);
      processAudioFrame(buf, ctx.sampleRate, null);
      state.mic.raf = requestAnimationFrame(tick);
    }
    state.mic.raf = requestAnimationFrame(tick);
  }

  function stopMic() {
    if (state.mic.raf) {
      cancelAnimationFrame(state.mic.raf);
      state.mic.raf = 0;
    }
    if (state.mic.node) {
      try { state.mic.node.disconnect(); } catch (e) {}
      state.mic.node = null;
    }
    state.mic.analyser = null;
    if (state.mic.stream) {
      state.mic.stream.getTracks().forEach(function (t) { t.stop(); });
      state.mic.stream = null;
    }
    if (state.mic.ctx) {
      try { state.mic.ctx.close(); } catch (e) {}
      state.mic.ctx = null;
    }
    el.btnStartMic.disabled = false;
    el.btnStopMic.disabled = true;
  }

  function parseWav(buffer) {
    const dv = new DataView(buffer);
    function tag(off) {
      return String.fromCharCode(
        dv.getUint8(off),
        dv.getUint8(off + 1),
        dv.getUint8(off + 2),
        dv.getUint8(off + 3)
      );
    }
    if (tag(0) !== 'RIFF' || tag(8) !== 'WAVE') {
      throw new Error('Arquivo WAV invalido.');
    }
    let pos = 12;
    let channels = 1;
    let sampleRate = 22050;
    let bitsPerSample = 16;
    let audioFormat = 1;
    let dataOff = -1;
    let dataLen = 0;

    while (pos + 8 <= dv.byteLength) {
      const id = tag(pos);
      const size = dv.getUint32(pos + 4, true);
      if (id === 'fmt ') {
        audioFormat = dv.getUint16(pos + 8, true);
        channels = dv.getUint16(pos + 10, true);
        sampleRate = dv.getUint32(pos + 12, true);
        bitsPerSample = dv.getUint16(pos + 22, true);
      } else if (id === 'data') {
        dataOff = pos + 8;
        dataLen = Math.min(size, dv.byteLength - dataOff);
        break;
      }
      pos += 8 + size + (size % 2);
    }
    if (dataOff < 0) throw new Error('Chunk de dados WAV ausente.');

    const bytesPerSample = bitsPerSample / 8;
    const totalFrames = Math.floor(dataLen / (bytesPerSample * channels));
    const mono = new Float32Array(totalFrames);

    for (let i = 0; i < totalFrames; i += 1) {
      let acc = 0;
      for (let ch = 0; ch < channels; ch += 1) {
        const off = dataOff + (i * channels + ch) * bytesPerSample;
        if (audioFormat === 3 && bitsPerSample === 32) {
          acc += dv.getFloat32(off, true);
        } else if (bitsPerSample === 16) {
          acc += dv.getInt16(off, true) / 32768;
        } else if (bitsPerSample === 8) {
          acc += (dv.getUint8(off) - 128) / 128;
        } else if (bitsPerSample === 24) {
          let val = dv.getUint8(off) | (dv.getUint8(off + 1) << 8) | (dv.getUint8(off + 2) << 16);
          if (val & 0x800000) val |= ~0xffffff;
          acc += val / 8388608;
        }
      }
      mono[i] = acc / channels;
    }
    return { samples: mono, sampleRate };
  }

  function analyzeWavAt(offset) {
    if (!state.wav.samples) return;
    const len = 2048;
    const clamped = Math.max(0, Math.min(state.wav.samples.length - len, offset));
    state.wav.offset = clamped;
    const frame = state.wav.samples.subarray(clamped, clamped + len);
    processAudioFrame(frame, state.wav.sampleRate, state.wav.samples);
    el.valWavPos.textContent = (clamped / state.wav.sampleRate).toFixed(2) + ' s';
    el.slWavPos.value = String(clamped);
  }

  function switchSource(mode) {
    state.sourceMode = mode;
    document.querySelectorAll('.source-tabs .tab-btn').forEach(function (btn) {
      if (btn.dataset.source) {
        btn.classList.toggle('active', btn.dataset.source === mode);
      }
    });
    el.synthPanel.classList.toggle('hidden', mode !== 'synth');
    el.micPanel.classList.toggle('hidden', mode !== 'mic');
    el.wavPanel.classList.toggle('hidden', mode !== 'wav');

    if (mode === 'synth') {
      stopMic();
      el.captureBadge.textContent = 'Fonte: Rosenberg';
      startSynthLoop();
    } else if (mode === 'mic') {
      stopSynthLoop();
      el.captureBadge.textContent = 'Fonte: Microfone';
    } else {
      stopMic();
      stopSynthLoop();
      el.captureBadge.textContent = 'Fonte: WAV';
    }
  }

  function renderDiary() {
    chartsApi.renderDiaryChart(el.diaryChartHost, state.diary);
    el.diaryList.replaceChildren();
    state.diary.slice().reverse().slice(0, 6).forEach(function (item) {
      const row = document.createElement('div');
      row.className = 'diary-row';

      const left = document.createElement('span');
      left.className = item.period === 'inicio' ? 'diary-tag-inicio' : 'diary-tag-fim';
      left.textContent = (item.period === 'inicio' ? 'INICIO' : 'FIM') + ' ' + item.timeLabel;

      const right = document.createElement('span');
      right.textContent = 'HNR ' + item.hnr.toFixed(1) + 'dB | J ' + item.jitterLocal.toFixed(2) + '% | S ' + item.shimmerLocal.toFixed(1) + '%';

      row.appendChild(left);
      row.appendChild(right);
      el.diaryList.appendChild(row);
    });
  }

  function saveSnapshot(period) {
    if (!state.lastMetrics || !state.lastMetrics.voiced) {
      showToast('Aguarde um trecho com voz ativa para registrar.');
      return;
    }
    const now = new Date();
    const entry = {
      period,
      timestamp: now.toISOString(),
      timeLabel: now.toTimeString().slice(0, 5),
      f0: state.lastMetrics.f0,
      hnr: state.lastMetrics.hnr,
      jitterLocal: state.lastMetrics.jitterLocal,
      shimmerLocal: state.lastMetrics.shimmerLocal,
      f1: state.lastFormants ? state.lastFormants.f1 : 0,
      f2: state.lastFormants ? state.lastFormants.f2 : 0
    };
    state.diary = prosodyApi.saveDiaryEntry(entry);
    renderDiary();
    showToast('Registro salvo (' + (period === 'inicio' ? 'Inicio' : 'Fim do dia') + ').');
  }

  function bindEvents() {
    document.querySelectorAll('.source-tabs .tab-btn').forEach(function (btn) {
      if (!btn.dataset.source) return;
      btn.addEventListener('click', function () {
        switchSource(btn.dataset.source);
      });
    });

    document.querySelectorAll('.seg-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.activeSetId = btn.dataset.set;
        document.querySelectorAll('.seg-btn').forEach(function (b) {
          b.classList.toggle('active', b === btn);
        });
        state.selectedVowel = currentSet().vowels[0];
        state.trail = [];
        renderVowelChips();
        if (state.sourceMode === 'synth') runSynthFrame(false);
        else renderTrapezium();
      });
    });

    el.btnScaleToggle.addEventListener('click', function () {
      state.useBark = !state.useBark;
      el.btnScaleToggle.textContent = 'Escala: ' + (state.useBark ? 'Bark' : 'Hz');
      renderTrapezium();
    });

    el.btnToggleAudio.addEventListener('click', function () {
      state.audioPlaying = !state.audioPlaying;
      el.btnToggleAudio.textContent = state.audioPlaying ? 'Silenciar' : 'Ouvir som';
      if (state.audioPlaying && state.sourceMode === 'synth') {
        runSynthFrame(true);
      }
    });

    el.slF0.addEventListener('input', function () {
      state.synthParams.f0 = Number(el.slF0.value);
      el.valF0.textContent = state.synthParams.f0 + ' Hz';
      if (state.sourceMode === 'synth') runSynthFrame(false);
    });
    el.slJitter.addEventListener('input', function () {
      state.synthParams.jitter = Number(el.slJitter.value);
      el.valJitter.textContent = state.synthParams.jitter.toFixed(1) + ' %';
      if (state.sourceMode === 'synth') runSynthFrame(false);
    });
    el.slShimmer.addEventListener('input', function () {
      state.synthParams.shimmer = Number(el.slShimmer.value);
      el.valShimmer.textContent = state.synthParams.shimmer.toFixed(1) + ' %';
      if (state.sourceMode === 'synth') runSynthFrame(false);
    });
    el.slBreath.addEventListener('input', function () {
      state.synthParams.breathiness = Number(el.slBreath.value);
      el.valBreath.textContent = state.synthParams.breathiness.toFixed(2);
      if (state.sourceMode === 'synth') runSynthFrame(false);
    });

    el.btnStartMic.addEventListener('click', startMic);
    el.btnStopMic.addEventListener('click', function () {
      stopMic();
      el.micInfo.textContent = 'Captura encerrada.';
    });

    el.inputWav.addEventListener('change', async function (e) {
      const file = e.target.files[0];
      e.target.value = '';
      if (!file) return;
      try {
        const parsed = parseWav(await file.arrayBuffer());
        if (parsed.samples.length < 2048) {
          throw new Error('WAV muito curto (minimo 2048 amostras).');
        }
        state.wav = { samples: parsed.samples, sampleRate: parsed.sampleRate, offset: 0, name: file.name };
        state.smoother.reset();
        state.trail = [];
        state.pitchHistory = [];
        el.slWavPos.max = String(Math.max(0, parsed.samples.length - 2048));
        el.slWavPos.value = '0';
        el.wavInfo.textContent = file.name + ' | ' + parsed.sampleRate + ' Hz | ' + (parsed.samples.length / parsed.sampleRate).toFixed(2) + ' s';
        switchSource('wav');
        analyzeWavAt(0);
      } catch (err) {
        showToast(err.message);
      }
    });

    el.slWavPos.addEventListener('input', function () {
      analyzeWavAt(Number(el.slWavPos.value));
    });
    el.btnWavStep.addEventListener('click', function () {
      if (!state.wav.samples) return;
      const next = (state.wav.offset + 2048) % Math.max(1, state.wav.samples.length - 2048);
      analyzeWavAt(next);
    });
    el.btnWavBack.addEventListener('click', function () {
      switchSource('synth');
    });

    el.btnSaveMorning.addEventListener('click', function () { saveSnapshot('inicio'); });
    el.btnSaveEvening.addEventListener('click', function () { saveSnapshot('fim'); });
    el.btnClearDiary.addEventListener('click', function () {
      state.diary = prosodyApi.clearDiary();
      renderDiary();
      showToast('Diario local limpo.');
    });
  }

  function init() {
    [
      'brandMark', 'captureBadge', 'btnToggleAudio', 'btnScaleToggle',
      'trapeziumHost', 'nearestVowel', 'nearestDistance', 'lblF1', 'lblF2',
      'lblF3', 'lblOrder', 'spectrumCanvas', 'waveCanvas', 'pitchCanvas',
      'rmsLabel', 'rateLabel', 'gatePill', 'mF0', 'mAperiod', 'mHnr',
      'mJitter', 'mRap', 'mShimmer', 'mApq3', 'synthPanel', 'micPanel',
      'wavPanel', 'vowelChips', 'slF0', 'valF0', 'slJitter', 'valJitter',
      'slShimmer', 'valShimmer', 'slBreath', 'valBreath', 'btnStartMic',
      'btnStopMic', 'micInfo', 'inputWav', 'wavInfo', 'slWavPos',
      'valWavPos', 'btnWavStep', 'btnWavBack', 'btnClearDiary',
      'btnSaveMorning', 'btnSaveEvening', 'diaryChartHost', 'diaryList', 'toast'
    ].forEach(function (id) { el[id] = byId(id); });

    buildBrandMark();
    renderVowelChips();
    renderDiary();
    bindEvents();
    startSynthLoop();
  }

  document.addEventListener('DOMContentLoaded', init);
})(window);
