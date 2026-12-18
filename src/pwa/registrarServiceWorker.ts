/**
 * Onde o service worker pode nascer (Fase 1, celular).
 *
 * A 4599 TEM QUE CONTINUAR IGUAL (AGENTS.md §6): ela serve o mesmo build, então a
 * decisão não pode ser de build, tem que ser de endereço. Um service worker lá passaria
 * a servir a casca do cache e a sobreviver a um "atualizar-outliers" até todas as abas
 * fecharem, que é exatamente a mudança de comportamento que a regra proíbe.
 *
 * - HTTPS: é o deploy, onde o app é instalado no celular. Liga.
 * - http://localhost acima da 5400: são as portas de QA, onde o roteiro precisa provar
 *   que o app abre offline. Liga.
 * - Qualquer outra coisa (4599, 8080 do dev, IP da rede): não liga.
 */
export function podeRegistrar(local: Pick<Location, "protocol" | "hostname" | "port">): boolean {
  if (local.protocol === "https:") return true;
  const porta = Number(local.port);
  return local.protocol === "http:"
    && (local.hostname === "localhost" || local.hostname === "127.0.0.1")
    && Number.isInteger(porta) && porta > 5400;
}

export function registrarServiceWorker(): void {
  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
  if (!podeRegistrar(window.location)) return;
  window.addEventListener("load", () => {
    // Falhar aqui só tira o modo offline; o app segue inteiro, então não há aviso na tela.
    navigator.serviceWorker.register("/sw.js").catch(() => undefined);
  });
}
