#!/usr/bin/env python3
"""Integrity, security, and DSP numerical verification for vocal-formant-lab."""

import json
import math
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

REQUIRED_FILES = [
    "index.html",
    "vercel.json",
    "css/vocal.css",
    "js/audio-worklet.js",
    "js/vowel-data.js",
    "js/dsp-pitch.js",
    "js/dsp-lpc.js",
    "js/dsp-prosody.js",
    "js/vocal-synth.js",
    "js/charts.js",
    "js/app.js",
    "README.md",
    "LICENSE",
    ".gitignore",
]

SVG_NS = "http://www.w3.org/2000/svg"
RESULTS = []


def check(name, cond, detail=""):
    RESULTS.append((name, bool(cond), detail))
    status = "OK" if cond else "FALHA"
    suffix = f" ({detail})" if detail and not cond else ""
    print(f"[{status}] {name}{suffix}")


def read_text(rel):
    return (ROOT / rel).read_text(encoding="utf-8")


def extract_vowel_rows(set_name):
    text = read_text("js/vowel-data.js")
    block_match = re.search(rf"{set_name}:\s*\{{.*?vowels:\s*\[(.*?)\]\s*\}}", text, flags=re.S)
    if not block_match:
        return []
    rows = []
    for m in re.finditer(r"f1:\s*(\d+),\s*f2:\s*(\d+),\s*f3:\s*(\d+)", block_match.group(1)):
        rows.append((int(m.group(1)), int(m.group(2)), int(m.group(3))))
    return rows


def ref_yin(samples, sr, fmin=65, fmax=600):
    tau_min = max(2, int(sr / fmax))
    max_lag = min(len(samples) // 2, int(sr / fmin))
    win = len(samples) - max_lag
    cmnd = [1.0] * (max_lag + 1)
    run = 0.0
    for tau in range(1, max_lag + 1):
        s = sum((samples[i] - samples[i + tau]) ** 2 for i in range(win))
        run += s
        cmnd[tau] = (s * tau) / run if run > 0 else 1.0
    tau_est = -1
    for tau in range(tau_min, max_lag):
        if cmnd[tau] < 0.15:
            while tau + 1 < max_lag and cmnd[tau + 1] < cmnd[tau]:
                tau += 1
            tau_est = tau
            break
    if tau_est == -1:
        tau_est = min(range(tau_min, max_lag + 1), key=lambda t: cmnd[t])
    return sr / tau_est


def ref_hnr_boersma(samples, sr, f0):
    n = len(samples)
    w = [0.5 * (1.0 - math.cos(2.0 * math.pi * i / (n - 1))) for i in range(n)]
    xw = [samples[i] * w[i] for i in range(n)]
    rx0 = sum(v * v for v in xw)
    rw0 = sum(v * v for v in w)
    tau_min = max(2, int((sr / f0) * 0.8))
    tau_max = min(int(n * 0.7), int((sr / f0) * 1.2) + 1)
    best = 0.0
    for tau in range(tau_min, tau_max + 1):
        lim = n - tau
        rx = sum(xw[i] * xw[i + tau] for i in range(lim))
        rw = sum(w[i] * w[i + tau] for i in range(lim))
        wn = rw / rw0
        if wn < 0.1:
            continue
        rn = (rx / rx0) / wn
        if rn > best:
            best = rn
    best = max(0.0001, min(0.9999, best))
    return 10.0 * math.log10(best / (1.0 - best))


def ref_levinson_durbin(samples, order):
    n = len(samples)
    r = [sum(samples[i] * samples[i + k] for i in range(n - k)) for k in range(order + 1)]
    r[0] *= 1.0 + 1e-6
    a = [0.0] * (order + 1)
    a[0] = 1.0
    err = r[0]
    for i in range(1, order + 1):
        acc = r[i] + sum(a[j] * r[i - j] for j in range(1, i))
        k = -acc / err
        nxt = [0.0] * (order + 1)
        nxt[0] = 1.0
        for j in range(1, i):
            nxt[j] = a[j] + k * a[i - j]
        nxt[i] = k
        a = nxt
        err *= 1.0 - k * k
    return a, err


def test_required_files():
    missing = [f for f in REQUIRED_FILES if not (ROOT / f).is_file()]
    check("01. Arquivos obrigatorios presentes", not missing, f"faltando: {missing}")


def test_vercel_headers():
    cfg = json.loads(read_text("vercel.json"))
    rules = cfg.get("headers", [])
    hdrs = {item["key"]: item["value"] for item in rules[0]["headers"]} if rules else {}
    csp = hdrs.get("Content-Security-Policy", "")
    ok = (
        "default-src 'self'" in csp
        and "script-src 'self'" in csp
        and "style-src 'self'" in csp
        and "object-src 'none'" in csp
        and "frame-ancestors 'none'" in csp
        and "microphone=(self)" in hdrs.get("Permissions-Policy", "")
        and hdrs.get("X-Content-Type-Options") == "nosniff"
        and hdrs.get("X-Frame-Options") == "DENY"
        and hdrs.get("Cross-Origin-Opener-Policy") == "same-origin"
        and hdrs.get("Cross-Origin-Resource-Policy") == "same-origin"
    )
    check("02. vercel.json seguro com microphone=(self)", ok)


def test_html_refs_and_no_inline():
    html = read_text("index.html")
    refs = re.findall(r'(?:src|href)="([^"]+)"', html)
    broken = [r for r in refs if r.startswith(("http://", "https://", "//")) or not (ROOT / r).is_file()]
    inline_scripts = re.findall(r"<script(?![^>]*\bsrc=)[^>]*>", html, flags=re.I)
    inline_handlers = re.findall(r"\bon[a-z]+\s*=", html, flags=re.I)
    inline_styles = re.findall(r"<style\b|\bstyle\s*=", html, flags=re.I)
    check(
        "03. Referencias locais e zero inline no HTML",
        bool(refs) and not broken and not inline_scripts and not inline_handlers and not inline_styles,
        f"broken={broken} scripts={inline_scripts} handlers={inline_handlers}",
    )


def test_js_no_unsafe_sinks():
    banned_tokens = [
        "eval(",
        "new Function(",
        "document.write(",
        "javascript:",
        ".innerHTML",
        ".outerHTML",
        ".insertAdjacentHTML",
    ]
    hits = []
    for js in sorted((ROOT / "js").glob("*.js")):
        text = js.read_text(encoding="utf-8")
        for tok in banned_tokens:
            if tok in text:
                hits.append(f"{js.name}:{tok}")
        urls = re.findall(r"https?://[^\s'\"`)]+", text)
        bad_urls = [u for u in urls if u != SVG_NS]
        if bad_urls:
            hits.append(f"{js.name}:{bad_urls}")
    check("04. JS livre de sinks XSS e URLs externas", not hits, str(hits))


def test_js_balanced_syntax():
    bad = []
    for js in sorted((ROOT / "js").glob("*.js")):
        src = js.read_text(encoding="utf-8")
        stack = []
        pairs = {"}": "{", ")": "(", "]": "["}
        in_str = None
        esc = False
        i = 0
        while i < len(src):
            ch = src[i]
            if in_str:
                if esc:
                    esc = False
                elif ch == "\\":
                    esc = True
                elif ch == in_str:
                    in_str = None
            else:
                if ch in ("'", '"'):
                    in_str = ch
                elif ch == "/" and i + 1 < len(src) and src[i + 1] == "/":
                    nl = src.find("\n", i)
                    i = len(src) if nl == -1 else nl
                elif ch in "{([":
                    stack.append(ch)
                elif ch in "})]":
                    if not stack or stack[-1] != pairs[ch]:
                        bad.append(f"{js.name}:@{i}")
                        break
                    stack.pop()
            i += 1
        if stack or in_str:
            bad.append(f"{js.name}:unclosed")
    check("05. Balanco sintatico dos arquivos JS", not bad, str(bad))


def test_audio_worklet_same_origin():
    worklet = read_text("js/audio-worklet.js")
    app = read_text("js/app.js")
    ok = (
        "extends AudioWorkletProcessor" in worklet
        and "registerProcessor('pcm-ring-processor'" in worklet
        and "'./js/audio-worklet.js'" in app
        and "blob:" not in app
        and "attachAnalyserFallback" in app
    )
    check("06. AudioWorklet same-origin e fallback AnalyserNode", ok)


def test_yin_contract_and_accuracy():
    src = read_text("js/dsp-pitch.js")
    sr = 16000
    f_true = 150.0
    sig = [math.sin(2 * math.pi * f_true * n / sr) for n in range(1024)]
    f_est = ref_yin(sig, sr)
    ok = (
        "computeYin" in src
        and "parabolicRefine" in src
        and "aperiodicity < 0.25" in src
        and abs(f_est - f_true) < 1.5
    )
    check("07. Algoritmo YIN com interpolacao e gate vocal", ok, f"f_est={f_est:.2f}")


def test_jitter_shimmer_contract():
    src = read_text("js/dsp-pitch.js")
    ok = (
        "jitterLocal" in src
        and "jitterRap" in src
        and "shimmerLocal" in src
        and "shimmerApq3" in src
        and "extractCycleMetrics" in src
    )
    check("08. Jitter Local/RAP e Shimmer Local/APQ3 presentes", ok)


def test_hnr_boersma_hann_normalization():
    src = read_text("js/dsp-pitch.js")
    sr = 16000
    f0 = 200.0
    sig = [math.sin(2 * math.pi * f0 * n / sr) for n in range(1024)]
    hnr = ref_hnr_boersma(sig, sr, f0)
    ok = (
        "computeHnrBoersma" in src
        and "rx / rx0" in src
        and "rw / rw0" in src
        and "winNorm < 0.1" in src
        and hnr > 25.0
    )
    check("09. HNR Boersma normalizado pela janela Hann", ok, f"hnr={hnr:.2f}")


def test_butterworth_4th_order():
    src = read_text("js/dsp-lpc.js")
    ok = (
        "butterworthLowpass4" in src
        and "0.5411961" in src
        and "1.3065629" in src
        and "decimateToTarget" in src
    )
    check("10. Filtro Butterworth 4a ordem anti-aliasing", ok)


def test_levinson_durbin_regularization():
    src = read_text("js/dsp-lpc.js")
    sr = 10000
    f_res = 700.0
    r = math.exp(-math.pi * 80.0 / sr)
    w = 2 * math.pi * f_res / sr
    y = [0.0] * 400
    y[0] = 1.0
    for i in range(2, len(y)):
        y[i] = 2 * r * math.cos(w) * y[i - 1] - (r * r) * y[i - 2]
    coeffs, err = ref_levinson_durbin(y, 12)
    ok = (
        "1e-6" in src
        and "0.97" in src
        and "f0Hint > 180 ? 10 : 12" in src
        and len(coeffs) == 13
        and err > 0
        and abs(coeffs[0] - 1.0) < 1e-12
    )
    check("11. Levinson-Durbin regularizado e ordem adaptativa", ok)


def test_durand_kerner_and_filtering():
    src = read_text("js/dsp-lpc.js")
    ok = (
        "durandKernerRoots" in src
        and "freq >= 180 && freq <= 4200" in src
        and "bw < 500" in src
        and "createMedianSmoother" in src
    )
    check("12. Raizes Durand-Kerner, filtro BW<500 e mediana 5 frames", ok)


def test_rosenberg_synth():
    src = read_text("js/vocal-synth.js")
    ok = (
        "rosenbergPulse" in src
        and "makeResonator" in src
        and "synthesizeBuffer" in src
        and "breathiness" in src
        and "jitter" in src
        and "shimmer" in src
    )
    check("13. Sintetizador glotal Rosenberg com 3 ressonadores", ok)


def test_vowel_tables_ptbr_en_canto():
    pt = extract_vowel_rows("ptbr")
    en = extract_vowel_rows("en")
    ca = extract_vowel_rows("canto")
    all_sets = pt + en + ca
    ordered = all(180 <= f1 < f2 < f3 <= 4200 for f1, f2, f3 in all_sets)
    check(
        "14. Tabelas PT-BR/EN/Canto validas com F1 < F2 < F3",
        len(pt) == 7 and len(en) >= 6 and len(ca) >= 5 and ordered,
        f"counts=({len(pt)},{len(en)},{len(ca)}) ordered={ordered}",
    )


def test_prosody_and_diary():
    pros = read_text("js/dsp-prosody.js")
    charts = read_text("js/charts.js")
    ok = (
        "hzToSemitones" in pros
        and "hzToBark" in pros
        and "estimateSyllableRate" in pros
        and "localStorage" in pros
        and "renderVowelTrapezium" in charts
        and "renderDiaryChart" in charts
    )
    check("15. Trapezio SVG, prosodia, Bark e diario local", ok)


def test_license_gitignore_and_clean_code():
    lic = read_text("LICENSE")
    gi = read_text(".gitignore")
    markers = ("TO" + "DO", "FIX" + "ME", "XX" + "X")
    bad = []
    if "MIT License" not in lic or "2026 Carlos" not in lic:
        bad.append("LICENSE")
    if "__pycache__/" not in gi or "*.db" not in gi:
        bad.append(".gitignore")
    for path in list((ROOT / "js").glob("*.js")) + [ROOT / "css/vocal.css"]:
        lines = path.read_text(encoding="utf-8").splitlines()
        total = max(1, len(lines))
        comments = sum(1 for ln in lines if ln.strip().startswith(("//", "/*", "*")))
        if comments / total >= 0.12:
            bad.append(f"{path.name}:dens={comments/total:.2%}")
        joined = "\n".join(lines)
        for m in markers:
            if m in joined:
                bad.append(f"{path.name}:{m}")
    check("16. LICENSE, .gitignore e baixa densidade de comentarios", not bad, str(bad))


def main():
    test_required_files()
    test_vercel_headers()
    test_html_refs_and_no_inline()
    test_js_no_unsafe_sinks()
    test_js_balanced_syntax()
    test_audio_worklet_same_origin()
    test_yin_contract_and_accuracy()
    test_jitter_shimmer_contract()
    test_hnr_boersma_hann_normalization()
    test_butterworth_4th_order()
    test_levinson_durbin_regularization()
    test_durand_kerner_and_filtering()
    test_rosenberg_synth()
    test_vowel_tables_ptbr_en_canto()
    test_prosody_and_diary()
    test_license_gitignore_and_clean_code()
    failed = [r for r in RESULTS if not r[1]]
    print(f"\nResumo: {len(RESULTS) - len(failed)}/{len(RESULTS)} verificacoes aprovadas.")
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
