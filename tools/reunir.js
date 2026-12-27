#!/usr/bin/env node
/*
 * ¡Aprende! — réunit les sauvegardes de tous les appareils en un seul fichier, pour le génère.
 *
 *   node tools/reunir.js <dossier du dépôt aprende-sauvegardes> <sortie.json>
 *
 * L'appli elle-même fait le travail (js/fusion.js), dans un navigateur sans interface, devant une copie du dépôt en mémoire :
 * rien n'est écrit dans le dépôt. Le résultat a le même format que « Exporter ».
 */
const fs = require('fs'), path = require('path'), http = require('http');
const { chromium } = require('playwright'), { fakeGitHub, TOK } = require('../tests/github.js');
const [repo, out] = process.argv.slice(2), ROOT = path.resolve(__dirname, '..');
if(!repo || !out) { console.error('Usage : node tools/reunir.js <dossier du dépôt> <sortie.json>'); process.exit(1); }
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };
(async () => {
  const G = { files: {}, priv: true, fail: 0, puts: 0, log: [] };
  (function walk(d, rel) { for(const f of fs.readdirSync(d, { withFileTypes: true })) { if(f.name.startsWith('.')) continue; const p = path.join(d, f.name), r = rel ? rel + '/' + f.name : f.name; if(f.isDirectory()) walk(p, r); else if(/\.json$/.test(f.name)) G.files[r] = fs.readFileSync(p); } })(path.resolve(repo), '');
  const srv = http.createServer((q, r) => { const p = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]).replace(/^\/+/, '') || 'index.html'); fs.readFile(p, (e, b) => { if(e || !p.startsWith(ROOT)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'Content-Type': MIME[path.extname(p)] || 'application/octet-stream' }); r.end(b); }); });
  await new Promise(ok => srv.listen(0, '127.0.0.1', ok));
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({ serviceWorkers: 'block' }); await ctx.route(/googleapis/, x => x.abort()); await ctx.route('https://api.github.com/**', fakeGitHub(G, TOK));
    const p = await ctx.newPage(); p.on('dialog', d => d.accept()); await p.goto(`http://127.0.0.1:${srv.address().port}/index.html`); await p.waitForFunction(() => typeof fuSync === 'function' && document.querySelector('.screen.active')); await p.waitForTimeout(500);
    const r = await p.evaluate(async tok => { crsSetJ('gh_backup', { repo: 'moi/aprende-sauvegardes', token: tok }); fuReset(); const ok = await fuSync({ pull: true }); return ok ? { data: buildProgressExport(), devs: fuLoad().devs } : { err: fuLoad().err }; }, TOK);
    if(r.err) throw new Error(r.err);
    fs.writeFileSync(out, JSON.stringify(r.data, null, 2));
    const L = r.data.srs_revlog; console.log(`${L.length} révisions, la dernière le ${new Date(L.length ? L[L.length - 1][1] : 0).toLocaleString('fr-FR', { timeZone: 'Europe/Paris' })} · ${r.data.pending_words.length} mots en attente · ${r.data.oral_reports.length} rapports`);
    for(const d in r.devs) console.log(`  ${d} : ${new Date(r.devs[d]).toLocaleString('fr-FR', { timeZone: 'Europe/Paris' })}`);
  } finally { await browser.close(); srv.close(); }
})().catch(e => { console.error('Échec : ' + e.message); process.exit(1); });
