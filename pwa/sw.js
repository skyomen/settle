/* Service worker do Outliers (Fase 1, celular).
 *
 * Este arquivo é um MODELO: o plugin `swDaCasca` do vite.config.ts o copia para
 * `dist/sw.js` trocando os dois marcadores das constantes abaixo pela lista exata do
 * que o build gerou e por um hash dela. Em desenvolvimento ele não existe, de propósito.
 *
 * GUARDA SÓ A CASCA. A regra do plano é dura: nenhuma resposta com dado financeiro
 * entra em cache. Por isso não há cache "do que passar": só a lista fechada do build é
 * guardada, e qualquer outra requisição (o JSON da ponte, o exemplo, a nuvem da Fase 2)
 * vai direto para a rede, sem cópia. Um cache oportunista guardaria o primeiro JSON que
 * o app buscasse, e o celular passaria a carregar números de um arquivo velho.
 *
 * Sem skipWaiting: a versão nova espera todas as abas fecharem. Trocar a casca embaixo
 * de uma aba aberta faria ela pedir chunks lazy de um build que já não existe.
 */
const VERSAO = "__VERSAO__";
const CASCA = __CASCA__;
const NOME = `outliers-casca-${VERSAO}`;

self.addEventListener("install", (evento) => {
  evento.waitUntil(caches.open(NOME).then((cache) => cache.addAll(CASCA)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (evento) => {
  evento.waitUntil(
    caches.keys().then((nomes) => Promise.all(
      nomes.filter((n) => n.startsWith("outliers-casca-") && n !== NOME).map((n) => caches.delete(n)),
    )).then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (evento) => {
  const req = evento.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Navegação (abrir o app, F5 numa rota): rede primeiro, para nunca servir HTML velho
  // quando há conexão; sem rede, o index.html da casca abre qualquer rota do SPA. A volta
  // do Google (?code=) também é navegação: vem da rede e não deixa cópia, e as chamadas à
  // nuvem são de outra origem e nem chegam aqui (src/pwa/__tests__/sw.test.ts cobra).
  if (req.mode === "navigate") {
    evento.respondWith(fetch(req).catch(() => caches.match("/index.html")));
    return;
  }

  // Arquivo da casca: nome com hash, imutável, então o cache responde primeiro.
  if (CASCA.includes(url.pathname)) {
    evento.respondWith(caches.match(url.pathname).then((r) => r ?? fetch(req)));
  }
  // Todo o resto segue para a rede sem passar pelo cache.
});
