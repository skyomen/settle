// O NÚMERO QUE CHEGA, EM VEZ DE APARECER (spec 08/08).
//
// O saldo, a sobra e o total do patrimônio são os números que ele OLHA, e olhar é
// diferente de varrer. Hoje eles trocam de valor num salto: você muda o mês e o número já
// está lá, outro, sem ter passado por lugar nenhum. Aqui ele percorre a distância entre o
// valor antigo e o novo, e o percurso é a informação: dá para sentir se subiu muito ou
// pouco antes de ler o número.
//
// A CURVA É `easeOutExpo`, que sai rápido e pousa devagar. Num app de dinheiro isso
// importa mais do que parece: a maior parte do tempo o número já está perto do final,
// legível, e não numa contagem lenta que obriga a esperar para saber quanto é.
//
// O NÚMERO NUNCA MENTE, e esta é a lei da peça: ela NÃO tem formatador próprio. Recebe o
// mesmo `fmtBRL` ou `fmtBRLcent` que a tela já usava, e o último quadro é exatamente o
// valor final. Um contador que arredondasse do seu jeito criaria dois números para a mesma
// coisa dentro do mesmo app.
//
// FORA DE LANÇAMENTOS, por decisão do spec: lá ele varre a tabela linha a linha caçando o
// lançamento que bate com a fatura, e movimento atrapalha a caçada. Há um teste guardando
// essa fronteira.

import { useEffect, useRef, useState, type ReactNode } from "react";
import { fmtBRL } from "@/lib/outliers";
import { prefereMenosMovimento } from "@/components/outliers/useDesenhoDeEntrada";
import { emCena, esperaDaPeca } from "@/components/outliers/cena";
import { cn } from "@/lib/utils";

/** O tempo padrão da chegada: rápido o bastante para não virar espera. */
export const DURACAO_CONTAGEM = 900;

export function NumeroQueConta({
  valor, formatar = fmtBRL, duracao = DURACAO_CONTAGEM, className, desenhar, svg,
}: {
  valor: number;
  /** o formatador que a tela já usava; a peça nunca inventa o seu */
  formatar?: (v: number) => string;
  duracao?: number;
  className?: string;
  /**
   * reparte o texto já formatado para desenhar (os centavos menores do Início, 13/12);
   * não formata nada: o texto de cada quadro continua sendo o do `formatar`
   */
  desenhar?: (texto: string) => ReactNode;
  /** dentro de um <text> de SVG (o centro da rosca, 13/12): desenha um <tspan> */
  svg?: boolean;
}) {
  const [texto, setTexto] = useState(() => formatar(prefereMenosMovimento() ? valor : 0));

  /**
   * O FORMATADOR VIAJA POR REF, e não pela lista de dependências, pela mesma razão do
   * `useItensQueSurgem` deste arquivo vizinho: quem chama costuma passar uma função inline
   * (`v => fmtBRL(v, true)`), que nasce nova a cada render. Dependendo dela, o efeito
   * reiniciaria em toda render e a contagem nunca chegaria ao fim.
   */
  const formatarRef = useRef(formatar);
  formatarRef.current = formatar;

  /** De onde a próxima contagem parte. Começa em zero: a primeira é a chegada da tela. */
  const anterior = useRef(0);

  /**
   * NO CELULAR, A PRIMEIRA CONTAGEM ESPERA A ZONA (13/12): a tela chega em duas etapas e,
   * contando desde a montagem, o número terminava ainda embaçado, antes de alguém vê-lo.
   * Na cena, a chegada espera a zona se revelar e dura o mesmo que um gráfico leva para
   * ganhar corpo. As contagens seguintes (troca de mês) seguem no tempo de sempre.
   */
  const caixa = useRef<Element | null>(null);
  const primeira = useRef(true);

  useEffect(() => {
    const de = anterior.current;
    anterior.current = valor;

    // quem pediu menos movimento recebe o estado final, sem um quadro sequer
    if (prefereMenosMovimento() || de === valor) {
      setTexto(formatarRef.current(valor));
      return;
    }

    const naCena = primeira.current && emCena(caixa.current);
    primeira.current = false;
    const espera = naCena ? esperaDaPeca(caixa.current!) : 0;
    const tempo = naCena ? Math.max(duracao, 1400) : duracao;

    let pedido = 0;
    let inicio: number | undefined;
    const passo = (agora: number) => {
      // o relógio é o do próprio quadro: um `performance.now()` à parte abriria uma
      // diferença entre o tempo que a peça mede e o tempo em que ela é desenhada
      if (inicio === undefined) inicio = agora + espera;
      if (agora < inicio) { pedido = requestAnimationFrame(passo); return; }
      const p = Math.min(1, (agora - inicio) / tempo);
      const eased = 1 - Math.pow(2, -10 * p);
      setTexto(formatarRef.current(p === 1 ? valor : de + (valor - de) * eased));
      if (p < 1) pedido = requestAnimationFrame(passo);
    };
    pedido = requestAnimationFrame(passo);

    // no desmonte E quando o valor muda no meio: sem isto, duas contagens disputam o
    // mesmo texto e o número pisca entre dois destinos
    return () => cancelAnimationFrame(pedido);
  }, [valor, duracao]);

  // `nums` entra sempre: sem `tabular-nums` a largura do texto pula a cada quadro
  // com menos movimento o valor sai direto do render: esperar o efeito deixava um quadro
  // com o número do mês velho ao lado do rótulo novo (revisor de movimento, 13/12)
  const mostrado = prefereMenosMovimento() ? formatar(valor) : texto;
  const conteudo = desenhar ? desenhar(mostrado) : mostrado;
  const guardar = (el: Element | null) => { caixa.current = el; };
  return svg
    ? <tspan ref={guardar} className={cn("nums", className)}>{conteudo}</tspan>
    : <span ref={guardar} className={cn("nums", className)}>{conteudo}</span>;
}
