(function (global) {
  'use strict';

  const SETS = {
    ptbr: {
      id: 'ptbr',
      label: 'PT-BR (7 vogais orais)',
      vowels: [
        { symbol: 'i', ipa: '/i/', example: 'piso', f1: 280, f2: 2290, f3: 2980, bw1: 60, bw2: 95, bw3: 130, sdF1: 42, sdF2: 185 },
        { symbol: 'e', ipa: '/e/', example: 'peso', f1: 390, f2: 2040, f3: 2680, bw1: 65, bw2: 95, bw3: 135, sdF1: 48, sdF2: 170 },
        { symbol: 'ɛ', ipa: '/ɛ/', example: 'pede', f1: 560, f2: 1840, f3: 2560, bw1: 75, bw2: 105, bw3: 140, sdF1: 55, sdF2: 165 },
        { symbol: 'a', ipa: '/a/', example: 'pato', f1: 770, f2: 1290, f3: 2490, bw1: 85, bw2: 115, bw3: 150, sdF1: 68, sdF2: 155 },
        { symbol: 'ɔ', ipa: '/ɔ/', example: 'pote', f1: 580, f2: 970, f3: 2430, bw1: 75, bw2: 100, bw3: 145, sdF1: 58, sdF2: 140 },
        { symbol: 'o', ipa: '/o/', example: 'poço', f1: 405, f2: 810, f3: 2360, bw1: 65, bw2: 90, bw3: 140, sdF1: 48, sdF2: 130 },
        { symbol: 'u', ipa: '/u/', example: 'puro', f1: 305, f2: 720, f3: 2280, bw1: 60, bw2: 85, bw3: 135, sdF1: 42, sdF2: 125 }
      ]
    },
    en: {
      id: 'en',
      label: 'Ingles (tense/lax)',
      vowels: [
        { symbol: 'iː', ipa: '/iː/', example: 'beat', f1: 270, f2: 2290, f3: 3010, bw1: 60, bw2: 95, bw3: 130, sdF1: 40, sdF2: 175 },
        { symbol: 'ɪ', ipa: '/ɪ/', example: 'bit', f1: 390, f2: 1990, f3: 2550, bw1: 65, bw2: 100, bw3: 135, sdF1: 48, sdF2: 160 },
        { symbol: 'ɛ', ipa: '/ɛ/', example: 'bet', f1: 530, f2: 1840, f3: 2480, bw1: 75, bw2: 105, bw3: 140, sdF1: 54, sdF2: 155 },
        { symbol: 'æ', ipa: '/æ/', example: 'bat', f1: 660, f2: 1720, f3: 2410, bw1: 80, bw2: 110, bw3: 145, sdF1: 62, sdF2: 150 },
        { symbol: 'ɑː', ipa: '/ɑː/', example: 'bot', f1: 730, f2: 1090, f3: 2440, bw1: 85, bw2: 110, bw3: 150, sdF1: 65, sdF2: 145 },
        { symbol: 'ʌ', ipa: '/ʌ/', example: 'but', f1: 640, f2: 1190, f3: 2390, bw1: 80, bw2: 105, bw3: 145, sdF1: 58, sdF2: 140 },
        { symbol: 'ʊ', ipa: '/ʊ/', example: 'book', f1: 440, f2: 1020, f3: 2240, bw1: 65, bw2: 95, bw3: 135, sdF1: 50, sdF2: 135 },
        { symbol: 'uː', ipa: '/uː/', example: 'boot', f1: 300, f2: 870, f3: 2240, bw1: 60, bw2: 90, bw3: 135, sdF1: 42, sdF2: 130 }
      ]
    },
    canto: {
      id: 'canto',
      label: 'Canto Lirico',
      vowels: [
        { symbol: 'i', ipa: '/i/', example: 'si', f1: 295, f2: 2220, f3: 2920, bw1: 52, bw2: 85, bw3: 115, sdF1: 38, sdF2: 145 },
        { symbol: 'e', ipa: '/e/', example: 're', f1: 410, f2: 1960, f3: 2740, bw1: 56, bw2: 85, bw3: 115, sdF1: 42, sdF2: 140 },
        { symbol: 'a', ipa: '/a/', example: 'la', f1: 720, f2: 1210, f3: 2620, bw1: 68, bw2: 95, bw3: 120, sdF1: 52, sdF2: 135 },
        { symbol: 'o', ipa: '/o/', example: 'do', f1: 430, f2: 860, f3: 2560, bw1: 56, bw2: 82, bw3: 118, sdF1: 42, sdF2: 120 },
        { symbol: 'u', ipa: '/u/', example: 'lu', f1: 320, f2: 760, f3: 2510, bw1: 52, bw2: 80, bw3: 115, sdF1: 38, sdF2: 115 }
      ]
    }
  };

  global.VL = global.VL || {};
  global.VL.vowels = { SETS };
})(window);
