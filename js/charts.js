(function (global) {
  'use strict';

  const SVG_NS = 'http://www.w3.org/2000/svg';

  function elSvg(tag, attrs) {
    const node = document.createElementNS(SVG_NS, tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        node.setAttribute(k, String(attrs[k]));
      });
    }
    return node;
  }

  function renderVowelTrapezium(container, options) {
    const width = 560;
    const height = 380;
    const pad = { top: 34, right: 32, bottom: 48, left: 60 };
    const plotW = width - pad.left - pad.right;
    const plotH = height - pad.top - pad.bottom;

    const useBark = Boolean(options.useBark);
    const vowels = options.vowels || [];
    const live = options.live || { f1: 0, f2: 0 };
    const trail = options.trail || [];
    const selectedSymbol = options.selectedSymbol || '';
    const onSelect = options.onSelect;
    const toBark = global.VL.prosody.hzToBark;

    const f2Min = useBark ? toBark(600) : 600;
    const f2Max = useBark ? toBark(2600) : 2600;
    const f1Min = useBark ? toBark(220) : 220;
    const f1Max = useBark ? toBark(920) : 920;

    function mapX(f2Hz) {
      const v = useBark ? toBark(f2Hz) : f2Hz;
      const t = (f2Max - v) / (f2Max - f2Min);
      return pad.left + Math.max(0, Math.min(1, t)) * plotW;
    }

    function mapY(f1Hz) {
      const v = useBark ? toBark(f1Hz) : f1Hz;
      const t = (v - f1Min) / (f1Max - f1Min);
      return pad.top + Math.max(0, Math.min(1, t)) * plotH;
    }

    const svg = elSvg('svg', {
      viewBox: '0 0 ' + width + ' ' + height,
      class: 'trapezium-svg',
      role: 'img',
      'aria-label': 'Trapezio vocalico F2 por F1'
    });

    svg.appendChild(elSvg('rect', {
      x: pad.left,
      y: pad.top,
      width: plotW,
      height: plotH,
      rx: 6,
      fill: '#0d121a',
      stroke: '#243041'
    }));

    const xTicks = useBark ? [7, 9, 11, 13, 15] : [2500, 2000, 1500, 1000, 700];
    xTicks.forEach(function (val) {
      const x = useBark
        ? pad.left + ((f2Max - val) / (f2Max - f2Min)) * plotW
        : mapX(val);
      if (x < pad.left - 1 || x > pad.left + plotW + 1) return;
      svg.appendChild(elSvg('line', {
        x1: x, y1: pad.top, x2: x, y2: pad.top + plotH,
        stroke: '#1b2533', 'stroke-dasharray': '3,4'
      }));
      const lbl = elSvg('text', {
        x, y: pad.top + plotH + 18,
        'text-anchor': 'middle',
        fill: '#7e90a8',
        'font-size': 11,
        'font-family': 'ui-monospace, monospace'
      });
      lbl.textContent = useBark ? val + ' Bk' : String(val);
      svg.appendChild(lbl);
    });

    const yTicks = useBark ? [3, 4, 5, 6, 7, 8] : [250, 400, 550, 700, 850];
    yTicks.forEach(function (val) {
      const y = useBark
        ? pad.top + ((val - f1Min) / (f1Max - f1Min)) * plotH
        : mapY(val);
      if (y < pad.top - 1 || y > pad.top + plotH + 1) return;
      svg.appendChild(elSvg('line', {
        x1: pad.left, y1: y, x2: pad.left + plotW, y2: y,
        stroke: '#1b2533', 'stroke-dasharray': '3,4'
      }));
      const lbl = elSvg('text', {
        x: pad.left - 8, y: y + 4,
        'text-anchor': 'end',
        fill: '#7e90a8',
        'font-size': 11,
        'font-family': 'ui-monospace, monospace'
      });
      lbl.textContent = useBark ? val + ' Bk' : String(val);
      svg.appendChild(lbl);
    });

    const xTitle = elSvg('text', {
      x: pad.left + plotW / 2,
      y: height - 10,
      'text-anchor': 'middle',
      fill: '#9fb0c5',
      'font-size': 11,
      'font-family': 'ui-monospace, monospace'
    });
    xTitle.textContent = 'F2 invertido (' + (useBark ? 'Bark' : 'Hz') + ')  <- anterior | posterior ->';
    svg.appendChild(xTitle);

    const yTitle = elSvg('text', {
      x: 16,
      y: pad.top + plotH / 2,
      'text-anchor': 'middle',
      fill: '#9fb0c5',
      'font-size': 11,
      'font-family': 'ui-monospace, monospace',
      transform: 'rotate(-90 16 ' + (pad.top + plotH / 2) + ')'
    });
    yTitle.textContent = 'F1 invertido (' + (useBark ? 'Bark' : 'Hz') + ')  fechada <- | -> aberta';
    svg.appendChild(yTitle);

    if (vowels.length >= 3) {
      const hullPts = vowels.map(function (v) {
        return mapX(v.f2).toFixed(1) + ',' + mapY(v.f1).toFixed(1);
      }).join(' ');
      svg.appendChild(elSvg('polygon', {
        points: hullPts,
        fill: 'rgba(34, 211, 238, 0.04)',
        stroke: 'rgba(34, 211, 238, 0.25)',
        'stroke-width': 1.5
      }));
    }

    vowels.forEach(function (v) {
      const cx = mapX(v.f2);
      const cy = mapY(v.f1);
      const rx = Math.max(16, Math.abs(mapX(v.f2 - v.sdF2) - mapX(v.f2 + v.sdF2)) / 2);
      const ry = Math.max(13, Math.abs(mapY(v.f1 + v.sdF1) - mapY(v.f1 - v.sdF1)) / 2);
      const isSelected = v.symbol === selectedSymbol;

      const g = elSvg('g', { class: 'vowel-node', role: 'button', tabindex: '0' });
      g.appendChild(elSvg('ellipse', {
        cx, cy, rx, ry,
        fill: isSelected ? 'rgba(251, 191, 36, 0.20)' : 'rgba(52, 211, 153, 0.08)',
        stroke: isSelected ? '#fbbf24' : 'rgba(52, 211, 153, 0.55)',
        'stroke-width': isSelected ? 2 : 1.2
      }));

      const txt = elSvg('text', {
        x: cx, y: cy + 5,
        'text-anchor': 'middle',
        fill: isSelected ? '#fef08a' : '#e2e8f0',
        'font-size': 15,
        'font-weight': 700,
        'font-family': 'ui-sans-serif, system-ui, sans-serif'
      });
      txt.textContent = v.ipa;
      g.appendChild(txt);

      const ex = elSvg('text', {
        x: cx, y: cy + ry + 11,
        'text-anchor': 'middle',
        fill: '#7e90a8',
        'font-size': 10,
        'font-family': 'ui-monospace, monospace'
      });
      ex.textContent = v.example;
      g.appendChild(ex);

      if (typeof onSelect === 'function') {
        g.addEventListener('click', function () { onSelect(v); });
        g.addEventListener('keydown', function (e) {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onSelect(v);
          }
        });
      }
      svg.appendChild(g);
    });

    if (trail.length > 1) {
      const pts = trail.map(function (p) {
        return mapX(p.f2).toFixed(1) + ',' + mapY(p.f1).toFixed(1);
      }).join(' ');
      svg.appendChild(elSvg('polyline', {
        points: pts,
        fill: 'none',
        stroke: 'rgba(34, 211, 238, 0.55)',
        'stroke-width': 2,
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round'
      }));
    }

    if (live.f1 > 0 && live.f2 > 0) {
      const lx = mapX(live.f2);
      const ly = mapY(live.f1);
      svg.appendChild(elSvg('line', {
        x1: pad.left, y1: ly, x2: pad.left + plotW, y2: ly,
        stroke: 'rgba(34, 211, 238, 0.25)', 'stroke-width': 1
      }));
      svg.appendChild(elSvg('line', {
        x1: lx, y1: pad.top, x2: lx, y2: pad.top + plotH,
        stroke: 'rgba(34, 211, 238, 0.25)', 'stroke-width': 1
      }));
      svg.appendChild(elSvg('circle', {
        cx: lx, cy: ly, r: 9,
        fill: 'rgba(34, 211, 238, 0.25)',
        stroke: '#22d3ee',
        'stroke-width': 2
      }));
      svg.appendChild(elSvg('circle', {
        cx: lx, cy: ly, r: 3.5,
        fill: '#ffffff'
      }));
    }

    container.replaceChildren(svg);
  }

  function renderSpectrumCanvas(canvas, formants) {
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    ctx.fillStyle = '#0b1017';
    ctx.fillRect(0, 0, w, h);

    const padL = 36;
    const padB = 22;
    const padT = 16;
    const plotW = w - padL - 12;
    const plotH = h - padB - padT;

    ctx.strokeStyle = '#1d2736';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i += 1) {
      const y = padT + (i / 4) * plotH;
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(padL + plotW, y);
      ctx.stroke();
    }

    if (!formants || !formants.lpcSpec) return;

    const maxFreq = Math.min(4500, formants.sampleRate / 2);
    const xOf = function (f) { return padL + (f / maxFreq) * plotW; };

    function drawCurve(spec, color, lineWidth, fill) {
      const db = spec.db;
      const freqs = spec.freqs;
      let maxDb = -Infinity;
      let minDb = Infinity;
      for (let i = 0; i < db.length; i += 1) {
        if (freqs[i] > maxFreq) break;
        if (db[i] > maxDb) maxDb = db[i];
        if (db[i] < minDb) minDb = db[i];
      }
      const span = Math.max(25, maxDb - minDb);
      const yOf = function (val) { return padT + ((maxDb - val) / span) * plotH; };

      ctx.beginPath();
      let started = false;
      for (let i = 0; i < db.length; i += 1) {
        if (freqs[i] > maxFreq) break;
        const x = xOf(freqs[i]);
        const y = yOf(db[i]);
        if (!started) { ctx.moveTo(x, y); started = true; }
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = color;
      ctx.lineWidth = lineWidth;
      ctx.stroke();

      if (fill && started) {
        ctx.lineTo(xOf(Math.min(maxFreq, freqs[freqs.length - 1])), padT + plotH);
        ctx.lineTo(padL, padT + plotH);
        ctx.closePath();
        ctx.fillStyle = fill;
        ctx.fill();
      }
    }

    if (formants.fftSpec) {
      drawCurve(formants.fftSpec, 'rgba(34, 211, 238, 0.55)', 1.2, 'rgba(34, 211, 238, 0.08)');
    }
    drawCurve(formants.lpcSpec, '#fbbf24', 2.2, null);

    [
      { label: 'F1', hz: formants.f1, color: '#34d399' },
      { label: 'F2', hz: formants.f2, color: '#22d3ee' },
      { label: 'F3', hz: formants.f3, color: '#fb7185' }
    ].forEach(function (m) {
      if (!m.hz || m.hz > maxFreq) return;
      const x = xOf(m.hz);
      ctx.strokeStyle = m.color;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(x, padT);
      ctx.lineTo(x, padT + plotH);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = m.color;
      ctx.font = 'bold 10px ui-monospace, monospace';
      ctx.fillText(m.label + ' ' + Math.round(m.hz), Math.min(w - 58, x + 3), padT + 11);
    });

    ctx.fillStyle = '#7e90a8';
    ctx.font = '10px ui-monospace, monospace';
    [0, 1000, 2000, 3000, 4000].forEach(function (f) {
      if (f > maxFreq) return;
      ctx.fillText(f === 0 ? '0' : (f / 1000) + 'k', xOf(f) - 6, h - 6);
    });
    ctx.fillText('dB', 8, padT + 10);
  }

  function renderWaveformAndPitch(waveCanvas, pitchCanvas, samples, pitchHistory) {
    const wCtx = waveCanvas.getContext('2d');
    const ww = waveCanvas.width;
    const wh = waveCanvas.height;
    wCtx.fillStyle = '#0b1017';
    wCtx.fillRect(0, 0, ww, wh);
    wCtx.strokeStyle = '#1d2736';
    wCtx.beginPath();
    wCtx.moveTo(0, wh / 2);
    wCtx.lineTo(ww, wh / 2);
    wCtx.stroke();

    if (samples && samples.length) {
      const showLen = Math.min(samples.length, 640);
      wCtx.strokeStyle = '#22d3ee';
      wCtx.lineWidth = 1.6;
      wCtx.beginPath();
      for (let i = 0; i < showLen; i += 1) {
        const x = (i / (showLen - 1)) * ww;
        const y = wh / 2 - samples[i] * (wh * 0.42);
        if (i === 0) wCtx.moveTo(x, y);
        else wCtx.lineTo(x, y);
      }
      wCtx.stroke();
    }

    const pCtx = pitchCanvas.getContext('2d');
    const pw = pitchCanvas.width;
    const ph = pitchCanvas.height;
    pCtx.fillStyle = '#0b1017';
    pCtx.fillRect(0, 0, pw, ph);

    const stMin = -8;
    const stMax = 24;
    pCtx.strokeStyle = '#1d2736';
    [0, 12].forEach(function (st) {
      const y = ph - ((st - stMin) / (stMax - stMin)) * ph;
      pCtx.beginPath();
      pCtx.moveTo(0, y);
      pCtx.lineTo(pw, y);
      pCtx.stroke();
      pCtx.fillStyle = '#64748b';
      pCtx.font = '10px ui-monospace, monospace';
      pCtx.fillText((st >= 0 ? '+' : '') + st + ' st', 6, y - 3);
    });

    if (pitchHistory && pitchHistory.length > 1) {
      pCtx.strokeStyle = '#34d399';
      pCtx.lineWidth = 2;
      pCtx.beginPath();
      let penDown = false;
      for (let i = 0; i < pitchHistory.length; i += 1) {
        const st = pitchHistory[i];
        if (st === null || st === undefined) {
          penDown = false;
          continue;
        }
        const x = (i / Math.max(1, pitchHistory.length - 1)) * pw;
        const clamped = Math.max(stMin, Math.min(stMax, st));
        const y = ph - ((clamped - stMin) / (stMax - stMin)) * ph;
        if (!penDown) { pCtx.moveTo(x, y); penDown = true; }
        else pCtx.lineTo(x, y);
      }
      pCtx.stroke();
    }
  }

  function renderDiaryChart(container, entries) {
    const w = 320;
    const h = 110;
    const svg = elSvg('svg', { viewBox: '0 0 ' + w + ' ' + h, class: 'diary-svg' });
    svg.appendChild(elSvg('rect', { width: w, height: h, rx: 6, fill: '#0b1017', stroke: '#1d2736' }));

    const morning = entries.filter(function (e) { return e.period === 'inicio'; });
    const evening = entries.filter(function (e) { return e.period === 'fim'; });

    function avg(arr, key) {
      if (!arr.length) return 0;
      return arr.reduce(function (a, b) { return a + (b[key] || 0); }, 0) / arr.length;
    }

    const metrics = [
      { label: 'HNR dB', m: avg(morning, 'hnr'), e: avg(evening, 'hnr'), max: 35 },
      { label: 'Jitter %', m: avg(morning, 'jitterLocal'), e: avg(evening, 'jitterLocal'), max: 6 },
      { label: 'Shim %', m: avg(morning, 'shimmerLocal'), e: avg(evening, 'shimmerLocal'), max: 14 }
    ];

    metrics.forEach(function (item, idx) {
      const baseX = 22 + idx * 102;
      const barW = 28;
      const maxH = 66;
      const mH = Math.max(2, Math.min(maxH, (item.m / item.max) * maxH));
      const eH = Math.max(2, Math.min(maxH, (item.e / item.max) * maxH));

      svg.appendChild(elSvg('rect', {
        x: baseX, y: 84 - mH, width: barW, height: mH, rx: 3,
        fill: morning.length ? '#34d399' : '#243041'
      }));
      svg.appendChild(elSvg('rect', {
        x: baseX + barW + 6, y: 84 - eH, width: barW, height: eH, rx: 3,
        fill: evening.length ? '#fbbf24' : '#243041'
      }));

      const lbl = elSvg('text', {
        x: baseX + barW + 3, y: 100,
        'text-anchor': 'middle', fill: '#94a3b8',
        'font-size': 10, 'font-family': 'ui-monospace, monospace'
      });
      lbl.textContent = item.label;
      svg.appendChild(lbl);
    });

    container.replaceChildren(svg);
  }

  global.VL = global.VL || {};
  global.VL.charts = {
    renderVowelTrapezium,
    renderSpectrumCanvas,
    renderWaveformAndPitch,
    renderDiaryChart
  };
})(window);
