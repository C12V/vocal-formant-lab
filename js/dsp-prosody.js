(function (global) {
  'use strict';

  const DIARY_KEY = 'vocal-formant-lab.diary.v1';

  function hzToSemitones(hz, refHz) {
    if (!hz || hz <= 0) return null;
    const base = refHz || 110;
    return 12 * Math.log2(hz / base);
  }

  function hzToBark(hz) {
    const safe = Math.max(1, hz);
    return 26.81 / (1 + 1960 / safe) - 0.53;
  }

  function makeBiquadHighpass(cutoffHz, sampleRate, q) {
    const w0 = (2 * Math.PI * cutoffHz) / sampleRate;
    const cosw = Math.cos(w0);
    const alpha = Math.sin(w0) / (2 * (q || 0.7071));
    const a0 = 1 + alpha;
    return {
      b0: ((1 + cosw) / 2) / a0,
      b1: -(1 + cosw) / a0,
      b2: ((1 + cosw) / 2) / a0,
      a1: (-2 * cosw) / a0,
      a2: (1 - alpha) / a0
    };
  }

  function makeBiquadLowpass(cutoffHz, sampleRate, q) {
    const w0 = (2 * Math.PI * cutoffHz) / sampleRate;
    const cosw = Math.cos(w0);
    const alpha = Math.sin(w0) / (2 * (q || 0.7071));
    const a0 = 1 + alpha;
    return {
      b0: ((1 - cosw) / 2) / a0,
      b1: (1 - cosw) / a0,
      b2: ((1 - cosw) / 2) / a0,
      a1: (-2 * cosw) / a0,
      a2: (1 - alpha) / a0
    };
  }

  function runBiquad(input, c) {
    const out = new Float32Array(input.length);
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let i = 0; i < input.length; i += 1) {
      const x0 = input[i];
      const y0 = c.b0 * x0 + c.b1 * x1 + c.b2 * x2 - c.a1 * y1 - c.a2 * y2;
      out[i] = y0;
      x2 = x1; x1 = x0; y2 = y1; y1 = y0;
    }
    return out;
  }

  function estimateSyllableRate(samples, sampleRate) {
    const duration = samples.length / sampleRate;
    if (duration < 0.25) return 0;

    const hp = makeBiquadHighpass(300, sampleRate, 0.7071);
    const lp = makeBiquadLowpass(Math.min(3000, sampleRate * 0.45), sampleRate, 0.7071);
    const band = runBiquad(runBiquad(samples, hp), lp);

    const step = Math.max(1, Math.floor(sampleRate * 0.01));
    const env = [];
    for (let i = 0; i < band.length; i += step) {
      let s = 0;
      const end = Math.min(band.length, i + step);
      for (let j = i; j < end; j += 1) s += band[j] * band[j];
      env.push(Math.sqrt(s / Math.max(1, end - i)));
    }

    const smooth = new Float32Array(env.length);
    for (let i = 0; i < env.length; i += 1) {
      let acc = 0;
      let cnt = 0;
      for (let k = -2; k <= 2; k += 1) {
        const idx = i + k;
        if (idx >= 0 && idx < env.length) {
          acc += env[idx];
          cnt += 1;
        }
      }
      smooth[i] = acc / cnt;
    }

    let maxEnv = 0;
    let sumEnv = 0;
    for (let i = 0; i < smooth.length; i += 1) {
      if (smooth[i] > maxEnv) maxEnv = smooth[i];
      sumEnv += smooth[i];
    }
    if (maxEnv < 0.01) return 0;

    const thresh = Math.max(maxEnv * 0.32, (sumEnv / smooth.length) * 1.15);
    const minDist = 12;
    let lastPeak = -minDist;
    let peaks = 0;
    for (let i = 1; i < smooth.length - 1; i += 1) {
      if (
        smooth[i] >= thresh &&
        smooth[i] >= smooth[i - 1] &&
        smooth[i] >= smooth[i + 1] &&
        i - lastPeak >= minDist
      ) {
        peaks += 1;
        lastPeak = i;
      }
    }
    return peaks / duration;
  }

  function acousticDistance(f1, f2, target, useBark) {
    if (useBark) {
      const df1 = hzToBark(f1) - hzToBark(target.f1);
      const df2 = hzToBark(f2) - hzToBark(target.f2);
      return Math.hypot(df1, df2);
    }
    return Math.hypot(f1 - target.f1, f2 - target.f2);
  }

  function findClosestVowel(f1, f2, vowels, useBark) {
    if (!f1 || !f2 || !vowels.length) return null;
    let best = vowels[0];
    let bestDist = Infinity;
    for (let i = 0; i < vowels.length; i += 1) {
      const d = acousticDistance(f1, f2, vowels[i], useBark);
      if (d < bestDist) {
        bestDist = d;
        best = vowels[i];
      }
    }
    return { vowel: best, distance: bestDist };
  }

  function loadDiary() {
    try {
      const raw = localStorage.getItem(DIARY_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch (e) {
      return [];
    }
  }

  function saveDiaryEntry(entry) {
    const entries = loadDiary();
    entries.push(entry);
    const trimmed = entries.slice(-24);
    try {
      localStorage.setItem(DIARY_KEY, JSON.stringify(trimmed));
    } catch (e) {}
    return trimmed;
  }

  function clearDiary() {
    try {
      localStorage.removeItem(DIARY_KEY);
    } catch (e) {}
    return [];
  }

  global.VL = global.VL || {};
  global.VL.prosody = {
    hzToSemitones,
    hzToBark,
    estimateSyllableRate,
    acousticDistance,
    findClosestVowel,
    loadDiary,
    saveDiaryEntry,
    clearDiary
  };
})(window);
