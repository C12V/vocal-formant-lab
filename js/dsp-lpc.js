(function (global) {
  'use strict';

  function makeLowpassBiquad(cutoffHz, sampleRate, q) {
    const w0 = (2 * Math.PI * cutoffHz) / sampleRate;
    const cosw = Math.cos(w0);
    const sinw = Math.sin(w0);
    const alpha = sinw / (2 * q);
    const a0 = 1 + alpha;
    return {
      b0: ((1 - cosw) / 2) / a0,
      b1: (1 - cosw) / a0,
      b2: ((1 - cosw) / 2) / a0,
      a1: (-2 * cosw) / a0,
      a2: (1 - alpha) / a0
    };
  }

  function applyBiquad(input, c) {
    const out = new Float64Array(input.length);
    let x1 = 0;
    let x2 = 0;
    let y1 = 0;
    let y2 = 0;
    for (let i = 0; i < input.length; i += 1) {
      const x0 = input[i];
      const y0 = c.b0 * x0 + c.b1 * x1 + c.b2 * x2 - c.a1 * y1 - c.a2 * y2;
      out[i] = y0;
      x2 = x1;
      x1 = x0;
      y2 = y1;
      y1 = y0;
    }
    return out;
  }

  function butterworthLowpass4(samples, sampleRate, cutoffHz) {
    const safeCutoff = Math.min(cutoffHz, sampleRate * 0.45);
    const s1 = makeLowpassBiquad(safeCutoff, sampleRate, 0.541196100146197);
    const s2 = makeLowpassBiquad(safeCutoff, sampleRate, 1.3065629648763765);
    return applyBiquad(applyBiquad(samples, s1), s2);
  }

  function decimateToTarget(samples, sampleRate, targetSr) {
    const target = targetSr || 10000;
    if (sampleRate <= target * 1.15) {
      return { data: Float64Array.from(samples), sampleRate };
    }
    const ratio = Math.max(1, Math.round(sampleRate / target));
    const newSr = sampleRate / ratio;
    const cutoff = Math.min(4500, 0.44 * newSr);
    const filtered = butterworthLowpass4(samples, sampleRate, cutoff);
    const outLen = Math.floor(filtered.length / ratio);
    const out = new Float64Array(outLen);
    for (let i = 0; i < outLen; i += 1) {
      out[i] = filtered[i * ratio];
    }
    return { data: out, sampleRate: newSr };
  }

  function preEmphasisAndHamming(samples, coeff) {
    const alpha = coeff === undefined ? 0.97 : coeff;
    const n = samples.length;
    const out = new Float64Array(n);
    out[0] = samples[0] * (0.54 - 0.46);
    for (let i = 1; i < n; i += 1) {
      const pe = samples[i] - alpha * samples[i - 1];
      const win = 0.54 - 0.46 * Math.cos((2 * Math.PI * i) / (n - 1));
      out[i] = pe * win;
    }
    return out;
  }

  function levinsonDurbin(samples, order) {
    const n = samples.length;
    const r = new Float64Array(order + 1);
    for (let k = 0; k <= order; k += 1) {
      let sum = 0;
      for (let i = 0; i < n - k; i += 1) {
        sum += samples[i] * samples[i + k];
      }
      r[k] = sum;
    }

    r[0] *= (1 + 1e-6);
    if (r[0] < 1e-12) {
      const coeffs = new Float64Array(order + 1);
      coeffs[0] = 1;
      return { coeffs, error: 0 };
    }

    let a = new Float64Array(order + 1);
    let next = new Float64Array(order + 1);
    a[0] = 1;
    let err = r[0];

    for (let i = 1; i <= order; i += 1) {
      let acc = r[i];
      for (let j = 1; j < i; j += 1) {
        acc += a[j] * r[i - j];
      }
      const k = -acc / err;
      next[0] = 1;
      for (let j = 1; j < i; j += 1) {
        next[j] = a[j] + k * a[i - j];
      }
      next[i] = k;
      const tmp = a;
      a = next;
      next = tmp;
      err *= (1 - k * k);
      if (err <= 1e-12) break;
    }

    return { coeffs: a, error: Math.max(1e-12, err) };
  }

  function durandKernerRoots(poly) {
    const deg = poly.length - 1;
    if (deg <= 0) return [];

    const rootsRe = new Float64Array(deg);
    const rootsIm = new Float64Array(deg);
    let radius = 0.9;
    for (let i = 1; i <= deg; i += 1) {
      radius = Math.max(radius, 1 + Math.abs(poly[i]));
    }
    radius = Math.min(radius, 1.4);

    // Offset initial angle to break conjugate symmetry during Weierstrass iteration.
    for (let i = 0; i < deg; i += 1) {
      const theta = (2 * Math.PI * i) / deg + 0.137;
      rootsRe[i] = radius * Math.cos(theta);
      rootsIm[i] = radius * Math.sin(theta);
    }

    for (let iter = 0; iter < 120; iter += 1) {
      let maxDelta = 0;
      for (let i = 0; i < deg; i += 1) {
        const zr = rootsRe[i];
        const zi = rootsIm[i];

        let pr = poly[0];
        let pi = 0;
        for (let k = 1; k <= deg; k += 1) {
          const npr = pr * zr - pi * zi + poly[k];
          const npi = pr * zi + pi * zr;
          pr = npr;
          pi = npi;
        }

        let dr = 1;
        let di = 0;
        for (let j = 0; j < deg; j += 1) {
          if (j === i) continue;
          const xr = zr - rootsRe[j];
          const xi = zi - rootsIm[j];
          const ndr = dr * xr - di * xi;
          const ndi = dr * xi + di * xr;
          dr = ndr;
          di = ndi;
        }

        const denom = dr * dr + di * di;
        if (denom < 1e-24) continue;
        const qr = (pr * dr + pi * di) / denom;
        const qi = (pi * dr - pr * di) / denom;
        rootsRe[i] -= qr;
        rootsIm[i] -= qi;
        const step = Math.hypot(qr, qi);
        if (step > maxDelta) maxDelta = step;
      }
      if (maxDelta < 1e-8) break;
    }

    const roots = [];
    for (let i = 0; i < deg; i += 1) {
      roots.push({ re: rootsRe[i], im: rootsIm[i] });
    }
    return roots;
  }

  function computeLpcSpectrum(coeffs, errorVar, sampleRate, nBins) {
    const bins = nBins || 256;
    const nyquist = sampleRate / 2;
    const freqs = new Float32Array(bins);
    const db = new Float32Array(bins);
    const gain = Math.sqrt(Math.max(1e-12, errorVar));

    for (let b = 0; b < bins; b += 1) {
      const f = (b / (bins - 1)) * nyquist;
      freqs[b] = f;
      const w = (2 * Math.PI * f) / sampleRate;
      let re = coeffs[0];
      let im = 0;
      for (let k = 1; k < coeffs.length; k += 1) {
        re += coeffs[k] * Math.cos(k * w);
        im -= coeffs[k] * Math.sin(k * w);
      }
      const mag = gain / Math.max(1e-6, Math.hypot(re, im));
      db[b] = 20 * Math.log10(mag);
    }
    return { freqs, db };
  }

  function computeMagnitudeSpectrum(samples, sampleRate, nBins) {
    const bins = nBins || 256;
    const n = Math.min(samples.length, 512);
    const nyquist = sampleRate / 2;
    const db = new Float32Array(bins);
    const freqs = new Float32Array(bins);
    for (let b = 0; b < bins; b += 1) {
      const f = (b / (bins - 1)) * nyquist;
      freqs[b] = f;
      const w = (2 * Math.PI * f) / sampleRate;
      let re = 0;
      let im = 0;
      for (let i = 0; i < n; i += 1) {
        const win = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (n - 1)));
        const s = samples[i] * win;
        re += s * Math.cos(w * i);
        im -= s * Math.sin(w * i);
      }
      const mag = Math.hypot(re, im) / (n * 0.25);
      db[b] = 20 * Math.log10(Math.max(1e-5, mag));
    }
    return { freqs, db };
  }

  function createMedianSmoother(size) {
    const win = size || 5;
    const h1 = [];
    const h2 = [];
    const h3 = [];

    function med(arr) {
      if (!arr.length) return 0;
      const sorted = arr.slice().sort(function (a, b) { return a - b; });
      return sorted[Math.floor(sorted.length / 2)];
    }

    return {
      push(f1, f2, f3) {
        if (f1 > 0) { h1.push(f1); if (h1.length > win) h1.shift(); }
        if (f2 > 0) { h2.push(f2); if (h2.length > win) h2.shift(); }
        if (f3 > 0) { h3.push(f3); if (h3.length > win) h3.shift(); }
        return { f1: med(h1), f2: med(h2), f3: med(h3) };
      },
      reset() {
        h1.length = 0;
        h2.length = 0;
        h3.length = 0;
      }
    };
  }

  function estimateFormants(frame, sampleRate, f0Hint) {
    const dec = decimateToTarget(frame, sampleRate, 10000);
    const sig = preEmphasisAndHamming(dec.data, 0.97);
    const order = f0Hint > 180 ? 10 : 12;
    const lpc = levinsonDurbin(sig, order);
    const roots = durandKernerRoots(lpc.coeffs);

    const candidates = [];
    for (let i = 0; i < roots.length; i += 1) {
      const r = roots[i];
      if (r.im <= 1e-6) continue;
      const angle = Math.atan2(r.im, r.re);
      const mag = Math.min(0.999999, Math.hypot(r.re, r.im));
      const freq = (angle * dec.sampleRate) / (2 * Math.PI);
      const bw = -(dec.sampleRate / Math.PI) * Math.log(mag);
      if (freq >= 180 && freq <= 4200 && bw > 10 && bw < 500) {
        candidates.push({ freq, bw });
      }
    }

    candidates.sort(function (a, b) { return a.freq - b.freq; });
    const lpcSpec = computeLpcSpectrum(lpc.coeffs, lpc.error, dec.sampleRate, 200);
    const fftSpec = computeMagnitudeSpectrum(dec.data, dec.sampleRate, 200);

    return {
      order,
      sampleRate: dec.sampleRate,
      f1: candidates[0] ? candidates[0].freq : 0,
      f2: candidates[1] ? candidates[1].freq : 0,
      f3: candidates[2] ? candidates[2].freq : 0,
      bw1: candidates[0] ? candidates[0].bw : 0,
      bw2: candidates[1] ? candidates[1].bw : 0,
      bw3: candidates[2] ? candidates[2].bw : 0,
      candidates,
      lpcSpec,
      fftSpec
    };
  }

  global.VL = global.VL || {};
  global.VL.lpc = {
    butterworthLowpass4,
    decimateToTarget,
    preEmphasisAndHamming,
    levinsonDurbin,
    durandKernerRoots,
    computeLpcSpectrum,
    createMedianSmoother,
    estimateFormants
  };
})(window);
