// O CHIP DA COLUNA «ONDE», nas duas tabelas que a têm.
//
// O DEFEITO QUE ELE CONSERTA (relato dele, 12/08): "no tema escuro, por exemplo o nubank
// que é roxo dá uma apagada". Estava certo, e não era impressão. O chip desenhava o glifo
// com `LogoBanco` cru, que para marca monocromática herda a cor de quem chama: o roxo do
// Nubank (#820AD1) saía direto sobre o carvão do card, e roxo escuro sobre quase-preto é
// um borrão. Quanto mais escura a cor da marca, pior, e as marcas escuras são justamente
// as que o olho usa para achar a linha na varredura.
//
// A CORREÇÃO É INVERTER, não clarear (pedido dele: "quando o fundo for na cor da marca a
// logo fica branca"). O disco passa a ser a cor CHEIA da marca e o glifo vira branco ou
// escuro por cima, conforme a luminância da própria marca. Assim o contraste não depende
// mais do tema: a marca carrega o fundo dela junto, e o mesmo chip funciona no carvão e
// no papel. De quebra é o que ele pediu por último, dar destaque ao logo: um disco cheio
// é o que o olho acha primeiro numa tabela de 50 linhas.
//
// Nada disso é lógica nova: `SeloBanco` já sabia fazer via `sobreCor`, e era usado assim
// no seletor de filtro. A tabela é que tinha ficado para trás.
//
// MARCA COM DESENHO PRÓPRIO NÃO INVERTE, e isso é do `SeloBanco`: Itaú laranja e afins
// trazem a chapa oficial e ignoram a cor de fora, porque laranja do Itaú é laranja. O
// disco embaixo fica escondido sob a chapa, sem prejuízo.
//
// O TEXTO FICA NEUTRO, que é a decisão dele de 12/08 sobre o filtro, agora valendo também
// aqui: "o ícone preciso que tenha as cores dos seus respectivos bancos, os textos podem
// ser cor default". Nome de cartão pintado da cor da marca compete com a tabela inteira e
// ainda cai em contraste, porque cor de marca é escolhida para caber num cartão de
// plástico, não para ser texto de 10px.

import { SeloComDisco } from "@/components/outliers/logosBancos";

/** A tinta neutra de quem não é cartão: a conta corrente não tem marca. */
const SEM_MARCA = "hsl(var(--muted-foreground))";

export function ChipOnde({ nome, cor, tamanho = 15 }: {
  nome: string;
  /** a cor da marca; ausente para conta corrente */
  cor?: string;
  tamanho?: number;
}) {
  const c = cor ?? SEM_MARCA;
  return (
    <span
      className="inline-flex max-w-full items-center gap-1.5 whitespace-nowrap rounded-full
        border py-0.5 pl-0.5 pr-2 txt-micro font-medium text-foreground"
      style={{
        borderColor: `color-mix(in srgb, ${c} 30%, transparent)`,
        background: `color-mix(in srgb, ${c} 8%, transparent)`,
      }}
    >
      <SeloComDisco nome={nome} tamanho={tamanho} cor={c} />
      <span className="truncate">{nome}</span>
    </span>
  );
}
