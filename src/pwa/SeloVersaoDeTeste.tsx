import { cn } from "@/lib/utils";

/**
 * O SELO DA VERSÃO DE TESTE (Fase 1). O deploy de pré-visualização é público por
 * natureza (um link HTTPS que alguém pode abrir), e a regra do plano é que ele não leva
 * nenhum dado real. O selo diz isso na tela, em toda tela, inclusive no onboarding, para
 * que ninguém, nem o dono no celular, confunda esta instalação com o Settle de verdade
 * e digite números reais nela.
 *
 * Mora embaixo, à esquerda, logo acima da barra de navegação: no topo ele cobria o
 * nome do mês na régua, e à direita disputaria o botão de lançamento rápido. Não
 * recebe toque (pointer-events-none), então nada embaixo dele deixa de funcionar. A
 * entrada do modo nuvem, que não tem régua nem barra, o leva para o alto com `className`.
 *
 * Liga só no build com VITE_VERSAO_TESTE=1. O build da 4599 não passa a variável, então
 * lá o selo nem existe.
 */
export function SeloVersaoDeTeste({ className }: { className?: string }) {
  if (import.meta.env.VITE_VERSAO_TESTE !== "1") return null;
  return (
    <div
      role="status"
      data-testid="selo-versao-de-teste"
      className={cn("pointer-events-none fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] left-[max(0.75rem,env(safe-area-inset-left))] z-[60] whitespace-nowrap rounded-full border border-warning/50 bg-background/90 px-2.5 py-0.5 txt-secundario font-semibold text-warning backdrop-blur lg:bottom-4", className)}
    >
      Versão de teste: sem dados reais
    </div>
  );
}
