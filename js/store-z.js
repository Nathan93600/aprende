// ¡Aprende! — js/store-z.js : Compression des grosses données dans localStorage (mode local)
// ═══════════════════════════════════════════════
// Chargé juste après sync.js. Pour les clés de Z_KEYS, localStorage.getItem / setItem fonctionnent comme d'habitude, mais le texte est
// rangé compressé sous « clé~z » : les cartes prennent 8 fois moins de place. Le reste de l'appli n'a rien à savoir.
// Méthode : UTF-8 → LZ (blocs de type LZ4, fenêtre de 64 Ko) → 15 bits par caractère (codes 32 à 32799).
// Sécurité : chaque écriture est relue et comparée ; au moindre écart, le texte est gardé tel quel, sans compression.
// ═══════════════════════════════════════════════
const Z_KEYS = new Set(['srs_data', 'oral_reports', 'extra_srs', 'crs_added', 'srs_data_backup_sm2']), Z_MIN = 2000;
const _zTab = new Int32Array(1 << 15);
function zPack(txt) {
  const src = new TextEncoder().encode(txt), n = src.length, out = new Uint8Array(n + (n >> 7) + 64); let o = 0, i = 0, lit = 0;
  _zTab.fill(-1);
  const len = x => { while(x >= 255) { out[o++] = 255; x -= 255; } out[o++] = x; };
  const emit = (end, m, dist) => { const L = end - lit; out[o++] = (Math.min(L, 15) << 4) | (m ? Math.min(m - 4, 15) : 0); if(L >= 15) len(L - 15); for(let k = lit; k < end; k++) out[o++] = src[k]; if(m) { out[o++] = dist & 255; out[o++] = dist >> 8; if(m - 4 >= 15) len(m - 19); } };
  while(i + 4 < n) {
    const v = src[i] | src[i + 1] << 8 | src[i + 2] << 16 | src[i + 3] << 24, h = Math.imul(v, 2654435761) >>> 17, c = _zTab[h]; _zTab[h] = i;
    if(c >= 0 && i - c < 65536 && src[c] === src[i] && src[c + 1] === src[i + 1] && src[c + 2] === src[i + 2] && src[c + 3] === src[i + 3]) {
      let m = 4; while(i + m < n && src[c + m] === src[i + m]) m++;
      emit(i, m, i - c); i += m; lit = i;
    } else i++;
  }
  emit(n, 0, 0);
  // octets → caractères de 15 bits, précédés de la longueur
  const cc = new Uint16Array(Math.ceil(o * 8 / 15)); let acc = 0, bits = 0, q = 0;
  for(let k = 0; k < o; k++) { acc = acc << 8 | out[k]; bits += 8; if(bits >= 15) { bits -= 15; cc[q++] = 32 + (acc >> bits & 32767); acc &= (1 << bits) - 1; } }
  if(bits) cc[q++] = 32 + (acc << (15 - bits) & 32767);
  let s = ''; for(let k = 0; k < q; k += 8192) s += String.fromCharCode.apply(null, cc.subarray(k, Math.min(q, k + 8192)));
  return `1;${n};${o};` + s;
}
function zUnpack(z) {
  const m = /^1;(\d+);(\d+);/.exec(z.slice(0, 40)); if(!m) throw new Error('format inconnu');
  const n = +m[1], cn = +m[2], a = new Uint8Array(cn), out = new Uint8Array(n); let acc = 0, bits = 0, q = 0;
  for(let k = m[0].length; k < z.length && q < cn; k++) { const c = z.charCodeAt(k) - 32; if(c < 0 || c > 32767) throw new Error('caractère invalide'); acc = acc << 15 | c; bits += 15; while(bits >= 8 && q < cn) { bits -= 8; a[q++] = acc >> bits & 255; acc &= (1 << bits) - 1; } }
  if(q !== cn) throw new Error('texte tronqué');
  let i = 0, o = 0;
  const len = x => { if(x === 15) { let b; do { b = a[i++]; x += b; } while(b === 255); } return x; };
  while(i < cn) {
    const t = a[i++], L = len(t >> 4); if(i + L > cn || o + L > n) throw new Error('bloc invalide'); for(let k = 0; k < L; k++) out[o++] = a[i++];
    if(i >= cn) break;
    const d = a[i] | a[i + 1] << 8; i += 2; const M = len(t & 15) + 4; if(!d || d > o || o + M > n) throw new Error('bloc invalide'); for(let k = 0; k < M; k++, o++) out[o] = out[o - d];
  }
  if(o !== n) throw new Error('longueur');
  return new TextDecoder('utf-8', { fatal: true }).decode(out);
}

// ── Branchement sur localStorage ──
// En mode en ligne (Firebase), rien n'est compressé, mais ce qui l'a été reste lisible.
let _zLost = '';   // clé illisible au chargement : signalée par storeBoot()
const zStore = (() => {
  const P = Storage.prototype, get = P.getItem, set = P.setItem, del = P.removeItem, memo = {};
  const on = typeof SYNC_LOCAL_MODE !== 'undefined' && SYNC_LOCAL_MODE, mine = (s, k) => Z_KEYS.has(k) && s !== window.sessionStorage;
  // deux versions en même temps (ancienne version de l'appli relancée après celle-ci) : on garde la plus complète, l'autre est mise de côté
  const weight = (k, t) => { if(k !== 'srs_data') return t.length; try { return Object.values(JSON.parse(t)).reduce((s, c) => s + ((c && c.reps) || 0), 0); } catch(e) { return -1; } };
  function read(s, k) {
    const z = get.call(s, k + '~z'); if(z === null) return null;
    if(memo[k] && memo[k].z === z) return memo[k].t;
    const t = zUnpack(z); memo[k] = { z, t }; return t;
  }
  P.getItem = function(k) {
    if(!mine(this, k)) return get.call(this, k);
    const raw = get.call(this, k); let t = null;
    try { t = read(this, k); } catch(e) {
      console.error('[Aprende] donnée illisible :', k, e); if(raw === null) _zLost = k;
      try { if(get.call(this, k + '~illisible') === null) set.call(this, k + '~illisible', get.call(this, k + '~z')); del.call(this, k + '~z'); } catch(e2) {}
    }
    if(raw === null || t === null) return raw === null ? t : raw;
    if(raw === t) return t;
    const best = weight(k, raw) > weight(k, t) ? raw : t;
    try { set.call(this, k + '~autre', zPack(best === raw ? t : raw)); } catch(e) {}
    this.setItem(k, best); return best;
  };
  P.setItem = function(k, v) {
    if(!mine(this, k)) return set.call(this, k, v);
    v = String(v); let z = null;
    if(on && v.length >= Z_MIN) try { z = zPack(v); if(z.length >= v.length || zUnpack(z) !== v) z = null; } catch(e) { z = null; }
    if(z === null) { set.call(this, k, v); del.call(this, k + '~z'); delete memo[k]; return; }
    set.call(this, k + '~z', z); memo[k] = { z, t: v };
    if(get.call(this, k) !== null) del.call(this, k);
  };
  P.removeItem = function(k) { if(mine(this, k)) { del.call(this, k + '~z'); delete memo[k]; } return del.call(this, k); };
  return { raw: k => get.call(localStorage, k) };   // texte tel qu'il est rangé
})();
