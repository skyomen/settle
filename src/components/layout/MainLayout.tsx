// Shell do Settle: sidebar em tres atos (desktop) / bottom-nav (mobile) + regua de meses.

import { ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import {
  Home, Telescope, Repeat2, Landmark, ListOrdered, Target, PiggyBank, Users,
  Presentation, Settings, PanelLeftClose, PanelLeftOpen, ShieldAlert, X, Menu, LucideIcon, Plus, UserRound,
} from "lucide-react";
import { useIsMobile } from "@/hooks/use-mobile";
import { abrirLancamento } from "@/components/outliers/QuickAdd";
import { LogoOutliers } from "@/components/outliers/LogoOutliers";
import { QuedaDeRota } from "@/components/outliers/QuedaDeRota";
import { MonthStrip } from "@/components/outliers/MonthStrip";
import { ReguaCelular } from "@/components/inicio/ReguaCelular";
import { FIM_DA_CENA } from "@/components/outliers/cena";
import { AvisoHorizonteFixo } from "@/components/outliers/AvisoHorizonteFixo";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { useOutliers } from "@/contexts/OutliersContext";
import { useContaDaNuvem } from "@/components/nuvem/sessao";
import { fotoGuardada } from "@/pages/PerfilPage";
import { MemoriaNavegacaoProvider } from "@/contexts/MemoriaNavegacaoProvider";
import { useBackup } from "@/hooks/useBackup";
import { baixarBackup } from "@/lib/backup";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { PrivacidadeProvider } from "@/components/inicio/Privacidade";

type ItemNav = { para: string; rotulo: string; Icone: LucideIcon };

// Tres atos: AGIR (mexer agora) · ACOMPANHAR (ver andando) · SONHAR (chegar la)
const ATOS: { rotulo: string; itens: ItemNav[] }[] = [
  {
    rotulo: "Agir",
    itens: [
      { para: "/", rotulo: "Visão Geral", Icone: Home },
      { para: "/lancamentos", rotulo: "Lançamentos", Icone: ListOrdered },
    ],
  },
  {
    rotulo: "Acompanhar",
    itens: [
      { para: "/fluxo-caixa", rotulo: "Fluxo de Caixa", Icone: Telescope },
      // vizinho do fluxo de propósito: um responde "quanto vai sobrar" e o outro
      // "quanto a gente tem", e é a mesma pergunta em dois tempos.
      { para: "/patrimonio", rotulo: "Patrimônio", Icone: Landmark },
      { para: "/parcelas", rotulo: "Parcelas", Icone: Repeat2 },
      { para: "/budgets", rotulo: "Budgets", Icone: PiggyBank },
      { para: "/familia", rotulo: "Família", Icone: Users },
    ],
  },
  {
    rotulo: "Sonhar",
    itens: [
      { para: "/metas", rotulo: "Caixinhas", Icone: Target },
      { para: "/reuniao", rotulo: "Reunião", Icone: Presentation },
    ],
  },
];

const RODAPE_NAV: ItemNav[] = [
  { para: "/perfil", rotulo: "Perfil", Icone: UserRound },
  { para: "/configuracoes", rotulo: "Configurações", Icone: Settings },
];

const TODOS = [...ATOS.flatMap(a => a.itens), ...RODAPE_NAV];
// Os atalhos continuam à mão; o menu adicional preserva acesso às onze telas
// quando a sidebar desaparece no celular e no tablet (VIS-001).
const MOBILE = ["/", "/fluxo-caixa", "/parcelas", "/metas", "/perfil"]
  .map(rota => TODOS.find(i => i.para === rota)!);
// NO CELULAR (Fase 1b, 11/12) a barra vira a de um app de banco: Início, Lançamentos, o
// "+" no meio, Budgets e Mais. Lançamentos sai de trás do "Mais" (era o achado P0 da
// auditoria) e o FAB some, porque o "+" agora mora aqui. Tablet segue com a de sempre.
const CELULAR_ESQ: ItemNav[] = [
  { para: "/", rotulo: "Início", Icone: Home },
  { para: "/lancamentos", rotulo: "Lançamentos", Icone: ListOrdered },
];
const CELULAR_DIR: ItemNav[] = [
  { para: "/budgets", rotulo: "Budgets", Icone: PiggyBank },
];
const NA_BARRA_DO_CELULAR = [...CELULAR_ESQ, ...CELULAR_DIR].map(i => i.para);

const CHAVE_SIDEBAR = "outliers-sidebar";

function leuColapsada(): boolean {
  try {
    return localStorage.getItem(CHAVE_SIDEBAR) === "colapsada";
  } catch {
    return false;
  }
}

/**
 * So-icone precisa de nome: no modo estreito cada item ganha tooltip.
 * O gatilho e sempre o <span> de fora, nunca o filho: com `asChild` o Radix
 * mescla props no filho e o className-funcao do NavLink seria descartado
 * (some o justify-center/py-2 e o item colapsa para 17px).
 */
function ComDica({ ativa, rotulo, children }: { ativa: boolean; rotulo: string; children: ReactNode }) {
  const alvo = <span className="block shrink-0">{children}</span>;
  if (!ativa) return alvo;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{alvo}</TooltipTrigger>
      <TooltipContent side="right">{rotulo}</TooltipContent>
    </Tooltip>
  );
}

/** Item da sidebar: barrinha gradient marca o ativo, icone acende em lime. */
function ItemSidebar({ item, colapsada, aoNavegar }: {
  item: ItemNav; colapsada: boolean; aoNavegar?: () => void;
}) {
  const { para, rotulo, Icone } = item;
  return (
    <ComDica ativa={colapsada} rotulo={rotulo}>
      <NavLink to={para} end={para === "/"}
        onClick={aoNavegar}
        aria-label={colapsada ? rotulo : undefined}
        className={({ isActive }) => cn(
          "group relative flex items-center rounded-xl py-2 txt-corpo font-medium transition-colors",
          colapsada ? "justify-center px-0" : "gap-2.5 px-2.5",
          isActive
            ? "bg-accent text-foreground"
            : "text-muted-foreground hover:bg-accent/60 hover:text-foreground",
        )}>
        {({ isActive }) => (
          <>
            {isActive && (
              <span aria-hidden
                className="absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-r-full bg-brand-gradient" />
            )}
            <Icone size={17} aria-hidden className={cn("shrink-0", isActive && "text-primary")} />
            {!colapsada && <span className="truncate">{rotulo}</span>}
          </>
        )}
      </NavLink>
    </ComDica>
  );
}

/**
 * Aviso discreto de backup velho (spec §5): uma linha fina acima da regua, com o
 * caminho para resolver. Fecha na sessao; volta no proximo carregamento enquanto
 * o backup continuar vencido.
 */
function AvisoBackup({ dias }: { dias: number }) {
  const [aberto, setAberto] = useState(true);
  if (!aberto) return null;
  return (
    <div role="status"
      className="mt-3 flex items-center gap-2 rounded-xl px-3 py-2 txt-corpo hairline"
      style={{ background: "hsl(var(--warning) / .10)", borderColor: "hsl(var(--warning) / .35)" }}>
      <ShieldAlert size={15} className="shrink-0 text-warn" aria-hidden />
      <span className="min-w-0 text-muted-foreground">
        <b className="text-foreground">Último backup há {dias} dias.</b>{" "}
        <NavLink to="/configuracoes" className="underline underline-offset-2 hover:text-foreground">
          Guardar uma cópia agora
        </NavLink>
      </span>
      <button type="button" aria-label="Dispensar o aviso de backup" onClick={() => setAberto(false)}
        className="ml-auto shrink-0 rounded-md p-1 text-muted-foreground hover:text-foreground">
        <X size={14} aria-hidden />
      </button>
    </div>
  );
}

/**
 * As iniciais do nome do plano, no maximo duas: "Casa" vira C, "Casa da Praia" vira CP.
 * Conectivo nao vira letra, senao "Casa da Praia" viraria CD. Devolve vazio quando nao
 * sobra nenhuma letra, e ai o rodape simplesmente nao desenha o disco.
 */
export function iniciaisDoPlano(nome: string): string {
  const conectivos = new Set(["e", "de", "da", "do", "das", "dos"]);
  return nome
    .split(/[\s&+]+/)
    .map(p => p.trim())
    .filter(p => p !== "" && !conectivos.has(p.toLocaleLowerCase("pt-BR")))
    .map(p => p[0])
    .filter(l => /\p{L}/u.test(l))
    .slice(0, 2)
    .join("")
    .toLocaleUpperCase("pt-BR");
}

export function MainLayout() {
  const { pathname } = useLocation();
  const [colapsada, setColapsada] = useState(leuColapsada);
  const [menuMovelAberto, setMenuMovelAberto] = useState(false);
  const celular = useIsMobile();
  // O CÉU DO APP (Fase 1b, 13/12): no celular, o body ganha o véu de pontinhos que
  // respira atrás de tudo (index.css, "A IMERSÃO DO CELULAR"). No computador, nada muda.
  useEffect(() => {
    document.body.classList.toggle("ceu-do-app", celular);
    return () => document.body.classList.remove("ceu-do-app");
  }, [celular]);
  // O PALCO DA CENA (Fase 1b, 13/12): no celular, cada tela entra como um filme, com as
  // zonas surgindo em cascata (index.css, "A CENA DE CADA TELA"). Aqui só se acha o bloco
  // que lista as zonas: desce pelos embrulhos de um filho só e marca [data-palco]. O
  // observador acompanha a troca do esqueleto pela tela de verdade (rota que veio da
  // rede) e roda antes da pintura, então nada pisca inteiro antes de surgir.
  const palco = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const main = palco.current;
    if (!main || !celular) return;
    // A CENA TEM FIM: o [data-cena] nasce no JSX (os efeitos dos filhos já o veem) e sai
    // depois de FIM_DA_CENA, contado de quando a tela de verdade chega ao palco
    let fimDaCena: ReturnType<typeof setTimeout> | undefined;
    const marcar = () => {
      let el: Element = main;
      for (let g = 0; g < 8; g++) {
        const filhos = [...el.children].filter(c => !c.classList.contains("sr-only"));
        if (filhos.length !== 1 || filhos[0].tagName === "SECTION") break;
        el = filhos[0];
      }
      if (el.hasAttribute("data-palco")) return;
      main.querySelectorAll("[data-palco]").forEach(p => p.removeAttribute("data-palco"));
      main.removeAttribute("data-palco");
      el.setAttribute("data-palco", "");
      main.setAttribute("data-cena", "");
      clearTimeout(fimDaCena);
      fimDaCena = setTimeout(() => main.removeAttribute("data-cena"), FIM_DA_CENA);
    };
    marcar();
    const observador = new MutationObserver(marcar);
    observador.observe(main, { childList: true, subtree: true });
    const chega = setTimeout(() => observador.disconnect(), 4000);
    return () => { observador.disconnect(); clearTimeout(chega); clearTimeout(fimDaCena); };
  }, [pathname, celular]);
  // A TROCA DE MÊS NÃO PULA A PÁGINA: no clique guarda-se a zona que está no meio da tela e
  // a altura dela; depois da troca, a página rola o quanto ela andou. As zonas de cima mudam
  // de altura de um mês para outro e a rosca dos Budgets chegava a sair da tela (revisor de
  // movimento, 13/12). A âncora só vale se for recente: troca sem toque não rola nada.
  const ancora = useRef<{ rotulo: string; topo: number; em: number } | null>(null);
  useEffect(() => {
    if (!celular) return;
    const guardar = () => {
      const meio = window.innerHeight / 2;
      const zona = [...(palco.current?.querySelectorAll<HTMLElement>("section[aria-label]") ?? [])]
        .find(s => { const r = s.getBoundingClientRect(); return r.top <= meio && r.bottom >= meio; });
      ancora.current = zona
        ? { rotulo: zona.getAttribute("aria-label") ?? "", topo: zona.getBoundingClientRect().top, em: performance.now() }
        : null;
    };
    // o clique em captura roda antes do onClick do React (que troca o mês) e vale para o
    // toque, para Enter e Espaço na régua e para o clique que um roteiro de QA dispara
    document.addEventListener("click", guardar, true);
    return () => document.removeEventListener("click", guardar, true);
  }, [celular]);
  // uma instancia so dirige a gravacao automatica do backup no app inteiro
  const { vencido, dias, erro: erroArquivo, backupAgora, ocupado } = useBackup({ dirigir: true });
  // O NOME DO PLANO E DADO, NAO CONSTANTE (onda DD-F): o rodape trazia o nome do casal
  // fixo em todas as paginas do app. Agora ele le o que o dono escreveu no onboarding
  // ou em Configuracoes; sem nome, nao inventa nenhum e mostra so a linha da privacidade.
  const { estado, erroPersistencia, tentarSalvarLocal, exportar, mesSel } = useOutliers();
  // A TROCA DE MÊS RESPIRA (Fase 1b): trocar o mês rola uma transição, e tudo respira e
  // flui ligando uma coisa à outra. O mês não remonta a tela (o `key={mesSel}` saiu de propósito, ver o `main` abaixo): os
  // números contam e a lava desliza do valor antigo ao novo sozinhos. Aqui só se marca a
  // troca no palco, alternando "a" e "b" para o CSS reiniciar a respiração a cada toque, e
  // antes da pintura, para o mês novo já nascer embaçado em vez de piscar nítido.
  const mesDaTroca = useRef(mesSel);
  useLayoutEffect(() => {
    if (mesDaTroca.current === mesSel) return;
    mesDaTroca.current = mesSel;
    const main = palco.current;
    if (!main || !celular) return;
    main.dataset.troca = main.dataset.troca === "a" ? "b" : "a";
    const a = ancora.current;
    ancora.current = null;
    if (!a || performance.now() - a.em > 1500) return;
    const zona = [...main.querySelectorAll<HTMLElement>("section[aria-label]")].find(s => s.getAttribute("aria-label") === a.rotulo);
    if (zona) window.scrollBy(0, zona.getBoundingClientRect().top - a.topo);
  }, [mesSel, celular]);
  const [erroCopia, setErroCopia] = useState("");
  const guardarCopia = () => {
    try {
      baixarBackup(exportar());
      setErroCopia("");
    } catch {
      setErroCopia("Não foi possível baixar a cópia. Tente novamente mantendo esta página aberta.");
    }
  };
  const contaGoogle = useContaDaNuvem();
  const nomeDoPlano = (contaGoogle?.nome ?? "").trim();
  const fotoGoogle = fotoGuardada() || contaGoogle?.foto || null;
  const iniciais = iniciaisDoPlano(nomeDoPlano);

  useEffect(() => {
    try {
      localStorage.setItem(CHAVE_SIDEBAR, colapsada ? "colapsada" : "aberta");
    } catch { /* storage bloqueado: a escolha vale so nesta sessao */ }
  }, [colapsada]);

  const Alternar = colapsada ? PanelLeftOpen : PanelLeftClose;

  return (
    <div className="flex min-h-dvh">
      <aside
        data-colapsada={colapsada ? "1" : "0"}
        style={{ borderColor: "hsl(var(--sidebar-border))" }}
        className={cn(
          "sticky top-0 hidden h-dvh shrink-0 flex-col border-r bg-sidebar py-4 transition-[width] duration-200 motion-reduce:transition-none lg:flex",
          colapsada ? "w-16 px-2" : "w-64 px-3",
        )}>
        <div className={cn(
          "flex items-center gap-2 pb-4",
          colapsada ? "flex-col justify-center gap-2.5" : "px-1.5",
        )}>
          {/* É SEMPRE A LOGO, e o que muda é o recorte (spec 08/08): o wordmark inteiro
              quando há 256px, o "OUT" quando sobram 64px. O disco do "O" saiu dos dois
              estados; ele era um desenho à parte fazendo o papel da marca. */}
          <div className={cn("flex items-center gap-2.5", !colapsada && "min-w-0 flex-1")}>
            <LogoOutliers curta={colapsada} alturaClasse={colapsada ? "h-[15px]" : "h-5"} />
          </div>
          {/* SEM DICA NO BOTÃO: o `aria-label` dele já diz "Expandir menu" para quem
              precisa, e o balão aparecia colado ao ícone atrapalhando o próprio clique. */}
          <button type="button"
            aria-label={colapsada ? "Expandir menu" : "Recolher menu"}
            aria-expanded={!colapsada}
            onClick={() => setColapsada(v => !v)}
            className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground">
            <Alternar size={17} aria-hidden />
          </button>
        </div>

        <nav className="flex-1 space-y-4 overflow-y-auto scrollbar-thin" aria-label="principal">
          {ATOS.map((ato, i) => (
            <div key={ato.rotulo} className="space-y-0.5">
              {!colapsada && <div className="eyebrow px-2.5 pb-1.5 pt-2">{ato.rotulo}</div>}
              {colapsada && i > 0 && <div aria-hidden className="mx-2 my-2 h-px bg-border" />}
              {ato.itens.map(item => (
                <ItemSidebar key={item.para} item={item} colapsada={colapsada} />
              ))}
            </div>
          ))}
          <div className="space-y-0.5 border-t border-border/70 pt-2">
            {RODAPE_NAV.map(item => (
              <ItemSidebar key={item.para} item={item} colapsada={colapsada} />
            ))}
          </div>
        </nav>

        <div
          style={{ borderColor: "hsl(var(--sidebar-border))" }}
          className={cn(
            "mt-2 flex flex-col gap-2.5 border-t pt-3",
            colapsada ? "items-center" : "px-1.5",
          )}>
          {/* O RODAPÉ SOBREVIVE AO COLAPSO (spec 08/08). Antes o bloco inteiro estava sob
              `!colapsada`, então fechar o menu apagava também a identidade do plano: quem
              trabalha com a sidebar fechada perdia a única marca de QUAL plano está aberto,
              e num app de dinheiro isso importa. Fechada fica o disco das iniciais, com o
              nome na dica; aberta, o disco mais o nome por extenso.
              O "100% no seu navegador" saiu daqui: repetia em letra miúda, em toda tela, o
              que a Configurações já diz por extenso e com card próprio. */}
          {iniciais && (
            <ComDica ativa={colapsada} rotulo={nomeDoPlano || "Seu perfil"}>
              <div className={cn("flex items-center gap-2.5", !colapsada && "w-full")}>
                {fotoGoogle
                  ? <img src={fotoGoogle} alt="" className="h-7 w-7 shrink-0 rounded-full object-cover ring-2 ring-sidebar" />
                  : <span aria-hidden className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-[hsl(var(--tint-violet)/0.25)] txt-secundario font-semibold text-foreground ring-2 ring-sidebar">{iniciais}</span>}
                {!colapsada && nomeDoPlano && (
                  <div className="min-w-0 truncate txt-corpo font-medium leading-tight">{nomeDoPlano}</div>
                )}
              </div>
            </ComDica>
          )}
          {/* O SELETOR DE TEMA SAIU DAQUI (spec 08/08): com quatro paletas ele virou uma
              escolha para se fazer olhando, e não um atalho de rodapé. A casa dele é a
              Configurações, onde cada tema mostra a própria cor no tamanho certo. */}
        </div>
      </aside>

      {/* pb maior que o FAB do quick-add: no fim da pagina nada interativo fica embaixo dele */}
      {/* LARGURA TOTAL (item 1 do spec 29/07): container fluido com o MINIMO de borda
          por breakpoint (16/20/24px) e SEM teto de largura; a coluna vira flex para a
          pagina de Lancamentos preencher tambem a ALTURA util da janela (flex-1). */}
      <div data-faixa-lancamento className="flex min-w-0 flex-1 flex-col pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] pb-36 md:pr-[max(4rem,env(safe-area-inset-right))] md:pl-[max(1.25rem,env(safe-area-inset-left))] xl:pl-6 lg:pr-[104px] lg:pb-28">
        {(erroPersistencia || erroArquivo || erroCopia) && (
          <div role="alert" className="mt-3 space-y-2 rounded-xl border border-warning/40 bg-warning/10 p-3 txt-corpo">
            <p className="font-semibold">Suas alterações precisam de uma cópia segura</p>
            <p>O plano continua aberto com suas alterações. Mantenha esta página aberta até conseguir salvar ou baixar uma cópia.</p>
            {erroPersistencia && <p>{erroPersistencia}</p>}
            {erroArquivo && <p>{erroArquivo}</p>}
            {erroCopia && <p>{erroCopia}</p>}
            <div className="flex flex-wrap gap-2">
              {erroPersistencia && <Button size="sm" variant="outline" onClick={tentarSalvarLocal}>Tentar salvar novamente</Button>}
              {erroArquivo && <Button size="sm" variant="outline" disabled={ocupado} onClick={() => void backupAgora()}>Tentar gravar o arquivo novamente</Button>}
              <Button size="sm" variant="outline" onClick={guardarCopia}>Baixar cópia JSON</Button>
            </div>
          </div>
        )}
        {vencido && <AvisoBackup dias={dias} />}
        <AvisoHorizonteFixo />
        {/* A barra de meses só aparece onde o mês filtra o conteúdo (pedido do Meykson):
            fora de Configurações, Perfil e afins. */}
        {["/", "/lancamentos", "/fluxo-caixa", "/patrimonio", "/parcelas", "/metas", "/budgets", "/familia"].includes(pathname)
          && (celular ? <ReguaCelular /> : <MonthStrip />)}
        {/* A TROCA DE ROTA GANHA UM RESPIRO (spec 08/08): 200ms subindo 8px, para o corte
            seco entre telas virar intenção. A `key` do caminho é o que reinicia a
            animação, e aqui remontar é de graça: a rota nova já ia montar de qualquer
            jeito. Nada a ver com o `key={mesSel}` que SAIU da Visão Geral, onde remontar
            custava o estado local das peças e a memória do número que conta. */}
        <MemoriaNavegacaoProvider>
        <main key={pathname} ref={palco} data-cena={celular ? "" : undefined}
          className={cn("troca-de-rota mt-4 flex w-full flex-1 flex-col", celular && "imersao")}>
          {/* O LIMITE MORA AQUI DENTRO, e não só no `App` (bug dele, 13/08). Por fora, o
              recado da rota que não chegou substituía as `Routes` inteiras, sidebar
              incluída, e a pessoa ficava sem para onde ir: era trocar a tela preta por uma
              cinza. Aqui ele ocupa só o miolo, pela MESMA razão que o esqueleto do Suspense
              ocupa só o miolo. O `key={pathname}` do `main` acima ainda dá o reset de
              graça: trocar de rota remonta o limite e o recado sai sozinho. */}
          <QuedaDeRota>
            {/* o olho que esconde valores vale para o app inteiro, não só para o Início */}
            <PrivacidadeProvider><Outlet /></PrivacidadeProvider>
          </QuedaDeRota>
        </main>
        </MemoriaNavegacaoProvider>
      </div>

      <nav aria-label="principal móvel"
        style={{ background: "hsl(var(--background) / .92)", backdropFilter: "blur(10px)" }}
        className="fixed inset-x-0 bottom-0 z-40 flex border-t border-border pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] lg:hidden">
        {celular ? (
          <>
            {CELULAR_ESQ.map(item => <ItemBarraCelular key={item.para} item={item} />)}
            <div className="flex flex-1 items-center justify-center">
              <button type="button" onClick={() => abrirLancamento()}
                aria-label="Novo lançamento" data-testid="mais-celular"
                className="pressionavel grid h-12 w-12 place-items-center rounded-full bg-[hsl(var(--acao-mais))] text-[hsl(var(--acao-mais-ink))] shadow-[0_6px_16px_-6px_hsl(var(--acao-mais)/0.55)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background">
                <Plus size={24} strokeWidth={2.25} aria-hidden />
              </button>
            </div>
            {CELULAR_DIR.map(item => <ItemBarraCelular key={item.para} item={item} />)}
          </>
        ) : MOBILE.map(({ para, rotulo, Icone }) => (
          <NavLink key={para} to={para} end={para === "/"}
            className={({ isActive }) => cn(
              "flex min-h-[52px] flex-1 flex-col items-center justify-center gap-0.5 txt-micro font-medium",
              isActive ? "text-primary" : "text-muted-foreground",
            )}>
            <Icone size={19} aria-hidden />
            {rotulo.split(" ")[0]}
          </NavLink>
        ))}
        <Sheet open={menuMovelAberto} onOpenChange={setMenuMovelAberto}>
          <SheetTrigger asChild>
            <button type="button" aria-label="Mais módulos"
              className={cn(
                "flex min-h-[52px] min-w-0 flex-1 flex-col items-center justify-center gap-0.5 txt-micro font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                celular
                  ? (NA_BARRA_DO_CELULAR.includes(pathname) ? "text-muted-foreground" : "text-foreground")
                  : MOBILE.some(item => item.para === pathname) ? "text-muted-foreground" : "text-primary",
              )}>
              <Menu size={celular ? 23 : 19} strokeWidth={celular ? 1.75 : 2} aria-hidden />
              Mais
            </button>
          </SheetTrigger>
          <SheetContent side="bottom" className="max-h-[85dvh] overflow-y-auto rounded-t-2xl pb-[max(1.5rem,env(safe-area-inset-bottom))] motion-reduce:animate-none motion-reduce:transition-none">
            <SheetHeader className="mb-3 text-left">
              <SheetTitle>Todos os módulos</SheetTitle>
              <SheetDescription>Escolha a tela que quer abrir.</SheetDescription>
            </SheetHeader>
            <nav aria-label="todos os módulos" className="space-y-3">
              {ATOS.map(ato => (
                <div key={ato.rotulo}>
                  <div className="eyebrow px-2.5 pb-1">{ato.rotulo}</div>
                  {ato.itens.map(item => (
                    <ItemSidebar key={item.para} item={item} colapsada={false}
                      aoNavegar={() => setMenuMovelAberto(false)} />
                  ))}
                </div>
              ))}
              <div className="border-t border-border pt-2">
                {RODAPE_NAV.map(item => (
                  <ItemSidebar key={item.para} item={item} colapsada={false}
                    aoNavegar={() => setMenuMovelAberto(false)} />
                ))}
              </div>
            </nav>
          </SheetContent>
        </Sheet>
      </nav>
    </div>
  );
}

/**
 * Um item da barra do celular: ícone de 24 com rótulo de 11, ativo em cor de texto
 * cheia (não em verde, que fica só para o "+" e para o que é ação), como nos apps de banco.
 */
function ItemBarraCelular({ item: { para, rotulo, Icone } }: { item: ItemNav }) {
  return (
    <NavLink to={para} end={para === "/"}
      className={({ isActive }) => cn(
        "pressionavel flex min-h-[56px] flex-1 flex-col items-center justify-center gap-1 txt-micro font-medium",
        isActive ? "text-foreground" : "text-muted-foreground",
      )}>
      <Icone size={23} strokeWidth={1.75} aria-hidden />
      {rotulo}
    </NavLink>
  );
}
