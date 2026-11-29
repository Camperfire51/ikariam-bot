// Sahte oyun sayfası: bot panellerini oyun olmadan tarayıcıda denemek için.
// Çalıştır: node test/sahte-oyun.js   →   http://localhost:8765 aç.
// manifest.json'daki bütün src/*.js dosyalarını sırayla yükler (dosyalar her istekte diskten okunur; düzenleyip
// sayfayı yenilemek yeter). Oyunun /index.php istekleri boş bir yanıt alır: paneller kurulur ve tıklanabilir,
// botlar çalışmaya başlar ama oyundan veri okuyamadıkları için durum satırında "okunamadı" hatası gösterirler (normal).
// Sayfadaki yakalanmamış JS hataları window.__errors dizisinde toplanır (konsolda: __errors).
// Kayıtlar (localStorage) bu adrese özeldir; temiz başlamak için konsolda localStorage.clear() ve yenile.
// Sahte hesapta iki şehir var: 101 "Ana" ve 102 "Sömürge".
const http = require('http');
const fs = require('fs');
const path = require('path');

const REPO = path.join(__dirname, '..');
const PORT = Number(process.env.PORT) || 8765;

const page = () => {
  const files = JSON.parse(fs.readFileSync(path.join(REPO, 'manifest.json'), 'utf8')).content_scripts[0].js;
  return `<!doctype html><html><head><meta charset="utf-8"><title>Sahte Ikariam</title></head>
<body style="background:#e8dcc0;height:100vh;margin:0">
<script>
window.ikariam = { model: { avatarId: 1, actionRequest: 'tok', relatedCityData: {
  city_101: { id: 101, name: 'Ana', coords: '[50:50] ', relationship: 'ownCity' },
  city_102: { id: 102, name: 'Sömürge', coords: '[51:51] ', relationship: 'ownCity' } } } };
window.__errors = [];
window.addEventListener('error', (e) => window.__errors.push(String(e.message) + ' @' + (e.filename || '').split('/').pop() + ':' + e.lineno));
window.addEventListener('unhandledrejection', (e) => window.__errors.push('promise: ' + ((e.reason && e.reason.message) || e.reason)));
</script>
${files.map((f) => `<script src="/${f}"></script>`).join('\n')}
</body></html>`;
};

http
  .createServer((req, res) => {
    const url = decodeURIComponent(req.url.split('?')[0]);
    if (url === '/') {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      return res.end(page());
    }
    if (url === '/index.php') {
      res.setHeader('Content-Type', 'application/json');
      return res.end(JSON.stringify([['updateGlobalData', { actionRequest: 'tok2' }]]));
    }
    const f = path.normalize(path.join(REPO, url));
    if (f.startsWith(path.normalize(REPO + path.sep)) && fs.existsSync(f) && fs.statSync(f).isFile()) {
      res.setHeader('Content-Type', f.endsWith('.js') ? 'text/javascript; charset=utf-8' : 'application/json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      return res.end(fs.readFileSync(f));
    }
    res.statusCode = 404;
    res.end('yok');
  })
  .listen(PORT, () => console.log(`Sahte oyun: http://localhost:${PORT}`));
