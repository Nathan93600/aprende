// ¡Aprende! — js/drapeaux.js : drapeaux sous Windows
// Windows n'a pas d'emojis drapeaux : il écrit « US », « ES »… On ajoute alors une petite police (24 drapeaux, 6 Ko) aux familles de l'appli,
// pour ces caractères seulement. iPhone, Mac et Android ont les leurs : rien n'est chargé.
// Dessins : Twemoji (CC-BY 4.0), voir fonts/LICENCE.txt. Un drapeau absent de la police s'affiche en lettres.
function flagsNative() {
  try {
    const c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true }); c.width = c.height = 40;
    x.fillStyle = '#000'; x.font = '28px sans-serif'; x.textBaseline = 'top'; x.fillText('🇫🇷', 2, 4);
    const d = x.getImageData(0, 0, 40, 40).data; for(let i = 0; i < d.length; i += 4) if(d[i + 3] > 40 && Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]) > 40) return true;   // un pixel en couleur : vrai drapeau
    return false;
  } catch(e) { return true; }
}
function flagsFont() {
  if(document.getElementById('flags-font')) return;
  // mêmes familles et mêmes graisses que le lien Google Fonts d'index.html : le navigateur les réunit
  const F = { Nunito: [600, 700, 800, 900], Poppins: [500, 600, 700, 800], Unbounded: [400, 700, 900], 'DM Sans': [300, 400, 500] }, s = document.createElement('style'); s.id = 'flags-font';
  s.textContent = Object.entries(F).flatMap(([f, W]) => W.map(w => `@font-face{font-family:'${f}';font-weight:${w};src:url(fonts/drapeaux.woff2) format('woff2');unicode-range:U+1F1E6-1F1FF}`)).join('');
  document.head.appendChild(s);
}
if(!flagsNative()) flagsFont();
