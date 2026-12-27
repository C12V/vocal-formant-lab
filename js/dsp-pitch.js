(function (global) {
  'use strict';

  function computeRms(frame) {
    let sum = 0;
    for (let i = 0; i < frame.length; i += 1) {
      sum += frame[i] * frame[i];
    }
    return Math.sqrt(sum / Math.max(1, frame.length));
  }

  function removeMean(frame) {
    let mean = 0;
    for (let i = 0; i < frame.length; i += 1) mean += frame[i];
    mean /= Math.max(1, frame.length);
    const out = new Float64Array(frame.length);
    for (let i = 0; i < frame.length; i += 1) out[i] = frame[i] - mean;
    return out;
  }

  function parabolicRefine(arr, idx) {
    if (idx <= 0 || idx >= arr.length - 1) return idx;
    const s0 = arr[idx - 1];
    const s1 = arr[idx];
    const s2 = arr[idx + 1];
    const denom = 2 * (2 * s1 - s2 - s0);
    if (Math.abs(denom) < 1e-12) return idx;
    return idx + (s0 - s2) / denom;
  }

  function computeYin(frame, sampleRate, fMin, fMax) {
    const minF = fMin || 65;
    const maxF = fMax || 600;
    const tauMin = Math.max(2, Math.floor(sampleRate / maxF));
    const maxLag = Math.min(Math.floor(frame.length / 2), Math.floor(sampleRate / minF));
    const rms = computeRms(frame);

    if (maxLag <= tauMin + 2 || rms < 0.004) {
      return { f0: 0, aperiodicity: 1, tau: 0, rms, voiced: false };
    }

    const x = removeMean(frame);
    const winLen = frame.length - maxLag;
    const diff = new Float64Array(maxLag + 1);
    const cmnd = new Float64Array(maxLag + 1);
    cmnd[0] = 1;

    let runningSum = 0;
    for (let tau = 1; tau <= maxLag; tau += 1) {
      let s = 0;
      for (let i = 0; i < winLen; i += 1) {
        const d = x[i] - x[i + tau];
        s += d * d;
      }
      diff[tau] = s;
      runningSum += s;
      cmnd[tau] = runningSum > 0 ? (s * tau) / runningSum : 1;
    }

    const threshold = 0.15;
    let tauEstimate = -1;
    for (let tau = tauMin; tau < maxLag; tau += 1) {
      if (cmnd[tau] < threshold) {
        while (tau + 1 < maxLag && cmnd[tau + 1] < cmnd[tau]) {
          tau += 1;
        }
        tauEstimate = tau;
        break;
      }
    }

    if (tauEstimate === -1) {
      let minVal = Infinity;
      tauEstimate = tauMin;
      for (let tau = tauMin; tau <= maxLag; tau += 1) {
        if (cmnd[tau] < minVal) {
          minVal = cmnd[tau];
          tauEstimate = tau;
        }
      }
    }

    const aperiodicity = cmnd[tauEstimate];
    const refinedTau = parabolicRefine(cmnd, tauEstimate);
    const f0 = refinedTau > 0 ? sampleRate / refinedTau : 0;
    const voiced = rms >= 0.012 && aperiodicity < 0.25 && f0 >= minF && f0 <= maxF;

    return { f0: voiced ? f0 : 0, rawF0: f0, aperiodicity, tau: refinedTau, rms, voiced };
  }

  function extractCycleMetrics(frame, sampleRate, f0) {
    if (!f0 || f0 <= 0) {
      return { jitterLocal: 0, jitterRap: 0, shimmerLocal: 0, shimmerApq3: 0, cycles: 0 };
    }
    const x = removeMean(frame);
    const expectedT = sampleRate / f0;
    const margin = Math.max(2, Math.round(expectedT * 0.28));

    let firstPeak = 0;
    let firstVal = -Infinity;
    const searchInit = Math.min(x.length - 1, Math.round(expectedT * 1.1));
    for (let i = 1; i < searchInit; i += 1) {
      if (x[i] > firstVal) {
        firstVal = x[i];
        firstPeak = i;
      }
    }

    const peaks = [parabolicRefine(x, firstPeak)];
    const amps = [];
    let pos = firstPeak;

    while (pos + expectedT - margin < x.length - 2) {
      const start = Math.max(pos + 2, Math.floor(pos + expectedT - margin));
      const end = Math.min(x.length - 2, Math.ceil(pos + expectedT + margin));
      if (end <= start) break;
      let bestIdx = start;
      let bestVal = -Infinity;
      let minVal = Infinity;
      for (let i = start; i <= end; i += 1) {
        if (x[i] > bestVal) {
          bestVal = x[i];
          bestIdx = i;
        }
        if (x[i] < minVal) minVal = x[i];
      }
      const refIdx = parabolicRefine(x, bestIdx);
      peaks.push(refIdx);
      const localMinStart = Math.max(pos, bestIdx - Math.round(expectedT * 0.6));
      let valley = Infinity;
      for (let i = localMinStart; i < bestIdx; i += 1) {
        if (x[i] < valley) valley = x[i];
      }
      const p2p = Number.isFinite(valley) ? (bestVal - valley) : (bestVal - minVal);
      amps.push(Math.max(1e-6, p2p));
      pos = bestIdx;
    }

    const periods = [];
    for (let i = 1; i < peaks.length; i += 1) {
      const dt = peaks[i] - peaks[i - 1];
      if (dt > expectedT * 0.6 && dt < expectedT * 1.4) {
        periods.push(dt);
      }
    }

    if (periods.length < 4 || amps.length < 4) {
      return { jitterLocal: 0, jitterRap: 0, shimmerLocal: 0, shimmerApq3: 0, cycles: periods.length };
    }

    const meanT = periods.reduce(function (a, b) { return a + b; }, 0) / periods.length;
    let absDiffT = 0;
    for (let i = 0; i < periods.length - 1; i += 1) {
      absDiffT += Math.abs(periods[i] - periods[i + 1]);
    }
    const jitterLocal = (absDiffT / (periods.length - 1)) / meanT * 100;

    let rapSum = 0;
    for (let i = 1; i < periods.length - 1; i += 1) {
      const avg3 = (periods[i - 1] + periods[i] + periods[i + 1]) / 3;
      rapSum += Math.abs(periods[i] - avg3);
    }
    const jitterRap = (rapSum / (periods.length - 2)) / meanT * 100;

    const meanA = amps.reduce(function (a, b) { return a + b; }, 0) / amps.length;
    let absDiffA = 0;
    for (let i = 0; i < amps.length - 1; i += 1) {
      absDiffA += Math.abs(amps[i] - amps[i + 1]);
    }
    const shimmerLocal = (absDiffA / (amps.length - 1)) / meanA * 100;

    let apq3Sum = 0;
    for (let i = 1; i < amps.length - 1; i += 1) {
      const avg3 = (amps[i - 1] + amps[i] + amps[i + 1]) / 3;
      apq3Sum += Math.abs(amps[i] - avg3);
    }
    const shimmerApq3 = (apq3Sum / (amps.length - 2)) / meanA * 100;

    return {
      jitterLocal: Math.min(25, jitterLocal),
      jitterRap: Math.min(20, jitterRap),
      shimmerLocal: Math.min(35, shimmerLocal),
      shimmerApq3: Math.min(30, shimmerApq3),
      cycles: periods.length
    };
  }

  function computeHnrBoersma(frame, sampleRate, f0Hint) {
    const n = frame.length;
    if (n < 64) return 0;
    const x = removeMean(frame);
    const w = new Float64Array(n);
    const xw = new Float64Array(n);
    for (let i = 0; i < n; i += 1) {
      const hann = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (n - 1)));
      w[i] = hann;
      xw[i] = x[i] * hann;
    }

    let rx0 = 0;
    let rw0 = 0;
    for (let i = 0; i < n; i += 1) {
      rx0 += xw[i] * xw[i];
      rw0 += w[i] * w[i];
    }
    if (rx0 < 1e-10 || rw0 < 1e-10) return 0;

    const tauMin = f0Hint > 0
      ? Math.max(2, Math.floor((sampleRate / f0Hint) * 0.78))
      : Math.max(2, Math.floor(sampleRate / 550));
    const tauMax = f0Hint > 0
      ? Math.min(Math.floor(n * 0.75), Math.ceil((sampleRate / f0Hint) * 1.25))
      : Math.min(Math.floor(n * 0.75), Math.floor(sampleRate / 65));

    // Boersma normalization divides signal ACF by Hann window ACF to cancel ~10 dB tapering bias.
    let bestR = 0;
    for (let tau = tauMin; tau <= tauMax; tau += 1) {
      let rx = 0;
      let rw = 0;
      const lim = n - tau;
      for (let i = 0; i < lim; i += 1) {
        rx += xw[i] * xw[i + tau];
        rw += w[i] * w[i + tau];
      }
      const winNorm = rw / rw0;
      if (winNorm < 0.1) continue;
      const rNorm = (rx / rx0) / winNorm;
      if (rNorm > bestR) bestR = rNorm;
    }

    const rClamped = Math.max(0.0001, Math.min(0.9999, bestR));
    return 10 * Math.log10(rClamped / (1 - rClamped));
  }

  function analyzeFrame(frame, sampleRate) {
    const yin = computeYin(frame, sampleRate, 65, 600);
    if (!yin.voiced) {
      return {
        voiced: false,
        f0: 0,
        rms: yin.rms,
        aperiodicity: yin.aperiodicity,
        jitterLocal: 0,
        jitterRap: 0,
        shimmerLocal: 0,
        shimmerApq3: 0,
        hnr: 0,
        cycles: 0
      };
    }
    const pert = extractCycleMetrics(frame, sampleRate, yin.f0);
    const hnr = computeHnrBoersma(frame, sampleRate, yin.f0);
    return {
      voiced: true,
      f0: yin.f0,
      rms: yin.rms,
      aperiodicity: yin.aperiodicity,
      jitterLocal: pert.jitterLocal,
      jitterRap: pert.jitterRap,
      shimmerLocal: pert.shimmerLocal,
      shimmerApq3: pert.shimmerApq3,
      hnr,
      cycles: pert.cycles
    };
  }

  global.VL = global.VL || {};
  global.VL.pitch = {
    computeRms,
    computeYin,
    extractCycleMetrics,
    computeHnrBoersma,
    analyzeFrame
  };
})(window);
