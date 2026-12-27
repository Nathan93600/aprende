// GitHub simulé : un dépôt en mémoire, avec les mêmes réponses que l'API. G.fail : panne ; G.lose : l'écriture passe mais la réponse se perd ; G.race : un autre appareil vient d'écrire
const shaOf = b => require('crypto').createHash('sha1').update(b).digest('hex');
function fakeGitHub(G, TOK) {
  return async rt => {
    const q = rt.request(), H = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type', 'access-control-allow-methods': 'GET, PUT' }, rep = (status, b, raw) => rt.fulfill({ status, headers: { ...H, 'content-type': 'application/json' }, body: raw ? b : JSON.stringify(b) }).catch(() => {});
    if(q.method() === 'OPTIONS') return rt.fulfill({ status: 204, headers: H });
    G.log.push(q.method() + ' ' + q.url().slice(28));
    if(G.fail === 'net') return rt.abort(); if(G.fail) return rep(G.fail, { message: 'erreur' });
    if(q.headers().authorization !== 'Bearer ' + TOK) return rep(401, { message: 'Bad credentials' });
    const m = new URL(q.url()).pathname.match(/^\/repos\/moi\/aprende-sauvegardes(?:\/contents\/?(.*))?$/); if(!m) return rep(404, { message: 'Not Found' });
    if(m[1] === undefined) return rep(200, { full_name: 'moi/aprende-sauvegardes', private: G.priv });
    const path = decodeURIComponent(m[1]), f = G.files[path];
    if(q.method() === 'PUT') {
      if(G.race > 0) { G.race--; return rep(409, { message: 'is at 1a2b but expected 3c4d' }); }
      const b = JSON.parse(q.postData()), buf = Buffer.from(b.content, 'base64'); G.puts++;
      if(f && !b.sha) return rep(422, { message: 'Invalid request. "sha" wasn\'t supplied.' }); if(f && b.sha !== shaOf(f)) return rep(409, { message: path + ' does not match ' + b.sha });
      G.files[path] = buf; if(/^Sauvegarde/.test(b.message)) G.msg = b.message; if(G.lose > 0) { G.lose--; return rt.abort(); } return rep(f ? 200 : 201, { content: { path, sha: shaOf(buf), size: buf.length } });
    }
    if(f) return /raw/.test(q.headers().accept) ? rep(200, f.toString(), true) : rep(200, { path, sha: shaOf(f), size: f.length, content: '', encoding: 'none' });
    const kids = {}; Object.keys(G.files).filter(k => !path || k.startsWith(path + '/')).forEach(k => { const rest = path ? k.slice(path.length + 1) : k, n = rest.split('/')[0], full = (path ? path + '/' : '') + n; kids[n] = rest.includes('/') ? { type: 'dir', name: n, path: full, size: 0 } : { type: 'file', name: n, path: full, size: G.files[k].length, sha: shaOf(G.files[k]) }; });
    return Object.keys(kids).length ? rep(200, Object.values(kids)) : rep(404, { message: path ? 'Not Found' : 'This repository is empty.' });
  };
}
const TOK = 'github_pat_' + 'A1b2C3d4E5f6G7h8I9j0K1';
module.exports = { fakeGitHub, shaOf, TOK };
