(function (global) {
  'use strict';

  function makeResonator(freqHz, bwHz, sampleRate) {
    const r = Math.exp((-Math.PI * bwHz) / sampleRate);
    const theta = (2 * Math.PI * freqHz) / sampleRate;
    const a1 = -2 * r * Math.cos(theta);
    const a2 = r * r;
    const b0 = 1 + a1 + a2;
    return { b0, a1, a2, y1: 0, y2: 0 };
  }

  function stepResonator(res, x) {
    const y = res.b0 * x - res.a1 * res.y1 - res.a2 * res.y2;
    res.y2 = res.y1;
    res.y1 = y;
    return y;
  }

  function rosenbergPulse(phase, oq, sq) {
    const open = oq || 0.4;
    const close = sq || 0.16;
    if (phase < open) {
      return 0.5 * (1 - Math.cos((Math.PI * phase) / open));
    }
    if (phase < open + close) {
      return Math.cos((Math.PI * (phase - open)) / (2 * close));
    }
    return 0;
  }

  function createRng(seed) {
    let s = (seed || 1337) >>> 0;
    return function () {
      s = (1664525 * s + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  function synthesizeBuffer(params) {
    const sr = params.sampleRate || 22050;
    const length = params.length || 2048;
    const f0 = Math.max(65, Math.min(500, params.f0 || 140));
    const jitterPct = Math.max(0, Math.min(12, params.jitter || 0));
    const shimmerPct = Math.max(0, Math.min(20, params.shimmer || 0));
    const breathiness = Math.max(0, Math.min(0.6, params.breathiness || 0));
    const v = params.vowel || { f1: 770, f2: 1290, f3: 2490, bw1: 85, bw2: 115, bw3: 150 };
    const rng = createRng(params.seed || 4242);

    const r1 = makeResonator(v.f1, v.bw1 || 80, sr);
    const r2 = makeResonator(v.f2, v.bw2 || 105, sr);
    const r3 = makeResonator(v.f3, v.bw3 || 140, sr);

    const out = new Float32Array(length);
    const warmup = 400;
    let phase = 0;
    let cycleF0 = f0;
    let cycleAmp = 1;
    let prevFlow = 0;

    for (let i = -warmup; i < length; i += 1) {
      const flow = rosenbergPulse(phase, 0.42, 0.16) * cycleAmp;
      const deriv = flow - prevFlow;
      prevFlow = flow;
      const noise = (rng() * 2 - 1) * breathiness * 0.28;
      let y = deriv + noise;
      y = stepResonator(r1, y);
      y = stepResonator(r2, y);
      y = stepResonator(r3, y);
      if (i >= 0) {
        out[i] = y;
      }

      phase += cycleF0 / sr;
      if (phase >= 1) {
        phase -= 1;
        const jFrac = (rng() * 2 - 1) * (jitterPct / 100) * 1.4;
        const sFrac = (rng() * 2 - 1) * (shimmerPct / 100) * 1.4;
        cycleF0 = Math.max(60, f0 * (1 + jFrac));
        cycleAmp = Math.max(0.25, 1 + sFrac);
      }
    }

    let peak = 0;
    for (let i = 0; i < length; i += 1) {
      const a = Math.abs(out[i]);
      if (a > peak) peak = a;
    }
    const scale = peak > 1e-6 ? 0.65 / peak : 1;
    for (let i = 0; i < length; i += 1) {
      out[i] *= scale;
    }
    return out;
  }

  global.VL = global.VL || {};
  global.VL.synth = {
    rosenbergPulse,
    makeResonator,
    synthesizeBuffer
  };
})(window);
