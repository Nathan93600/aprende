// ¡Aprende! — js/recorder.js : S'enregistrer et se comparer à la voix américaine (écran Prononciation)
// ═══════════════════════════════════════════════
// Tout se passe sur l'appareil : l'enregistrement reste en mémoire, il n'est ni sauvegardé ni envoyé, et disparaît à la phrase suivante.
// Les deux voix sont lues par Web Audio : c'est ce qui permet de les enchaîner toutes seules sur iPhone, sans nouveau toucher.
// ═══════════════════════════════════════════════
const REC_MAX = 20;   // secondes
let _recCtx = null, _rc = null;   // _rc : { text, st, mr, stream, chunks, nat, me, url, src, timer }

function recSupported() { return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder && (window.AudioContext || window.webkitAudioContext)); }
function recCtx() { if(!_recCtx || _recCtx.state === 'closed') _recCtx = new (window.AudioContext || window.webkitAudioContext)(); if(_recCtx.state !== 'running') _recCtx.resume().catch(() => {}); return _recCtx; }
function recDecode(buf) { return new Promise((ok, ko) => { const p = recCtx().decodeAudioData(buf, ok, ko); if(p && p.catch) p.catch(ko); }); }
// Coupe le micro : sinon l'iPhone garde le son bas et la musique en pause
function recMicOff(R) { if(R.stream) R.stream.getTracks().forEach(t => t.stop()); R.stream = null; clearInterval(R.timer); voixMixApply(); }
function recSilence(R) { (R && R.src || []).forEach(s => { try { s.onended = null; s.stop(); } catch(e) {} }); if(R) R.src = []; if(R && R.el) { try { R.el.pause(); } catch(e) {} } }
function recReset() {
  const R = _rc; _rc = null; if(!R) return;
  R.dead = true; try { if(R.mr && R.mr.state !== 'inactive') R.mr.stop(); } catch(e) {}
  recSilence(R); recMicOff(R); if(R.url) URL.revokeObjectURL(R.url);
}
// Début et fin de la parole, et niveau : pour comparer les durées sans les blancs
function recTrim(b) {
  const x = b.getChannelData(0), n = Math.max(1, Math.round(b.sampleRate * .02)), E = [];
  for(let i = 0; i < x.length; i += n) { let s = 0; const m = Math.min(x.length, i + n); for(let j = i; j < m; j++) s += x[j] * x[j]; E.push(Math.sqrt(s / (m - i))); }
  const pk = Math.max(...E), th = Math.max(.004, pk * .1); let a = E.findIndex(e => e > th), z = E.length - 1; while(z > a && E[z] <= th) z--;
  if(pk < .004 || a < 0) return null;
  a = Math.max(0, a - 3); z = Math.min(E.length, z + 6);
  const v = E.slice(a, z), loud = v.filter(e => e > th), rms = Math.sqrt(loud.reduce((s, e) => s + e * e, 0) / loud.length);
  return { buf: b, at: a * .02, len: (z - a) * .02, env: v.map(e => e / pk), rms };
}
async function recNative(text) {
  const id = AUDIO_MAP.en[String(text).replace(/\(.*?\)/g, '').trim()]; if(!id) return null;
  try { const r = await fetch('audio/en/' + id + '.mp3'); return r.ok ? recTrim(await recDecode(await r.arrayBuffer())) : null; } catch(e) { return null; }   // hors ligne : on garde au moins sa propre voix
}

async function recStart(text) {
  if(_rc && _rc.st === 'rec') return recStop();
  recReset(); try { speechSynthesis.cancel(); } catch(e) {} if(_recAudio) { try { _recAudio.pause(); } catch(e) {} _recAudio = null; }
  const R = _rc = { text, st: 'ask', chunks: [], src: [] }; recCtx(); recPaint();
  voixSession('auto');   // le micro est refusé en mode « ambient »
  try { R.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: true, autoGainControl: true } }); }
  catch(e) { recMicOff(R); if(_rc !== R) return; R.st = 'idle'; R.msg = e && e.name === 'NotAllowedError' ? 'Micro refusé. Touche à nouveau le bouton et choisis « Autoriser ». Si rien ne s\'affiche, autorise le micro dans les réglages du téléphone.' : 'Aucun micro disponible.'; return recPaint(); }
  if(R.dead || _rc !== R) return recMicOff(R);
  try {
    const type = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'].find(t => MediaRecorder.isTypeSupported(t));
    R.mr = new MediaRecorder(R.stream, type ? { mimeType: type } : undefined);
  } catch(e) { recMicOff(R); R.st = 'idle'; R.msg = 'L\'enregistrement ne marche pas sur cet appareil.'; return recPaint(); }
  R.mr.ondataavailable = e => { if(e.data && e.data.size) R.chunks.push(e.data); };
  R.mr.onstop = () => { if(!R.dead) recDone(R); };
  R.natP = recNative(text); R.mr.start(); R.t0 = Date.now(); R.st = 'rec'; recPaint();
  R.timer = setInterval(() => { const s = (Date.now() - R.t0) / 1000, b = document.getElementById('rec-time'); if(b) b.textContent = Math.floor(s) + ' s'; if(s >= REC_MAX) recStop(); }, 250);
}
function recStop() { const R = _rc; if(!R || R.st !== 'rec') return; R.st = 'wait'; recCtx(); try { R.mr.stop(); } catch(e) {} recPaint(); }
async function recDone(R) {
  recMicOff(R);
  const blob = new Blob(R.chunks, { type: (R.mr && R.mr.mimeType) || 'audio/mp4' }); R.chunks = []; R.url = URL.createObjectURL(blob);
  try { R.me = recTrim(await recDecode(await blob.arrayBuffer())); R.quiet = !R.me; } catch(e) { R.me = null; R.raw = blob.size > 2000; R.quiet = !R.raw; }   // format illisible par Web Audio : lecture simple ; fichier vide : rien enregistré
  R.nat = await R.natP; if(R.dead || _rc !== R) return;
  if(R.quiet) { R.st = 'idle'; R.msg = 'Je n\'ai rien entendu. Parle un peu plus près du micro.'; return recPaint(); }
  R.st = 'ok'; recPaint(); recPlay('both');
}
// qui : 'nat', 'me' ou 'both' (la voix américaine, puis la tienne)
function recPlay(who) {
  const R = _rc; if(!R || R.st !== 'ok') return;
  recSilence(R); voixSession(voixMixPref() ? 'ambient' : 'playback');
  const end = () => { if(_rc === R) { R.on = ''; recPaint(true); voixMixApply(); } };
  if(R.raw) {
    const mine = () => { R.el = new Audio(R.url); R.el.onended = end; R.el.play().catch(end); };
    R.on = who; recPaint(true);
    if(who === 'me' || !R.nat) return mine();
  }
  const c = recCtx(), list = [who !== 'me' && R.nat && ['nat', R.nat], who !== 'nat' && R.me && ['me', R.me]].filter(Boolean); let t = c.currentTime + .08;
  if(!list.length) return end();
  list.forEach(([k, v], i) => {
    const s = c.createBufferSource(), g = c.createGain(); s.buffer = v.buf; g.gain.value = k === 'me' && R.nat ? Math.min(6, Math.max(.4, R.nat.rms / v.rms)) : 1;   // même volume pour les deux
    s.connect(g); g.connect(c.destination); s.start(t, v.at, v.len); R.src.push(s);
    const wait = (t - c.currentTime) * 1000; setTimeout(() => { if(_rc === R && R.src.includes(s)) { R.on = k; recPaint(true); } }, wait);
    if(i === list.length - 1) s.onended = () => { if(R.raw && who === 'both') { R.el = new Audio(R.url); R.on = 'me'; recPaint(true); R.el.onended = end; R.el.play().catch(end); } else end(); };
    t += v.len + .35;
  });
}

// ── Affichage ──
function recSec(x) { return x.toFixed(1).replace('.', ',') + ' s'; }
function recHint(R) {
  if(!R.me || !R.nat) return R.nat ? '' : 'La voix américaine n\'est pas disponible hors ligne.';
  const q = R.me.len / R.nat.len;
  return q > 1.3 ? `Tu prends ${q.toFixed(1).replace('.', ',')} fois plus de temps : écrase les petits mots et enchaîne sans pause.`
    : q < .75 ? 'Tu vas plus vite que la voix américaine : prends ton temps sur les syllabes en MAJUSCULES.' : 'Même rythme que la voix américaine 👌 Écoute maintenant les sons.';
}
function recWave(id, v, max, color) {
  const c = document.getElementById(id); if(!c || !v) return;
  const w = c.width = c.clientWidth * 2, h = c.height = c.clientHeight * 2, g = c.getContext('2d'), n = v.env.length, W = w * v.len / max, bar = Math.max(3, W / n * .6); g.fillStyle = color;
  const step = Math.max(1, Math.ceil(n / (W / 7)));
  for(let i = 0; i < n; i += step) { const e = Math.max(...v.env.slice(i, i + step)), H = Math.max(3, e * h); g.fillRect(W * i / n, (h - H) / 2, bar * Math.min(step, 2), H); }
}
function recHTML(text) { return recSupported() ? `<div id="rec-box" class="rec" data-t="${crsEsc(text)}"></div>` : ''; }
function recPaint(light) {
  const box = document.getElementById('rec-box'); if(!box) return;
  const R = _rc, st = R ? R.st : 'idle', go = 'onclick="recStart(this.closest(\'.rec\').dataset.t)"';
  if(light && st === 'ok') { box.querySelectorAll('[data-w]').forEach(b => b.classList.toggle('on', b.dataset.w === R.on)); return; }
  if(st === 'rec') { box.innerHTML = `<button type="button" class="rec-b live" onclick="recStop()">⏹ J'ai fini · <span id="rec-time">0 s</span></button><div class="rec-m">Dis la phrase à voix haute.</div>`; return; }
  if(st === 'ask' || st === 'wait') { box.innerHTML = `<button type="button" class="rec-b" disabled>${st === 'ask' ? 'Autorise le micro…' : 'Un instant…'}</button>`; return; }
  if(st === 'ok') {
    const max = Math.max(R.nat ? R.nat.len : 0, R.me ? R.me.len : 0) || 1, row = (w, f, v) => v ? `<button type="button" class="rec-r" data-w="${w}" onclick="recPlay('${w}')" aria-label="Écouter ${f}"><span>${f}</span><canvas id="rec-${w}"></canvas><em>${recSec(v.len)}</em></button>` : '';
    box.innerHTML = `${row('nat', '🇺🇸 Voix', R.nat)}${row('me', '🙂 Moi', R.me)}${R.raw ? '<button type="button" class="rec-r" data-w="me" onclick="recPlay(\'me\')"><span>🙂 Moi</span></button>' : ''}
      <div class="rec-m">${recHint(R)}</div>
      <div class="rec-a"><button type="button" class="rec-b" onclick="recPlay('both')">🔁 Les deux</button><button type="button" class="rec-b" ${go}>⏺ Refaire</button></div>`;
    const col = k => getComputedStyle(box).getPropertyValue(k).trim(); recWave('rec-nat', R.nat, max, col('--rn')); recWave('rec-me', R.me, max, col('--rm')); return;
  }
  box.innerHTML = `<button type="button" class="rec-b" ${go}>⏺ M'enregistrer et comparer</button>${R && R.msg ? `<div class="rec-m">${crsEsc(R.msg)}</div>` : ''}`;
}
// On quitte l'écran ou l'appli : micro coupé, enregistrement oublié
const recOrigShowScreen = showScreen;
showScreen = function(id) { recReset(); recOrigShowScreen(id); };
document.addEventListener('visibilitychange', () => { if(document.hidden && _rc && _rc.st !== 'ok') { recReset(); recPaint(); } });
