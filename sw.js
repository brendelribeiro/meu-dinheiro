// Deixa o app abrir sem internet. Com internet, busca sempre a versão mais nova;
// sem ela (ou se demorar mais de 3 segundos), usa a cópia guardada no aparelho.
// Aqui ficam só os arquivos do app. Seus dados ficam no IndexedDB.
const COPIA = 'meu-dinheiro-app';
const ESPERA = 3000;

// Ao criar um arquivo em js/, inclua aqui. O teste "offline" confere esta lista.
const ARQUIVOS = [
  './', 'index.html', 'manifest.webmanifest', 'css/estilo.css',
  'icones/icone-192.png', 'icones/icone-512.png', 'icones/icone-recortavel.png',
  'js/app.js', 'js/backup.js', 'js/banco.js', 'js/calculos.js', 'js/cartao.js', 'js/componentes.js', 'js/config.js',
  'js/contas.js', 'js/desejos.js', 'js/dividas.js', 'js/formato.js', 'js/instalar.js', 'js/interface.js', 'js/metas.js',
  'js/nuvem.js', 'js/potes.js', 'js/relatorio.js',
  'js/telas/backup.js', 'js/telas/cartao.js', 'js/telas/config.js', 'js/telas/contas.js', 'js/telas/desejos.js',
  'js/telas/dividas.js', 'js/telas/extrato.js', 'js/telas/inicio.js', 'js/telas/metas-formularios.js',
  'js/telas/metas.js', 'js/telas/nuvem.js', 'js/telas/registrar.js', 'js/telas/relatorio.js',
];

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const copia = await caches.open(COPIA);
    await copia.addAll(ARQUIVOS.map((a) => new Request(a, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (e) => {
  const doApp = new URL(e.request.url).origin === location.origin;
  if (e.request.method !== 'GET' || !doApp) return;
  e.respondWith(responder(e));
});

async function responder(e) {
  const copia = await caches.open(COPIA);
  const guardada = await copia.match(e.request, { ignoreSearch: true });
  if (!guardada) return fetch(e.request); // não faz parte do app
  const daRede = fetch(e.request, { cache: 'no-cache' }).then(async (resposta) => {
    if (!resposta.ok) throw new Error(`resposta ${resposta.status}`);
    const { origin, pathname } = new URL(e.request.url);
    await copia.put(origin + pathname, resposta.clone());
    return resposta;
  });
  e.waitUntil(daRede.catch(() => {}));
  const demora = new Promise((resolver) => { setTimeout(() => resolver(guardada), ESPERA); });
  return Promise.race([daRede.catch(() => guardada), demora]);
}
