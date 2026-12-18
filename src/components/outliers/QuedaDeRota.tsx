// O QUE SEGURA A QUEDA DE UMA ROTA (bug do dono, 13/08): "quando estou em alguma página
// por um tempo mais longo e troco a página, ao trocar fica tudo preto, aí preciso
// recarregar a página para voltar".
//
// A CAUSA, MEDIDA E NÃO SUPOSTA. As dez rotas são `lazy()` atrás de um `Suspense` único, e
// o projeto não tinha ErrorBoundary nenhum. Quando o `import()` de uma página falha, o
// componente lança; sem ninguém para segurar, o React desmonta a ÁRVORE INTEIRA e sobra a
// `<div id="root">` vazia. O laço `pages/__tests__/rota-que-falha.test.tsx` mediu o
// `textContent` do app caindo de 4106 para 0 num tick, com o `import()` rejeitando.
//
// POR QUE ACONTECE DEPOIS DE UM TEMPO, que é a parte que parecia mistério: o pedaço de cada
// rota tem o HASH do build no nome. Enquanto a aba fica aberta, um build novo troca esses
// nomes, e o `import()` da PRÓXIMA tela pede um arquivo que não existe mais no servidor. Por
// isso o defeito nunca aparece logo na abertura, e por isso recarregar cura: a recarga busca
// o manifesto novo. É também por isso que o recado OFERECE a recarga em vez de só avisar,
// porque a recarga não é um contorno, é o conserto de verdade para este caso.
//
// O RECADO NÃO É TELA DE ERRO GENÉRICA. Ele diz o que aconteceu na língua do dono e dá o
// botão que resolve. Uma tela de "algo deu errado" sem saída teria trocado a tela preta por
// uma tela cinza, com a mesma pessoa presa do mesmo jeito.

import { Component, type ErrorInfo, type ReactNode } from "react";
import { RotateCw } from "lucide-react";
import { useLocation } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface Props {
  children: ReactNode;
  /**
   * Muda quando a pessoa navega. NÃO é `key`, de propósito: `key` remontaria os filhos a
   * cada troca de rota, e os filhos aqui incluem o `MainLayout` inteiro (sidebar, régua do
   * mês). Trocar de página passaria a piscar a moldura, que é justamente o que o `Suspense`
   * único do `App` foi montado para evitar. Como prop, ela só limpa o erro.
   */
  chaveDeReset: string;
  /**
   * O porquê, quando a causa não é a versão nova: na raiz do modo nuvem (main.tsx) o app
   * acabou de abrir, e dizer que ele "ficou aberto" seria mentir.
   */
  recado?: string;
  /** a moldura do recado fora do miolo do MainLayout, onde ninguém dá margem nem área segura */
  className?: string;
}

interface State { erro: Error | null }

export class LimiteDeRota extends Component<Props, State> {
  state: State = { erro: null };

  static getDerivedStateFromError(erro: Error): State {
    return { erro };
  }

  componentDidCatch(erro: Error, info: ErrorInfo) {
    console.error("A rota caiu:", erro, info.componentStack);
    // Versão nova no ar: atualiza sozinho uma vez e volta para a mesma rota.
    const chave = "settle-recarregou-rota";
    const ultima = Number(sessionStorage.getItem(chave) ?? 0);
    if (Date.now() - ultima > 60_000) {
      sessionStorage.setItem(chave, String(Date.now()));
      navigator.serviceWorker?.getRegistration().then(r => r?.update()).finally(() => location.reload());
    }
  }

  componentDidUpdate(anterior: Props) {
    // sair da rota quebrada limpa o recado: ficar preso nele seria a tela preta de novo,
    // só que cinza
    if (this.state.erro && anterior.chaveDeReset !== this.props.chaveDeReset) {
      this.setState({ erro: null });
    }
  }

  render() {
    if (!this.state.erro) return this.props.children;
    return (
      <div role="alert" className={cn("mt-4 rounded-2xl p-6 text-center surface", this.props.className)}>
        <p className="font-display text-[19px] font-semibold">Esta página não chegou</p>
        <p className="mx-auto mt-2 max-w-[46ch] txt-secundario text-muted-foreground">
          {this.props.recado ?? <>
            O app ficou aberto enquanto uma versão nova subiu, então o pedaço desta tela
            mudou de endereço. Recarregar resolve, e o seu plano continua salvo.
          </>}
        </p>
        <Button className="mt-4 rounded-full" onClick={async () => {
          sessionStorage.removeItem("settle-recarregou-rota");
          const registros = await navigator.serviceWorker?.getRegistrations().catch(() => []) ?? [];
          await Promise.all(registros.map(r => r.unregister()));
          if ("caches" in window) await Promise.all((await caches.keys()).map(n => caches.delete(n)));
          window.location.reload();
        }}>
          <RotateCw size={15} aria-hidden /> Recarregar
        </Button>
      </div>
    );
  }
}

/**
 * O limite já ligado à navegação. Mora dentro do Router porque é de lá que sai a chave que
 * limpa o recado quando a pessoa troca de página.
 */
export function QuedaDeRota({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  return <LimiteDeRota chaveDeReset={pathname}>{children}</LimiteDeRota>;
}
