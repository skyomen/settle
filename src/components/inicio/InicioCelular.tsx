// A TELA INICIAL DO CELULAR (Fase 1b, esboço v2 aprovado em 11/12).
//
// A ordem é a de um banco digital, com o cérebro do Settle por baixo: o dinheiro
// livre nas contas, investimentos e caixinhas, os atalhos, os cartões com fatura e
// limite, os budgets do mês, o que o banco criou para o dono conferir e as contas a pagar.
//
// NENHUMA CONTA NASCE AQUI. Cada número vem de uma função do motor (src/lib):
// dinheiroNoInicio, limiteDisponivel, faturaPrevista, leituraDoBudget, paraConferir,
// itensExecutaveis. Esta tela só escolhe o que mostrar e em que ordem.

import { ReactNode, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowLeftRight, CalendarCheck, Check, ChevronRight, FileDown, PiggyBank, Sparkles,
} from "lucide-react";
import { useOutliers } from "@/contexts/OutliersContext";
import { fmtBRLcent, mesIndexHoje, mesLongo } from "@/lib/outliers";
import { restoDoSaldo } from "@/lib/contas";
import { dinheiroNoInicio } from "@/lib/patrimonio";
import { limiteDisponivel } from "@/lib/cartoes";
import { fmtUSDcent } from "@/lib/moeda";
import {
  chaveFatura, execucaoDoMes, faturaPrevista, itensExecutaveis, mesFechado, mesVigente,
} from "@/lib/fechamento";
import { LinhaDoBudget } from "@/components/budgets/BudgetsCelular";
import { BarraLava } from "@/components/outliers/BarraLava";
import { envelopesDoMes } from "@/components/budgets/envelopes";
import { paraConferir, type ParaConferir } from "@/lib/classificacaoDoBanco";
import { tintaSobreCor } from "@/lib/coresBancos";
import {
  corDaMarca, LogoNaFaceDoCartao, SeloComDisco, SeloDaConta,
} from "@/components/outliers/logosBancos";
import ChecklistMes from "@/components/outliers/ChecklistMes";
import WizardFechamento from "@/components/outliers/WizardFechamento";
import ImportarExtrato from "@/components/outliers/ImportarExtrato";
import { iniciaisDoPlano } from "@/components/layout/MainLayout";
import { useContaDaNuvem } from "@/components/nuvem/sessao";
import { fotoGuardada } from "@/pages/PerfilPage";
import {
  Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle,
} from "@/components/ui/sheet";
import { abrirLancamento } from "@/components/outliers/QuickAdd";
import { BotaoOlho, Valor } from "./Privacidade";
import { faturaFechadaDoBanco } from "@/lib/doBanco";
import { cn } from "@/lib/utils";
import { NumeroQueConta } from "@/components/outliers/NumeroQueConta";
import { BlocoDoBanco } from "./BlocoDoBanco";
import { FolhaDaClassificacao } from "./FolhaDaClassificacao";
import { LembreteDasConexoes } from "./LembreteDasConexoes";

const MAX_BUDGETS = 3;
const MAX_CONTAS = 3;

/** "dezembro de 2026" vira "Dezembro de 2026": só a primeira letra. */
function maiuscula(t: string): string {
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/** O dia de hoje quando o mês na tela é o do calendário; fora dele, nada. */
function diaDeHoje(estado: ReturnType<typeof useOutliers>["estado"], mi: number): number | null {
  return mesIndexHoje(estado) === mi ? new Date().getDate() : null;
}

/** O provedor do olho mora no MainLayout: esconder aqui esconde no app inteiro. */
/** Toggle por pessoa conectada: nome real de quem conectou + Todas. */
function TogglePessoas({ pessoa, aoMudar }: { pessoa: string; aoMudar: (p: string) => void }) {
  const { doBanco } = useOutliers();
  const titulares = doBanco?.bruto?.titulares ?? [];
  if (titulares.length === 0) return null;
  const opcoes = [...titulares.map(t => ({ id: t.id, nome: t.nome.split(/\s+/)[0] })), { id: "todas", nome: "Todas" }];
  return (
    <div role="tablist" aria-label="Ver dados de" className="mt-4 flex gap-1 rounded-full border border-border bg-card p-1">
      {opcoes.map(o => (
        <button key={o.id} type="button" role="tab" aria-selected={pessoa === o.id}
          onClick={() => aoMudar(o.id)}
          className={cn("pressionavel flex min-h-11 flex-1 items-center justify-center gap-2 rounded-full px-3 txt-corpo font-semibold transition-colors",
            pessoa === o.id ? "bg-brand-gradient text-primary-foreground shadow-glow-brand" : "text-muted-foreground")}>
          <span aria-hidden className={cn("grid h-6 w-6 shrink-0 place-items-center rounded-full text-[11px] font-bold",
            pessoa === o.id ? "bg-white/25" : "bg-secondary")}>
            {o.id === "todas" ? "∑" : o.nome.charAt(0).toUpperCase()}
          </span>
          <span className="truncate">{o.nome}</span>
        </button>
      ))}
    </div>
  );
}

/** Contas/cartões do plano que pertencem à pessoa escolhida (via ligações do banco). */
function useDaPessoa(pessoa: string) {
  const { estado, doBanco } = useOutliers();
  return useMemo(() => {
    if (pessoa === "todas" || !doBanco?.bruto) return null;
    const itens = new Set(doBanco.bruto.itens.filter(i => i.titular_id === pessoa).map(i => i.item_id));
    const contasBanco = new Set(doBanco.bruto.contas.filter(c => itens.has(c.item_id)).map(c => c.id));
    const contas = new Set<string>(), cartoes = new Set<string>();
    for (const l of estado.doBanco?.ligacoes ?? []) {
      if (!contasBanco.has(l.contaDoBanco)) continue;
      if (l.para.tipo === "conta") contas.add(l.para.id);
      if (l.para.tipo === "cartao") cartoes.add(l.para.id);
    }
    return { contas, cartoes };
  }, [pessoa, estado, doBanco]);
}

export default function InicioCelular() {
  const { estado, mesSel } = useOutliers();
  const [pessoa, setPessoa] = useState("todas");
  const mi = mesSel;

  const fechado = mesFechado(estado, mi);
  const operavel = mi <= mesVigente(estado) && !fechado;
  const [wizard, setWizard] = useState(false);
  const [extrato, setExtrato] = useState(false);
  // DEC-O-0025: o que o banco criou e o dono confere, do mês que vai fechar em diante; o mês da régua não muda a lista
  const conferir = useMemo(() => paraConferir(estado), [estado]);
  const [conferindo, setConferindo] = useState(false);

  return (
    <div className="inicio-celular pb-4" data-testid="inicio-celular">
      <Dinheiro mi={mi} pessoa={pessoa} />
      <TogglePessoas pessoa={pessoa} aoMudar={setPessoa} />
      {/* Fase 4: o banco a renovar (autorização ou chave do app, 15 dias antes); some sem nada a renovar */}
      <LembreteDasConexoes className="mt-6" />
      {/* Fase 4: o saldo do banco contra o do plano, logo depois do dinheiro; some no modo local */}
      <BlocoDoBanco />
      <Atalhos operavel={operavel} aoExtrato={() => setExtrato(true)} aoFechar={() => setWizard(true)}
        aoClassificar={conferir.length > 0 ? () => setConferindo(true) : undefined} />
      <Cartoes mi={mi} pessoa={pessoa} />
      <Budgets mi={mi} />
      <Classificacao itens={conferir} aoConferir={() => setConferindo(true)} />
      {operavel && <ContasAPagar mi={mi} />}

      {operavel && <WizardFechamento mi={mi} open={wizard} onOpenChange={setWizard} />}
      <ExtratoNaGaveta aberto={extrato} aoMudar={setExtrato} />
      <FolhaDaClassificacao itens={conferir} aberta={conferindo} aoFechar={() => setConferindo(false)} />
    </div>
  );
}

/** Cabeçalho de seção: título e, à direita, o caminho para a tela inteira. */
function Secao({ titulo, acao, children }: {
  titulo: string; acao?: ReactNode; children: ReactNode;
}) {
  return (
    <section aria-label={titulo} className="mt-7">
      <div className="mb-2.5 flex items-baseline justify-between gap-3">
        <h2 className="text-[15px] font-semibold tracking-tight">{titulo}</h2>
        {acao}
      </div>
      {children}
    </section>
  );
}

function LinkDaSecao({ para, children }: { para: string; children: ReactNode }) {
  return (
    <Link to={para}
      className="inline-flex min-h-11 items-center txt-corpo font-medium text-[hsl(var(--primary-ink))]">
      {children}
    </Link>
  );
}

// ---------- o cartão do céu (saudação e dinheiro livre), investimentos e caixinhas ----------

function Dinheiro({ mi, pessoa }: { mi: number; pessoa: string }) {
  const { estado } = useOutliers();
  const daPessoa = useDaPessoa(pessoa);
  const conta = useContaDaNuvem();
  // nome e foto vêm do login Google, nunca do nome dado ao plano no cadastro inicial
  const nome = (conta?.nome ?? "").trim();
  const foto = fotoGuardada() || conta?.foto || null;
  const primeiro = nome.split(/\s+/)[0];
  const bruto = useMemo(() => dinheiroNoInicio(estado, mi), [estado, mi]);
  const d = daPessoa
    ? { ...bruto, contas: bruto.contas.filter(c => daPessoa.contas.has(c.conta.id)),
        disponivel: bruto.contas.filter(c => daPessoa.contas.has(c.conta.id)).reduce((s, c) => s + c.livre, 0),
        naoClassificado: 0 }
    : bruto;
  const resto = restoDoSaldo(d.naoClassificado);
  // o sinal vai antes do R$, nunca entre ele e o número
  const negativo = d.disponivel < 0;
  const variacao = d.variacaoInvestimentos;

  return (
    <section aria-label="Dinheiro">
      {/* O CARTÃO DO CÉU (direção C, escolhida em 15/12): a saudação, o olho e o saldo numa
          noite com aurora, igual nos quatro temas. A pele mora no index.css. */}
      <div className="cartao-do-ceu">
        <header className="flex items-center gap-3">
          {foto
            ? <img src={foto} alt="" className="h-10 w-10 shrink-0 rounded-full object-cover ring-2 ring-primary/40" />
            : <span aria-hidden className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-card-elevated text-sm font-semibold">
                {iniciaisDoPlano(nome) || "S"}
              </span>}
          <div className="min-w-0 flex-1">
            <p className="break-words text-[20px] font-semibold leading-tight tracking-[-0.02em]">{primeiro ? `Olá, ${primeiro}` : "Olá"}</p>
            <p className="mt-0.5 txt-micro text-muted-foreground">{maiuscula(mesLongo(estado, mi))}</p>
          </div>
          <BotaoOlho />
        </header>

        <p className="mt-6 txt-micro text-muted-foreground">Disponível nas contas</p>
        <p className="mt-0.5 font-display text-[32px] font-semibold leading-[1.1] tracking-[-0.035em] nums">
          <Valor>
            <span className="mr-1 text-[18px] font-medium text-muted-foreground">{negativo ? "-R$" : "R$"}</span>
            {/* o número conta até o valor (NumeroQueConta) e os centavos seguem menores */}
            <NumeroQueConta valor={Math.abs(d.disponivel)} formatar={v => fmtBRLcent(v).replace("R$", "").trim()}
              desenhar={t => { const [inteiro, centavos] = t.split(","); return <>{inteiro}<span className="text-[22px]">,{centavos}</span></>; }} />
          </Valor>
        </p>

        {(d.contas.length > 0 || resto.visivel) && (
          <div className="-mx-4 mt-2.5 flex gap-2 overflow-x-auto px-4 py-1 scrollbar-none">
            {d.contas.map((c, i) => (
              <span key={c.conta.id}
                className="flex shrink-0 items-center gap-2 rounded-full border border-border bg-card py-1.5 pl-1.5 pr-3 txt-corpo">
                {c.conta.instituicao
                  ? <SeloComDisco nome={c.conta.instituicao} tamanho={22} cor={corDaMarca(c.conta.instituicao)} />
                  : <SeloDaConta conta={c.conta} tamanho={22} cor="hsl(var(--foreground))" />}
                <span className="text-muted-foreground">{c.conta.nome}</span>
                <b className="font-semibold nums"><Valor ordem={i + 1}>{fmtBRLcent(c.livre)}</Valor></b>
              </span>
            ))}
            {resto.visivel && (
              // o toque ganha 44px de altura sem mexer na fileira (o -my-1 cabe no py-1 dela),
              // e a pílula tracejada segue do tamanho das outras
              <Link to="/lancamentos" className="-my-1 flex min-h-11 shrink-0 items-center">
                <span className="flex items-center gap-2 rounded-full border border-dashed border-border py-1.5 pl-3 pr-3 txt-corpo">
                  <span className="text-muted-foreground">{resto.rotulo}</span>
                  <b className="font-semibold nums"><Valor ordem={d.contas.length + 1}>{fmtBRLcent(Math.abs(d.naoClassificado))}</Valor></b>
                </span>
              </Link>
            )}
          </div>
        )}
      </div>

      <Link to="/patrimonio"
        className="pressionavel mt-4 flex min-h-[64px] items-center gap-3 rounded-[18px] border border-border bg-card px-4 py-3.5">
        <span className="min-w-0 flex-1">
          <span className="block txt-micro text-muted-foreground">Investimentos e caixinhas</span>
          <span className="block text-[15px] font-semibold nums">
            <Valor ordem={5}><NumeroQueConta valor={d.investimentos} formatar={fmtBRLcent} /></Valor>
          </span>
          {d.investimentosUSD !== 0 && (
            <span className="block txt-micro text-muted-foreground nums">
              e <Valor ordem={6}>{fmtUSDcent(d.investimentosUSD)}</Valor> em dólar
            </span>
          )}
        </span>
        {variacao !== undefined && variacao !== 0 && (
          <span className={cn("shrink-0 txt-micro font-medium nums",
            variacao > 0 ? "text-success" : "text-muted-foreground")}>
            <Valor ordem={6}>
              {variacao > 0 ? `+${fmtBRLcent(variacao)} no mês` : `${fmtBRLcent(-variacao)} a menos no mês`}
            </Valor>
          </span>
        )}
        <ChevronRight size={20} className="shrink-0 text-muted-foreground" aria-hidden />
      </Link>
    </section>
  );
}

// ---------- atalhos ----------

/** `aoClassificar` abre a folha da Classificação; sem nada a conferir, o atalho leva a Lançamentos. */
function Atalhos({ operavel, aoExtrato, aoFechar, aoClassificar }: {
  operavel: boolean; aoExtrato: () => void; aoFechar: () => void; aoClassificar?: () => void;
}) {
  const navigate = useNavigate();
  const itens: { rotulo: string; Icone: typeof Check; acao: () => void }[] = [
    { rotulo: "Transferir", Icone: ArrowLeftRight, acao: () => abrirLancamento("transferencia") },
    { rotulo: "Extrato", Icone: FileDown, acao: aoExtrato },
    { rotulo: "Classificar", Icone: Sparkles, acao: aoClassificar ?? (() => navigate("/lancamentos")) },
    { rotulo: "Caixinhas", Icone: PiggyBank, acao: () => navigate("/metas") },
  ];
  if (operavel) itens.push({ rotulo: "Fechar mês", Icone: CalendarCheck, acao: aoFechar });
  return (
    <nav aria-label="Atalhos" className="-mx-1 mt-6 flex justify-between">
      {itens.map(({ rotulo, Icone, acao }) => (
        <button key={rotulo} type="button" onClick={acao}
          className="pressionavel flex w-[68px] flex-col items-center gap-2 txt-micro font-medium">
          <span className="grid h-[58px] w-[58px] place-items-center rounded-full bg-card-elevated" aria-hidden>
            <Icone size={22} strokeWidth={1.75} />
          </span>
          {rotulo}
        </button>
      ))}
    </nav>
  );
}

function ExtratoNaGaveta({ aberto, aoMudar }: { aberto: boolean; aoMudar: (v: boolean) => void }) {
  const { estado, importarExtrato } = useOutliers();
  return (
    <Sheet open={aberto} onOpenChange={aoMudar}>
      <SheetContent side="bottom"
        className="max-h-[92dvh] overflow-y-auto rounded-t-2xl pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <SheetHeader className="mb-3 text-left">
          <SheetTitle>Importar extrato</SheetTitle>
          <SheetDescription>Leia o arquivo do banco, revise os movimentos e confirme.</SheetDescription>
        </SheetHeader>
        {aberto && <ImportarExtrato estado={estado} aoAplicar={importarExtrato} />}
      </SheetContent>
    </Sheet>
  );
}

// ---------- cartões ----------

function Cartoes({ mi, pessoa }: { mi: number; pessoa: string }) {
  const { estado, doBanco } = useOutliers();
  const daPessoa = useDaPessoa(pessoa);
  const bruto = doBanco?.bruto;
  const trilho = useRef<HTMLDivElement>(null);
  const [atual, setAtual] = useState(0);

  const faturas = useMemo(() => {
    const ticks = execucaoDoMes(estado, mi).ticks;
    // o limite é o do banco HOJE, e não o do mês que a régua escolheu
    const vigente = mesVigente(estado);
    return estado.cartoes.filter(c => !daPessoa || daPessoa.cartoes.has(c.nome)).map(c => {
      const tick = ticks[chaveFatura(c.nome)];
      // só a fatura fechada: a aberta o banco não entrega (T23); sem tique, ela vale o total do banco (M5)
      const banco = bruto ? faturaFechadaDoBanco(estado, bruto, c.nome, mi) : undefined;
      return {
        cartao: c,
        valor: tick?.valorReal ?? banco ?? faturaPrevista(estado, mi, c.nome),
        paga: !!tick,
        limite: limiteDisponivel(estado, c.nome, vigente),
        banco,
      };
    });
  }, [estado, mi, bruto, daPessoa]);

  if (faturas.length === 0) return null;

  const aoRolar = () => {
    const el = trilho.current;
    const primeiro = el?.firstElementChild as HTMLElement | null;
    if (!el || !primeiro) return;
    setAtual(Math.round(el.scrollLeft / (primeiro.offsetWidth + 12)));
  };

  return (
    <Secao titulo="Cartões" acao={<LinkDaSecao para="/contas-cartoes">Ver faturas</LinkDaSecao>}>
      <div ref={trilho} onScroll={aoRolar}
        className="trilho-cartoes flex snap-x snap-mandatory gap-3 overflow-x-auto rounded-[20px] scrollbar-none">
        {faturas.map(({ cartao: c, valor, paga, limite, banco }, i) => {
          const marca = c.marca?.trim() || c.nome;
          const tinta = tintaSobreCor(c.cor);
          return (
            <Link key={c.nome} to="/contas-cartoes"
              className={cn("pressionavel flex shrink-0 snap-start flex-col gap-3.5 rounded-[20px] p-4",
                faturas.length > 1 ? "w-[calc(100%-44px)]" : "w-full")}
              style={{ background: c.cor, color: tinta }}
              aria-label={`Cartão ${c.nome}, fatura de ${mesLongo(estado, mi)}`}>
              <div className="flex h-10 items-center justify-between gap-3">
                <LogoNaFaceDoCartao nome={marca} cor={c.cor} altura={26} />
                <span className="break-words text-right txt-micro opacity-80">{c.nome}</span>
              </div>
              <div>
                <p className="txt-micro opacity-85">
                  {paga ? "Fatura paga" : banco !== undefined ? "Fatura fechada" : c.fecha ? `Fatura aberta, fecha dia ${c.fecha}` : "Fatura do mês"}
                </p>
                <p className="mt-0.5 font-display text-[22px] font-semibold leading-tight tracking-[-0.02em] nums">
                  <Valor ordem={7 + i}><NumeroQueConta valor={valor} formatar={fmtBRLcent} /></Valor>
                </p>
              </div>
              {limite ? (
                <div>
                  {/* a lava na tinta do cartão, com o limite do banco tracejado: passou
                      dele, a lava atravessa o traço */}
                  <BarraLava altura="h-2" tom="neutro" valor={limite.usado} limite={limite.limite} />
                  <p className="mt-2 txt-micro opacity-85">
                    {limite.disponivel >= 0
                      ? <>Limite disponível <Valor ordem={7 + i}>{fmtBRLcent(limite.disponivel)}</Valor></>
                      : <>Passou o limite em <Valor ordem={7 + i}>{fmtBRLcent(-limite.disponivel)}</Valor></>}
                  </p>
                </div>
              ) : (
                <p className="txt-micro opacity-85">{c.vence ? `Vence dia ${c.vence}` : "Sem limite cadastrado"}</p>
              )}
            </Link>
          );
        })}
      </div>
      {faturas.length > 1 && (
        <div className="mt-3 flex justify-center gap-1.5" aria-hidden>
          {faturas.map((f, i) => (
            <i key={f.cartao.nome}
              className={cn("h-1.5 rounded-full transition-[width,background-color] duration-200",
                i === atual ? "w-[18px] bg-foreground" : "w-1.5 bg-border")} />
          ))}
        </div>
      )}
    </Secao>
  );
}

// ---------- budgets ----------

/** O resumo da página Budgets: o que cabe, quanto dá por dia e os envelopes mais urgentes. */
function Budgets({ mi }: { mi: number }) {
  const { estado } = useOutliers();
  const navigate = useNavigate();
  const envelopes = useMemo(() => envelopesDoMes(estado, mi, new Date()), [estado, mi]);
  const cabe = envelopes.reduce((s, e) => s + e.leitura.cabem, 0);
  const porDia = envelopes.reduce((s, e) => s + e.porDia, 0);

  return (
    <Secao titulo="Budgets do mês" acao={<LinkDaSecao para="/budgets">Ver todos</LinkDaSecao>}>
      {envelopes.length > 0 ? (
        <div className="divide-y divide-border overflow-hidden rounded-[20px] border border-border bg-card">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 px-4 pb-2 pt-3.5">
            <p className="txt-micro text-muted-foreground">Ainda dá para gastar</p>
            <p className="nums">
              <span className="font-display text-[20px] font-semibold tracking-[-0.02em]"><Valor ordem={9}>{fmtBRLcent(cabe)}</Valor></span>
              {porDia > 0 && <span className="ml-2 txt-micro font-semibold text-[hsl(var(--primary-ink))]"><Valor ordem={9}>{fmtBRLcent(porDia)}</Valor>/dia</span>}
            </p>
          </div>
          {envelopes.slice(0, MAX_BUDGETS).map(e => (
            <LinhaDoBudget key={e.budget.id} e={e} ordem={10} aoAbrir={() => navigate("/budgets")} />
          ))}
        </div>
      ) : (
        <p className="rounded-[20px] border border-dashed border-border px-4 py-3 txt-corpo text-muted-foreground">
          Crie um budget para acompanhar um tipo de gasto com teto.
        </p>
      )}
    </Secao>
  );
}

// ---------- classificação automática ----------

/**
 * DEC-O-0025, direção C: uma linha diz quantas compras do banco esperam o dono e abre a folha com
 * a lista. Sem nada a conferir, a seção some.
 */
function Classificacao({ itens, aoConferir }: { itens: ParaConferir[]; aoConferir: () => void }) {
  if (itens.length === 0) return null;
  const semCategoria = itens.filter(i => i.tipo === "oQueE").length;
  const doApp = itens.length - semCategoria;
  return (
    <Secao titulo="Classificação automática">
      <button type="button" onClick={aoConferir}
        className="pressionavel flex w-full items-center gap-3 rounded-[20px] border border-border bg-card p-4 text-left">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-secondary text-[hsl(var(--primary-ink))]" aria-hidden>
          <Sparkles size={20} strokeWidth={1.75} />
        </span>
        <span className="min-w-0 flex-1 text-[14px]">
          {itens.length === 1 ? "1 compra do banco para conferir" : `${itens.length} compras do banco para conferir`}
          <span className="mt-0.5 block txt-micro text-muted-foreground">
            {[semCategoria && `${semCategoria} sem categoria`, doApp && `${doApp} com budget do app`].filter(Boolean).join(", ")}
          </span>
        </span>
        <span className="shrink-0 txt-corpo font-semibold text-[hsl(var(--primary-ink))]">Conferir</span>
      </button>
    </Secao>
  );
}

// ---------- contas a pagar ----------

function ContasAPagar({ mi }: { mi: number }) {
  const { estado } = useOutliers();
  const [aberto, setAberto] = useState(false);
  const { total, pagas, proximas } = useMemo(() => {
    const ticks = execucaoDoMes(estado, mi).ticks;
    const saidas = itensExecutaveis(estado, mi).filter(i => i.tipo === "Saida");
    return {
      total: saidas.length,
      pagas: saidas.filter(i => ticks[i.chave]).length,
      proximas: saidas.filter(i => !ticks[i.chave])
        .sort((x, y) => (x.dia ?? 99) - (y.dia ?? 99)).slice(0, MAX_CONTAS),
    };
  }, [estado, mi]);

  if (total === 0) return null;
  const hoje = diaDeHoje(estado, mi);

  return (
    <Secao titulo="Contas a pagar"
      acao={(
        <button type="button" onClick={() => setAberto(true)}
          className="inline-flex min-h-11 items-center txt-corpo font-medium text-[hsl(var(--primary-ink))]">
          {pagas} de {total} pagas
        </button>
      )}>
      <button type="button" onClick={() => setAberto(true)}
        className="pressionavel block w-full overflow-hidden rounded-[20px] border border-border bg-card text-left">
        {proximas.map((i, k) => {
          const falta = hoje != null && i.dia != null ? i.dia - hoje : null;
          return (
            <div key={i.chave} className={cn("flex items-center gap-3 px-4 py-3", k > 0 && "border-t border-border")}>
              <div className="min-w-0 flex-1">
                <p className="break-words text-[14px] leading-snug">{i.descricao}</p>
                <p className="txt-micro text-muted-foreground">
                  {i.dia ? `vence dia ${i.dia}` : "sem dia certo"}
                </p>
              </div>
              {falta != null && falta < 0 && (
                <span className="shrink-0 txt-micro font-medium text-destructive">venceu</span>
              )}
              {falta != null && falta >= 0 && falta <= 5 && (
                <span className="shrink-0 txt-micro font-medium text-warning-fg">
                  {falta === 0 ? "hoje" : falta === 1 ? "amanhã" : `em ${falta} dias`}
                </span>
              )}
              <b className="shrink-0 text-[14px] font-semibold nums">
                <Valor ordem={12}>{fmtBRLcent(i.previsto)}</Valor>
              </b>
            </div>
          );
        })}
        {proximas.length === 0 && (
          <p className="px-4 py-3 txt-corpo text-muted-foreground">Tudo pago neste mês.</p>
        )}
      </button>
      <Sheet open={aberto} onOpenChange={setAberto}>
        <SheetContent side="bottom"
          className="max-h-[88dvh] overflow-y-auto rounded-t-2xl pb-[max(1.5rem,env(safe-area-inset-bottom))]">
          <SheetHeader className="mb-3 text-left">
            <SheetTitle>Contas de {mesLongo(estado, mi)}</SheetTitle>
            <SheetDescription>Marque o que já saiu. As contas se refazem na hora.</SheetDescription>
          </SheetHeader>
          <ChecklistMes mi={mi} diaHoje={hoje} />
        </SheetContent>
      </Sheet>
    </Secao>
  );
}
