// A CLASSIFICAÇÃO AUTOMÁTICA DO INÍCIO (DEC-O-0025; direção C, escolhida pelo dono em vídeo em
// 16/12): a folha da casa com o que o banco criou e o dono confere. Tocar numa compra troca o
// miolo da folha pelos passos dela ("o que é?" e o budget), no lugar da lista: duas camadas modais
// é o que a FolhaDoItem evita. Um toque responde; "Está tudo certo" confirma de uma vez o que o app
// classificou, e o que pergunta "o que é?" segue esperando.
//
// NADA SE DECIDE AQUI: a lista sai de `paraConferir`, e cada resposta passa pelo contexto
// (`concordar`, `corrigir`), que marca o Visto e devolve o Desfazer. A compra respondida sai da
// lista porque a próxima leitura não a traz mais; a tela só a segura os 200ms da saída.
//
// O RECIBO MORA NO PÉ DA FOLHA, como na folha do banco: o aviso da casa ficava por cima do
// "Está tudo certo" e roubava o toque dele (vídeo com o plano real, 16/12).

import { useMemo, useState, type ReactNode } from "react";
import { Check, ChevronDown, ChevronLeft, ChevronRight, CircleHelp, Search, Sparkles } from "lucide-react";
import { useOutliers } from "@/contexts/OutliersContext";
import {
  categoriasPorUso, concordaComOMarcado, maisAntigoPrimeiro, marcadoNaResposta, palpiteNaCategoria, pareceCom,
  type ParaConferir, type RespostaDaConferencia,
} from "@/lib/classificacaoDoBanco";
import { mesDaData } from "@/lib/avulsas";
import { fmtBRLcent, mesLongo } from "@/lib/outliers";
import { contasDoEstado } from "@/lib/patrimonio";
import { fmtDataCurta } from "@/lib/relatorio";
import { cn } from "@/lib/utils";
import { corDoBudget } from "@/components/outliers/paletaBudgets";
import { corDaMarca, marcaDoCartao, SeloComDisco, SeloDaConta } from "@/components/outliers/logosBancos";
import { FolhaDoItem } from "@/components/outliers/FolhaDoItem";
import type { InstrumentoExtrato } from "@/types/outliers";
import { Valor } from "./Privacidade";

/** a saída da linha (decidida em vídeo); a curva é a `--ease-saida` da casa */
const SAIDA_MS = 200;
// no PC a folha não atravessa a tela inteira: a mesma largura de leitura da folha do banco
const LARGURA = "md:mx-auto md:max-w-[560px]";

interface BudgetDaTela { id: string; nome: string; cor: string }

/** o recibo da última resposta; sem `desfazer`, só o recado */
interface Feito { texto: string; detalhe?: string; desfazer?: () => boolean }

const meta = (item: ParaConferir) => [item.como, item.onde, fmtDataCurta(item.data)].filter(Boolean).join(" · ");

/**
 * A RESPOSTA GRAVA NA HORA, e a linha respondida fica na tela os 200ms da saída, no lugar dela.
 * Segurar a gravação até o fim do movimento arriscaria perder a resposta com a folha fechando.
 */
function useSaida(itens: ParaConferir[]) {
  const [saindo, setSaindo] = useState<ParaConferir[]>([]);
  const sair = (quais: ParaConferir[]) => {
    setSaindo(s => [...s, ...quais]);
    window.setTimeout(() => setSaindo(s => s.filter(x => !quais.includes(x))), SAIDA_MS);
  };
  const ficam = new Set(itens.map(i => i.chave));
  const fantasmas = saindo.filter(s => !ficam.has(s.chave));
  return { lista: [...itens, ...fantasmas].sort(maisAntigoPrimeiro), saiu: (i: ParaConferir) => fantasmas.includes(i), sair };
}

export function FolhaDaClassificacao({ itens, aberta, aoFechar }: { itens: ParaConferir[]; aberta: boolean; aoFechar: () => void }) {
  const { estado, concordar, corrigir } = useOutliers();
  const [chave, setChave] = useState<string | null>(null);
  const [feito, setFeito] = useState<Feito | null>(null);
  const { lista, saiu, sair } = useSaida(itens);
  const budgets = useMemo(() => estado.budgets.map((b, i) => ({ id: b.id, nome: b.nome, cor: corDoBudget(b, i) })), [estado.budgets]);
  // a compra que o banco mudou ou tirou do plano com os passos abertos volta para a lista
  const aberto = itens.find(i => i.chave === chave);
  const confirmaveis = itens.filter(i => i.tipo !== "oQueE");
  const meses = [...new Set(itens.map(i => mesDaData(estado, i.data)))].sort((x, y) => x - y);

  const fechar = () => {
    setChave(null);
    setFeito(null);
    aoFechar();
  };
  /** o recibo da resposta, com o Desfazer que devolve a resposta e o que a regra aprendeu com ela */
  const responder = (quais: ParaConferir[], texto: string, desfazer: () => boolean) => {
    setChave(null);
    sair(quais);
    setFeito({ texto, desfazer });
  };
  const desfazerFeito = (d: () => boolean) =>
    setFeito(d() ? null : { texto: "Não deu para desfazer", detalhe: "O plano mudou depois disso, e nada foi desfeito." });
  const abrir = (item: ParaConferir) => {
    setFeito(null);
    setChave(item.chave);
  };
  const responderItem = (item: ParaConferir, r: RespostaDaConferencia) => {
    const destino = r.budget ? `em ${budgets.find(b => b.id === r.budget)?.nome}` : "sem budget";
    // tocar no que o app pôs, ou no palpite, é concordar: SÓ A TROCA ENSINA a regra da loja (a conta mora na lib)
    if (r.categoria === item.categoria && concordaComOMarcado(estado, item, r)) {
      responder([item], `${item.loja} fica ${destino}`, concordar([item.chave]));
      return;
    }
    responder([item], item.tipo === "oQueE" ? `${item.loja}: ${r.categoria}, ${destino}` : `${item.loja} ${destino}. As próximas também.`,
      corrigir(item.chave, r));
  };
  const tudoCerto = () => responder(confirmaveis,
    confirmaveis.length === 1 ? "1 confirmado como o app pôs" : `${confirmaveis.length} confirmados como o app pôs`,
    concordar(confirmaveis.map(i => i.chave)));

  return (
    <FolhaDoItem aberta={aberta} aoFechar={fechar} className={LARGURA}
      titulo={aberto ? aberto.loja : "Para conferir"}
      sub={aberto
        ? <><Valor>{fmtBRLcent(aberto.valor)}</Valor> · {meta(aberto)}</>
        : meses.length > 0 && `O que o banco trouxe ${meses.length === 1 ? "em" : "desde"} ${mesLongo(estado, meses[0])}`}
      visual={aberto && <SeloDoItem instrumento={aberto.instrumento} />}>
      {aberto ? (
        <PassosDoItem key={aberto.chave} item={aberto} budgets={budgets} aoVoltar={() => setChave(null)}
          aoResponder={r => responderItem(aberto, r)} />
      ) : (
        <div key="lista" className="passo-da-folha">
          {lista.length === 0 ? <p className="pb-2 txt-corpo text-muted-foreground">Nada para conferir agora.</p> : (
            <ul aria-label="Compras para conferir" className="overflow-hidden rounded-[18px] border border-border bg-card">
              {lista.map(item => (
                <Linha key={item.chave} item={item} budgets={budgets} saindo={saiu(item)} aoAbrir={() => abrir(item)} />
              ))}
            </ul>
          )}
          {(feito || confirmaveis.length > 0) && (
            // o pé fica grudado embaixo: o recibo em cima e o "Está tudo certo" logo abaixo, sem um cobrir o outro
            <div className="sticky bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-10 mt-4 space-y-2">
              {feito && (
                <div role="status" className="flex min-h-[60px] items-center gap-3 rounded-xl border border-border bg-card py-2 pl-4 pr-2 shadow-elevated">
                  <span className="min-w-0 flex-1">
                    <span className="block break-words txt-corpo font-medium">{feito.texto}</span>
                    {feito.detalhe && <span className="block break-words txt-micro text-muted-foreground">{feito.detalhe}</span>}
                  </span>
                  {feito.desfazer && (
                    <button type="button" onClick={() => desfazerFeito(feito.desfazer!)}
                      className="pressionavel inline-flex min-h-11 shrink-0 items-center rounded-full border border-border px-4 txt-corpo font-semibold text-[hsl(var(--primary-ink))]">
                      Desfazer
                    </button>
                  )}
                </div>
              )}
              {confirmaveis.length > 0 && (
                <button type="button" onClick={tudoCerto}
                  className="pressionavel flex min-h-[52px] w-full items-center justify-center gap-2 rounded-full bg-primary txt-corpo font-semibold text-primary-foreground">
                  <Check size={18} aria-hidden /> Está tudo certo
                </button>
              )}
            </div>
          )}
          {confirmaveis.length > 0 && (
            <p className="mt-2 text-center txt-micro text-muted-foreground">
              {confirmaveis.length === 1 ? "Confirma o que o app classificou." : `Confirma os ${confirmaveis.length} que o app classificou.`}
              {confirmaveis.length < itens.length && " Os sem categoria esperam você."}
            </p>
          )}
        </div>
      )}
    </FolhaDoItem>
  );
}

/** O selo de onde a compra caiu: a marca do banco ou do cartão; a conta sem banco, o prédio da casa. */
function SeloDoItem({ instrumento }: { instrumento: InstrumentoExtrato }) {
  const { estado } = useOutliers();
  const conta = instrumento.tipo === "conta" ? contasDoEstado(estado).find(c => c.id === instrumento.id) : undefined;
  if (conta && !conta.instituicao) return <SeloDaConta conta={conta} tamanho={40} cor="hsl(var(--foreground))" />;
  const cartao = estado.cartoes.find(c => c.nome === instrumento.id);
  const { marca } = marcaDoCartao(conta?.instituicao || cartao?.marca || instrumento.id);
  return <SeloComDisco nome={marca} tamanho={40} cor={corDaMarca(marca)} />;
}

/** A pílula é o budget que está (cheia), o palpite (tracejada, com "?") ou a pergunta. */
function Pilula({ item, budgets }: { item: ParaConferir; budgets: BudgetDaTela[] }) {
  if (item.tipo === "oQueE") {
    return (
      <span className="inline-flex h-8 items-center gap-1.5 rounded-full border border-dashed border-[hsl(var(--primary-ink))]/60 px-3 txt-corpo font-semibold text-[hsl(var(--primary-ink))]">
        <CircleHelp size={15} aria-hidden /> O que é?
      </span>
    );
  }
  const b = budgets.find(x => x.id === item.budget);
  return (
    <span className={cn("inline-flex h-8 max-w-full items-center gap-1.5 rounded-full border px-3 txt-corpo font-medium",
      item.tipo === "palpite" ? "border-dashed border-border" : "border-border bg-secondary")}>
      <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: b?.cor }} aria-hidden />
      <span className="truncate">{b?.nome}{item.tipo === "palpite" && "?"}</span>
      <ChevronDown size={14} className="shrink-0 text-muted-foreground" aria-hidden />
    </span>
  );
}

/** A linha que sai esmaece, anda 12px e se recolhe; com menos movimento, só esmaece. */
function Linha({ item, budgets, saindo, aoAbrir }: { item: ParaConferir; budgets: BudgetDaTela[]; saindo: boolean; aoAbrir: () => void }) {
  return (
    <li className={cn("grid border-t border-border transition-[grid-template-rows,opacity,transform] duration-200 [transition-timing-function:var(--ease-saida)] first:border-t-0 motion-reduce:transition-opacity",
      saindo ? "grid-rows-[0fr] translate-x-3 opacity-0 motion-reduce:translate-x-0" : "grid-rows-[1fr]")}>
      <div className="min-h-0 overflow-hidden">
        <button type="button" onClick={aoAbrir} disabled={saindo} className="pressionavel flex w-full gap-3 px-4 py-3 text-left">
          <span className="pt-0.5"><SeloDoItem instrumento={item.instrumento} /></span>
          <span className="min-w-0 flex-1">
            <span className="flex items-baseline justify-between gap-3">
              <span className="min-w-0 truncate text-[15px] font-medium">{item.loja}</span>
              <Valor className="shrink-0 text-[15px] font-semibold nums">{fmtBRLcent(item.valor)}</Valor>
            </span>
            <span className="mt-0.5 block truncate txt-micro text-muted-foreground nums">{meta(item)}</span>
            <span className="mt-2 flex"><Pilula item={item} budgets={budgets} /></span>
          </span>
        </button>
      </div>
    </li>
  );
}

function Voltar({ aoTocar, children }: { aoTocar: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={aoTocar}
      className="-mt-2 mb-1 inline-flex min-h-11 items-center gap-1 txt-corpo font-medium text-[hsl(var(--primary-ink))]">
      <ChevronLeft size={18} aria-hidden /> {children}
    </button>
  );
}

/** Os passos de uma compra: "o que é?" (sem categoria) e "qual budget?". Um toque responde. */
function PassosDoItem({ item, budgets, aoResponder, aoVoltar }: {
  item: ParaConferir; budgets: BudgetDaTela[]; aoResponder: (r: RespostaDaConferencia) => void; aoVoltar: () => void;
}) {
  const { estado } = useOutliers();
  const [categoria, setCategoria] = useState(item.categoria);
  const [busca, setBusca] = useState("");
  const categorias = useMemo(() => categoriasPorUso(estado), [estado]);
  const parece = useMemo(() => (item.tipo === "oQueE" ? pareceCom(estado, item.loja) : undefined), [estado, item]);

  if (!categoria) {
    const filtro = busca.trim().toLowerCase();
    const achadas = categorias.filter(c => !filtro || c.nome.toLowerCase().includes(filtro) || c.exemplos.some(e => e.toLowerCase().includes(filtro)));
    return (
      <div key="categoria" className="passo-da-folha">
        <Voltar aoTocar={aoVoltar}>Voltar à lista</Voltar>
        <p className="txt-corpo text-muted-foreground">O que é esta compra? A categoria vale para as próximas dessa loja.</p>
        <label className="relative mt-3 block">
          <span className="sr-only">Busque a categoria</span>
          <Search size={18} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <input value={busca} onChange={e => setBusca(e.target.value)} placeholder="Busque a categoria" autoComplete="off"
            className="h-11 w-full rounded-xl border border-border bg-secondary pl-10 pr-3 text-[16px] outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-[hsl(var(--primary-ink))]/40" />
        </label>
        {parece && !filtro && (
          <button type="button" onClick={() => setCategoria(parece.categoria)}
            className="pressionavel mt-3 flex min-h-[56px] w-full items-center gap-3 rounded-[16px] border border-[hsl(var(--primary-ink))]/45 bg-card px-4 py-2 text-left">
            <Sparkles size={18} className="shrink-0 text-[hsl(var(--primary-ink))]" aria-hidden />
            <span className="min-w-0 flex-1">
              <span className="block text-[15px] font-medium">{parece.categoria}</span>
              <span className="block truncate txt-micro text-muted-foreground">Parece com {parece.como}</span>
            </span>
            <ChevronRight size={18} className="shrink-0 text-muted-foreground" aria-hidden />
          </button>
        )}
        <ul aria-label="Categorias" className="mt-3 overflow-hidden rounded-[16px] border border-border bg-card">
          {achadas.slice(0, filtro ? 40 : 7).map(c => (
            <li key={c.nome} className="border-t border-border first:border-t-0">
              <button type="button" onClick={() => setCategoria(c.nome)} className="pressionavel flex min-h-[56px] w-full items-center gap-3 px-4 py-2 text-left">
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px]">{c.nome}</span>
                  {c.exemplos.length > 0 && <span className="block truncate txt-micro text-muted-foreground">{c.exemplos.join(", ")}</span>}
                </span>
                <ChevronRight size={18} className="shrink-0 text-muted-foreground" aria-hidden />
              </button>
            </li>
          ))}
          {achadas.length === 0 && <li className="px-4 py-3 txt-corpo text-muted-foreground">Nenhuma categoria com esse nome.</li>}
        </ul>
      </div>
    );
  }

  // o budget marcado: o que o app pôs, o palpite, ou o palpite da categoria escolhida agora
  const mesma = item.tipo !== "oQueE" && categoria === item.categoria;
  const { habito } = palpiteNaCategoria(estado, item.chave, categoria);
  const marcado = marcadoNaResposta(estado, item, categoria);
  const nome = budgets.find(b => b.id === marcado)?.nome;
  // o porquê: o hábito do dono na categoria, ou o que o app aprendeu com a loja (a regra dela)
  const doHabito = marcado === habito;
  const pos = item.tipo === "sozinho" && mesma;
  const explicacao = pos ? `O app pôs em ${nome} ${doHabito ? `pelo seu hábito em ${categoria}` : `pelo que aprendeu com ${item.loja}`}.`
    : nome ? (doHabito ? `Em ${categoria}, você costuma usar ${nome}.` : `O palpite é ${nome}, pelo que o app aprendeu com ${item.loja}.`)
      : doHabito ? `Em ${categoria}, você costuma deixar sem budget.` : `Pelo que aprendeu com ${item.loja}, o app deixa sem budget.`;
  const opcao = (id: string | undefined, rotulo: string, cor: string | undefined, direita?: ReactNode) => {
    const marcada = id === marcado;
    return (
      <button key={id ?? "sem"} type="button" role="radio" aria-checked={marcada} onClick={() => aoResponder({ categoria, ...(id ? { budget: id } : {}) })}
        className={cn("pressionavel flex min-h-[56px] w-full items-center gap-3 border-t border-border px-4 text-left first:border-t-0", marcada && "bg-secondary")}>
        {cor
          ? <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: cor }} aria-hidden />
          : <span className="h-3 w-3 shrink-0 rounded-full border-[1.5px] border-dashed border-muted-foreground" aria-hidden />}
        <span className="min-w-0 flex-1 text-[15px]">
          {rotulo}
          {marcada && <span className="ml-2 rounded-full bg-background px-2 py-0.5 align-[1px] txt-micro text-muted-foreground">{pos ? "o app pôs" : "palpite"}</span>}
        </span>
        {direita}
        {marcada && <Check size={18} className="shrink-0 text-[hsl(var(--primary-ink))]" aria-hidden />}
      </button>
    );
  };
  return (
    <div key={`budget-${categoria}`} className="passo-da-folha">
      {item.tipo === "oQueE"
        ? <Voltar aoTocar={() => setCategoria(undefined)}>Outra categoria</Voltar>
        : <Voltar aoTocar={aoVoltar}>Voltar à lista</Voltar>}
      <p className="txt-corpo text-muted-foreground">{explicacao}</p>
      <div role="radiogroup" aria-label="Budget" className="mt-3 overflow-hidden rounded-[16px] border border-border bg-card">
        {budgets.map(b => opcao(b.id, b.nome, b.cor))}
        {opcao(undefined, "Sem budget", undefined, <span className="shrink-0 txt-micro text-muted-foreground">fora dos envelopes</span>)}
      </div>
      <p className="mt-3 txt-micro text-muted-foreground">Se trocar, as próximas compras de {item.loja} seguem a sua escolha.</p>
    </div>
  );
}
