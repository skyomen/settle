/**
 * DialogoDaCasa: a pele única de todo pop-up do app.
 *
 * O dono elegeu o visual do "+" (o QuickAdd, que é um PopoverContent): superfície
 * elevada e acinzentada, canto BEM redondo, hairline discreta e sombra funda. Todo o
 * resto da casa usava o `DialogContent` cru do shadcn, com `bg-background`, borda de
 * sistema e `sm:rounded-lg`. O `sm:` era o detalhe cruel: em 390px o canto arredondado
 * simplesmente não existia, e o diálogo virava um retângulo colado nas bordas.
 *
 * Aqui a pele nasce igual para todos e o canto vale em QUALQUER largura de tela.
 *
 * Duas correções estruturais viajam junto com a pele, e as duas são de invólucro,
 * nunca de conteúdo:
 *
 *  1. LARGURA. As telas escolhiam a largura no olho, uma a uma (360, 380, 400, 420,
 *     430, 440, 460, 480 e 760). Viraram três tamanhos nomeados. O `w-[calc(100%-2rem)]`
 *     garante a folga lateral de 1rem em telas estreitas, que é o que faz o canto
 *     redondo aparecer no celular em vez de sumir na borda.
 *
 *  2. VAZAMENTO HORIZONTAL. O `DialogContent` é um `grid`, e item de grid nasce com
 *     `min-width: auto`: um filho largo (a tabela do wizard de fechamento, por exemplo)
 *     estica a trilha para além do próprio diálogo. Era daí o estouro medido no
 *     fechamento em 390px. O `grid-cols-[minmax(0,1fr)]` trava a trilha na largura do
 *     diálogo, e o miolo repassa a mesma trava para dentro.
 *
 * É PELE, NÃO MECÂNICA: foco, Esc, scroll interno e o comportamento de cada diálogo
 * seguem exatamente como estavam. Quem manda no `open`, no `onOpenChange` e no que
 * acontece ao fechar continua sendo cada tela.
 *
 * A mesma pele veste três invólucros, porque a casa tem três jeitos de aparecer por
 * cima: `DialogoDaCasa` (o pop-up), `AlertaDaCasa` (a confirmação) e `GavetaDaCasa` (o
 * painel lateral). Os três leem as MESMAS constantes de superfície, e é isso que
 * impede a próxima onda de reabrir a divergência.
 */
import * as React from "react";

import { AlertDialogContent } from "@/components/ui/alert-dialog";
import { DialogContent } from "@/components/ui/dialog";
import { SheetContent } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { LogoOutliers } from "@/components/outliers/LogoOutliers";

/** Os três tamanhos da casa, no lugar das nove larguras improvisadas. */
export type TamanhoDaCasa = "estreito" | "padrao" | "largo" | "panoramico";

/** O teto de cada tamanho. O largo é do wizard de fechamento, que é tabela e pede espaço. */
const LARGURA_DA_CASA: Record<TamanhoDaCasa, string> = {
  estreito: "max-w-[400px]",
  padrao: "max-w-[480px]",
  largo: "max-w-[760px]",
  /**
   * O PANORÂMICO É DA CONFERÊNCIA DE FATURA (11/08). Ele existe porque a peça é uma
   * TABELA que se lê ao lado do extrato do banco: descrição, categoria e valor precisam
   * caber na mesma linha sem truncar, senão a comparação item a item, que é a tarefa
   * inteira, vira rolagem horizontal. Não use para diálogo de decisão: largura demais
   * espalha o olho quando a pergunta é curta.
   */
  panoramico: "max-w-[1100px]",
};

/**
 * O esqueleto da pele. O `w-[calc(100%-2rem)]` é a folga que mantém o canto visível em
 * 390px; o `grid-cols-[minmax(0,1fr)]` é a trava que impede a trilha de esticar.
 */
// O `sm:rounded-3xl` não é enfeite repetido: o `DialogContent` cru traz um
// `sm:rounded-lg`, e o tailwind-merge trata prefixo de breakpoint como chave própria,
// então sem este par explícito o canto voltaria a encolher de 24px para 16px a partir
// de 640px. O canto grande tem que valer em TODA largura, que é o pedido.
// A TRAVA DE ALTURA (relato dele, 12/08: "ao add cartão não consigo rolar a página com o
// mouse"). O diálogo não tinha teto nem overflow: formulário alto simplesmente vazava para
// fora da viewport, com o rodapé e o botão de salvar em lugar nenhum. O `ModalConferencia`
// já tinha resolvido isso por conta própria, o que escondeu o buraco: uma tela consertada
// e as outras vinte e duas não. `dvh` e não `vh` porque no mobile a barra do navegador
// come `vh` e o teto ficaria alto demais justamente onde a tela é menor.
const PELE_DA_CASA =
  "w-[calc(100%_-_2rem)] max-h-[calc(100dvh_-_2rem_-_env(safe-area-inset-top)_-_env(safe-area-inset-bottom))] grid-rows-[auto_minmax(0,1fr)] " +
  "grid-cols-[minmax(0,1fr)] gap-0 overflow-hidden rounded-3xl sm:rounded-3xl border p-0 " +
  "bg-popover text-popover-foreground";

/**
 * O acabamento que o CSS de utilidade não alcança, copiado do "+" para que as duas
 * superfícies sejam a mesma coisa: o cinza elevado, a hairline de 12% e a sombra funda
 * com o halo lime da marca.
 */
const ESTILO_DA_CASA: React.CSSProperties = {
  background: "hsl(var(--card-elevated))",
  borderColor: "hsl(var(--foreground) / 0.12)",
  boxShadow: "0 40px 80px -20px hsl(var(--background) / 0.9), 0 0 60px -20px hsl(var(--primary) / 0.3)",
};

/** A faixa do topo: o wordmark à esquerda, e o X do fechar sempre no mesmo canto. */
function FaixaDaCasa({ marca }: { marca: string }) {
  return (
    <div
      data-faixa-da-casa=""
      className="rounded-t-3xl px-5 pb-2.5 pt-4"
      style={{ background: "linear-gradient(180deg, hsl(var(--primary) / 0.08), transparent)" }}
    >
      {marca === "Settle"
        ? <LogoOutliers alturaClasse="h-[17px]" />
        : <span className="wordmark">{marca}</span>}
    </div>
  );
}

/**
 * O miolo, com o respiro que antes vinha do `p-6`. O arranjo interno vem de fora porque
 * diálogo e gaveta empilham diferente: o diálogo é uma grade travada na largura, e a
 * gaveta é uma coluna alta que precisa ceder altura para a lista que rola dentro dela.
 */
function MioloDaCasa({ className, children }: {
  className?: string;
  children?: React.ReactNode;
}) {
  return <div className={cn("px-5 pb-5 pt-2", className)}>{children}</div>;
}

/**
 * A trava de largura do diálogo: item de grade nasce com `min-width: auto` e estica.
 *
 * E a de ALTURA junto: `min-h-0` é o que deixa esta linha da grade encolher (sem ele a
 * linha cresce com o conteúdo e o teto da pele não segura nada), e o `overflow-y-auto` é
 * quem finalmente dá a rolagem que faltava. Quem quiser rolagem própria por dentro, como
 * a janela de conferir fatura, passa `overflow-hidden` no `classeDoMiolo`.
 *
 * E A TRILHA MEDE O CONTEÚDO (`auto-rows-max`, conserto de 23/08). Numa grade de altura
 * definida, o filho que declara `min-height` EXPLÍCITO perde o mínimo automático (que é
 * o tamanho do conteúdo) e a trilha dele é espremida para o espaço que sobra: foi assim
 * que o wizard de fechamento (passo em `min-h-[220px]`) vazou por cima do rodapé
 * "Voltar / Avançar", pintado sobre as linhas de fatura. Com `max-content` a trilha
 * nunca fica menor que o conteúdo; quem não couber rola no miolo, que é o contrato daqui.
 */
const MIOLO_DO_DIALOGO =
  "grid min-h-0 auto-rows-max grid-cols-[minmax(0,1fr)] gap-4 overflow-y-auto overscroll-contain";

type PropsConteudo = React.ComponentPropsWithoutRef<typeof DialogContent>;

export interface PropsDialogoDaCasa extends PropsConteudo {
  /** estreito, padrao ou largo. O padrão é `padrao`. */
  tamanho?: TamanhoDaCasa;
  /** O wordmark da faixa. O padrão é a marca da casa. */
  marca?: string;
  /**
   * O arranjo do miolo, para o diálogo que tem uma REGIÃO que rola por dentro em vez de
   * a janela inteira rolar. A conferência de fatura é o caso: cabeçalho e KPIs ficam
   * parados e só a tabela desce. Sem isto o miolo é bloco comum e a tabela empurra o
   * modal para fora da tela.
   */
  classeDoMiolo?: string;
}

/**
 * Substituto direto do `DialogContent`. Mesmos filhos, mesmas props, mesma mecânica:
 * o que muda é a pele e o fato de a largura vir de um nome em vez de um chute.
 */
export const DialogoDaCasa = React.forwardRef<
  React.ElementRef<typeof DialogContent>,
  PropsDialogoDaCasa
>(({ tamanho = "padrao", marca = "Settle", classeDoMiolo, className, style, children, ...props }, ref) => (
  <DialogContent
    ref={ref}
    data-dialogo-da-casa={tamanho}
    className={cn(PELE_DA_CASA, LARGURA_DA_CASA[tamanho], className)}
    style={{ ...ESTILO_DA_CASA, ...style }}
    {...props}
  >
    <FaixaDaCasa marca={marca} />
    <MioloDaCasa className={cn(MIOLO_DO_DIALOGO, classeDoMiolo)}>{children}</MioloDaCasa>
  </DialogContent>
));
DialogoDaCasa.displayName = "DialogoDaCasa";

type PropsConteudoAlerta = React.ComponentPropsWithoutRef<typeof AlertDialogContent>;

export interface PropsAlertaDaCasa extends PropsConteudoAlerta {
  tamanho?: TamanhoDaCasa;
  marca?: string;
}

/**
 * A mesma pele para o `AlertDialogContent` das confirmações. Sem X de fechar, e é de
 * propósito: alerta pede uma escolha explícita, e tirar o X seria mudar a mecânica.
 */
export const AlertaDaCasa = React.forwardRef<
  React.ElementRef<typeof AlertDialogContent>,
  PropsAlertaDaCasa
>(({ tamanho = "padrao", marca = "Settle", className, style, children, ...props }, ref) => (
  <AlertDialogContent
    ref={ref}
    data-dialogo-da-casa={tamanho}
    className={cn(PELE_DA_CASA, LARGURA_DA_CASA[tamanho], className)}
    style={{ ...ESTILO_DA_CASA, ...style }}
    {...props}
  >
    <FaixaDaCasa marca={marca} />
    {/* o alerta não ganha miolo configurável: ele é pergunta curta, nunca região que
        rola por dentro, e dar a alavanca aqui só convidaria a enfiar tabela num alerta */}
    <MioloDaCasa className={MIOLO_DO_DIALOGO}>{children}</MioloDaCasa>
  </AlertDialogContent>
));
AlertaDaCasa.displayName = "AlertaDaCasa";

/**
 * A GAVETA DA CASA: a mesma pele para os painéis laterais.
 *
 * Sobraram dois `SheetContent` crus em Lançamentos (o editor de lançamento e a revisão
 * por dono antigo) enquanto os 23 pop-ups da casa já vestiam a pele do "+". Eles abriam
 * com `bg-background`, canto reto e sem a faixa: dentro do mesmo app, dois painéis de
 * outro app.
 *
 * A gaveta nasce AQUI, e não numa cópia do estilo em cada tela, porque pele repetida é
 * pele que volta a divergir na próxima onda. O que ela compartilha com o diálogo é o
 * essencial: a superfície elevada, a hairline, a sombra da casa e a faixa com o
 * wordmark, todos vindos das mesmas constantes.
 *
 * SEMPRE LATERAL DIREITA, que é o lado das duas gavetas que existem. O canto grande vai
 * só na borda de dentro (`rounded-l-3xl`): arredondar as quatro pontas de um painel
 * colado no alto e no fundo da tela deixaripessoal ou compartilhado cantos flutuando no vazio. No dia em
 * que nascer uma gaveta de outro lado, o lado vira parâmetro.
 */

/**
 * O teto de cada gaveta. Ela é lateral e alta, então tem a régua dela: o `largo` do
 * diálogo (760px) é do wizard, que é tabela; gaveta com 760px vira meia tela.
 */
const LARGURA_DA_GAVETA: Record<TamanhoDaCasa, string> = {
  estreito: "sm:max-w-[400px]",
  padrao: "sm:max-w-[480px]",
  largo: "sm:max-w-[560px]",
  // gaveta é lateral: panorâmico aqui viraria meia tela, então ela para no largo dela
  panoramico: "sm:max-w-[560px]",
};

/**
 * O `flex h-full flex-col` é o que mantém a mecânica de rolagem de cada painel: quem
 * tem lista longa dentro continua sendo dono do próprio scroll, e o rodapé continua
 * ancorado no fundo em vez de fugir com o conteúdo.
 */
const PELE_DA_GAVETA =
  "flex h-full w-full flex-col gap-0 rounded-l-3xl border-l p-0 " +
  "bg-popover text-popover-foreground";

type PropsConteudoGaveta = React.ComponentPropsWithoutRef<typeof SheetContent>;

export interface PropsGavetaDaCasa extends Omit<PropsConteudoGaveta, "side"> {
  tamanho?: TamanhoDaCasa;
  marca?: string;
  /** feixe vivo na borda: verde na entrada, vermelho na saída, sempre ligado */
  vivo?: "entrada" | "saida";
  /** o arranjo do miolo, que é de cada painel: quem rola dentro pede `overflow-y-auto` */
  classeDoMiolo?: string;
}

/**
 * Substituto direto do `SheetContent` lateral. Mesmos filhos, mesmo foco, mesmo Esc,
 * mesmo X no canto: o que muda é a pele e a largura vir de um nome em vez de um chute.
 */
export const GavetaDaCasa = React.forwardRef<
  React.ElementRef<typeof SheetContent>,
  PropsGavetaDaCasa
>(({
  tamanho = "padrao", marca = "Settle", vivo, classeDoMiolo, className, style, children, ...props
}, ref) => (
  <SheetContent
    ref={ref}
    side="right"
    data-gaveta-da-casa={tamanho}
    className={cn(PELE_DA_GAVETA, LARGURA_DA_GAVETA[tamanho], className)}
    style={{ ...ESTILO_DA_CASA, ...style }}
    {...props}
  >
    {vivo && (
      <div
        aria-hidden
        className={cn(
          "pointer-events-none absolute inset-0 rounded-l-3xl modal-vivo",
          vivo === "entrada" && "modal-vivo-entrada",
          vivo === "saida" && "modal-vivo-saida",
        )}
      />
    )}
    <div className="relative z-[1] flex min-h-0 flex-1 flex-col">
      <FaixaDaCasa marca={marca} />
      <MioloDaCasa className={cn("flex min-h-0 flex-1 flex-col", classeDoMiolo)}>
        {children}
      </MioloDaCasa>
    </div>
  </SheetContent>
));
GavetaDaCasa.displayName = "GavetaDaCasa";
