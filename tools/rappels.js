#!/usr/bin/env node
/*
 * ¡Aprende! — rappels de révision : une notification par langue, avec les cartes qu'il reste.
 *
 * Lancé par GitHub Actions dans le dépôt privé des sauvegardes (.github/workflows/rappels.yml, voir docs/TECHNIQUE.md) :
 * plusieurs fois par heure dans la journée, et tout de suite quand l'appli change ses réglages (rappels/<appareil>.json).
 *   · Combien de cartes ? L'appli l'écrit à chaque envoi en tête de son fichier de fusion, pour aujourd'hui et les jours suivants.
 *   · À qui ? rappels/<appareil>.json : abonnement du navigateur, heures par langue, et une clé créée par l'appareil pour ce seul usage.
 *   · Déjà fait ? rappels/envoye.json, écrit ici.
 * Aucune dépendance : chiffrement RFC 8291 (aes128gcm) et identification VAPID (RFC 8292) avec le module crypto de Node.
 */
const crypto = require('crypto');
const LANGS = { es: ['🇪🇸', 'Espagnol'], en: ['🇺🇸', 'Anglais'], ln: ['🇨🇩', 'Lingala'] };
const EARLY = 10, LATE = 120, NIGHT = 22 * 60 + 50;   // minutes : un rappel de 18 h part entre 17 h 50 et 20 h, car GitHub lance ses tâches avec du retard et en saute ; jamais après 22 h 50
const b64u = b => Buffer.from(b).toString('base64url'), un = s => Buffer.from(s, 'base64url');

function encrypt(text, keys, fixed) {
  const ua = un(keys.p256dh), dh = crypto.createECDH('prime256v1'); if(fixed) dh.setPrivateKey(un(fixed.key)); else dh.generateKeys();
  const as = dh.getPublicKey(), salt = fixed ? un(fixed.salt) : crypto.randomBytes(16), hkdf = (s, ikm, info, n) => Buffer.from(crypto.hkdfSync('sha256', ikm, s, info, n));
  const ikm = hkdf(un(keys.auth), dh.computeSecret(ua), Buffer.concat([Buffer.from('WebPush: info\0'), ua, as]), 32);
  const c = crypto.createCipheriv('aes-128-gcm', hkdf(salt, ikm, Buffer.from('Content-Encoding: aes128gcm\0'), 16), hkdf(salt, ikm, Buffer.from('Content-Encoding: nonce\0'), 12));
  const body = Buffer.concat([c.update(Buffer.concat([Buffer.from(text), Buffer.from([2])])), c.final(), c.getAuthTag()]), head = Buffer.alloc(21);
  salt.copy(head); head.writeUInt32BE(4096, 16); head[20] = as.length;
  return Buffer.concat([head, as, body]);
}
function vapid(endpoint, D, now) {
  const part = o => b64u(JSON.stringify(o)), t = part({ typ: 'JWT', alg: 'ES256' }) + '.' + part({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: 'https://nathan93600.github.io/aprende/' });
  return `vapid t=${t}.${b64u(crypto.sign('sha256', Buffer.from(t), { key: crypto.createPrivateKey({ key: D.jwk, format: 'jwk' }), dsaEncoding: 'ieee-p1363' }))}, k=${D.pub}`;
}
function local(tz, now) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: tz || 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(now)).map(x => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, min: +p.hour * 60 + +p.minute };
}
// Cartes restantes d'une langue ce jour-là ; sans nouvelles de l'appli depuis longtemps, le dernier jour prévu
function left(rap, lang, day) {
  const ds = Object.keys((rap && rap.j) || {}).sort(); if(!ds.length) return [0, 0];
  return rap.j[ds.includes(day) ? day : day > ds[ds.length - 1] ? ds[ds.length - 1] : ds[0]][lang] || [0, 0];
}
function message(lang, [n, neu], pace, last) {
  const [flag, name] = LANGS[lang], s = x => x > 1 ? 's' : '', min = Math.max(1, Math.round(n * (pace || 6) / 60)), P = [];
  if(neu && n > neu) P.push(`${n - neu} à revoir`, `${neu} nouvelle${s(neu)}`); else if(neu) P.push(neu > 1 ? 'toutes nouvelles' : 'nouvelle');
  P.push(`environ ${min} min`); if(last) P.push('dernier rappel du jour');
  const b = P.join(' · ');
  return { t: `${flag} ${name} : ${n} carte${s(n)} à faire`, b: b[0].toUpperCase() + b.slice(1), tag: 'rappel-' + lang, lang };
}
// Ce qu'il faut envoyer maintenant à un appareil, et les marques à garder. S : ce qui a déjà été envoyé.
function plan(D, dev, rap, S, now) {
  const { day, min } = local(D.tz, now), today = local(D.tz, now - 4 * 36e5).day, out = [],   // la journée de l'appli commence à 4 h
    sent = { ...(S.sent || {})[dev] }, test = !!D.test && D.test !== (S.test || {})[dev];
  for(const l of Object.keys(LANGS)) {
    const H = ((D.h || {})[l] || []).slice().sort((a, b) => a - b), due = H.filter(h => min >= h * 60 - EARLY && min < Math.min(h * 60 + LATE, NIGHT)).pop(), n = left(rap, l, today);
    if((D.off || []).includes(l) || !H.length) continue;
    const slot = due === undefined ? '' : `${day} ${String(due).padStart(2, '0')}`, go = slot && !(sent[l] >= slot);
    if(go) sent[l] = slot;
    if((go || test) && n[0] > 0) out.push(message(l, n, rap && rap.p, go && due === H[H.length - 1]));
  }
  if(test && !out.length) out.push({ t: '✅ Rappels activés', b: 'Rien à réviser pour l\'instant dans les langues choisies.', tag: 'rappel-test' });
  return { out, sent, test };
}

async function run(env, http, now) {
  const api = async (method, p, body, raw) => {
    const r = await http(`https://api.github.com/repos/${env.GITHUB_REPOSITORY}/contents/${p}`, { method, body: body && JSON.stringify(body), headers: { Authorization: 'Bearer ' + env.GITHUB_TOKEN, 'User-Agent': 'aprende-rappels', Accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json' } });
    if(r.status === 404) return null; if(!r.ok) { const e = new Error(`GitHub ${r.status} sur ${p}`); e.status = r.status; throw e; } return r.json();
  };
  const dir = async p => { const L = await api('GET', p); return Array.isArray(L) ? L : []; }, files = (await dir('rappels')).filter(f => /\.json$/.test(f.name)), mark = files.find(f => f.name === 'envoye.json');
  const S = (mark && await api('GET', mark.path, null, true)) || {}, log = [];
  // le compte le plus récent, tous appareils confondus
  let rap = null, at = 0;
  for(const d of (await dir('fusion')).filter(f => f.type === 'dir')) {
    const m = (await dir(d.path)).filter(f => f.type === 'dir').map(f => f.path).sort().pop(), f = m && (await dir(m)).map(x => x.path).sort().pop(), o = f && await api('GET', f, null, true);
    if(o && o.rap && o.at > at) { rap = o.rap; at = o.at; }
  }
  S.sent = S.sent || {}; S.test = S.test || {}; S.dead = S.dead || {}; let change = !mark;
  for(const f of files) {
    if(f === mark) continue; const dev = f.name.replace(/\.json$/, ''), D = await api('GET', f.path, null, true);
    if(!D || !D.on || !D.sub || !D.jwk || S.dead[dev] === D.sub.endpoint.slice(-24)) continue;
    const P = plan(D, dev, rap, S, now), before = JSON.stringify([S.sent[dev], S.test[dev]]);
    // pas d'en-tête Topic : Apple le refuse selon sa longueur (« BadWebPushTopic »), et l'étiquette posée par sw.js suffit à remplacer l'ancienne notification
    if(S.err && S.err.dev === dev && P.out.length) { delete S.err; change = true; }
    for(const m of P.out) {
      const r = await http(D.sub.endpoint, { method: 'POST', body: encrypt(JSON.stringify(m), D.sub.keys), headers: { TTL: '7200', Urgency: 'high', 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', Authorization: vapid(D.sub.endpoint, D, now) } });
      log.push(`${dev} · ${m.t} · ${r.status}`);
      if(r.status === 404 || r.status === 410) { S.dead[dev] = D.sub.endpoint.slice(-24); change = true; break; }   // appli désinstallée ou notifications coupées
      if(!r.ok) {   // refusée : le créneau reste à faire, on réessaiera au prochain passage
        const why = (await r.text()).slice(0, 200); log.push('   ' + why); S.err = { at: Date.now(), dev, status: r.status, why }; change = true;
        const old = ((S.sent || {})[dev] || {})[m.lang]; if(old) P.sent[m.lang] = old; else delete P.sent[m.lang];
      }
    }
    S.sent[dev] = P.sent; if(P.test) S.test[dev] = D.test;
    if(JSON.stringify([S.sent[dev], S.test[dev]]) !== before) change = true;
  }
  if(change) for(let i = 0, sha = mark && mark.sha; ; i++) try {
    await api('PUT', 'rappels/envoye.json', { message: 'Rappels envoyés', content: Buffer.from(JSON.stringify(S)).toString('base64'), ...(sha ? { sha } : {}) }); break;
  } catch(e) { if(i > 3 || ![409, 422].includes(e.status)) throw e; await new Promise(ok => setTimeout(ok, 500 * (i + 1))); sha = ((await dir('rappels')).find(f => f.name === 'envoye.json') || {}).sha; }
  return log;
}
module.exports = { encrypt, vapid, local, left, message, plan, run };
if(require.main === module) run(process.env, fetch, Date.now()).then(L => console.log(L.join('\n') || 'Rien à envoyer.')).catch(e => { console.error(e.message); process.exit(1); });
