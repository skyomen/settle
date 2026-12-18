// A FOLHA DE REVISÃO "DO BANCO" (Fase 4, nó T18; desenho de 14/12, §3; DEC-O-0019): um cartão
// por item, na ordem em que pedem o dono. Primeiro as perguntas: o empate de candidatos e o "De
// quem é este Pix?" (DEC-O-0023), cuja resposta ensina o pagador; depois o aviso (mês fechado,
// ajuste barrado, recusa), que se ignora e não volta; por fim o que entrou sozinho, que pede um
// "Visto" ou um "Editar", ou um "Tudo visto" de uma vez. O que entrou sozinho na conta tem também
// o Desfazer (DEC-O-0023): o casamento sai, e o movimento volta como pergunta.
//
// NADA SE DECIDE AQUI: a lista sai de `lerDoBanco` e cada resposta passa pelo contexto
// (`responderPergunta`, `concordar`, `marcarVisto`), que grava a referência; o cartão some porque a próxima
// leitura não o traz mais. "Editar" abre o MESMO formulário de Lançamentos dentro desta folha,
// no lugar da lista, como a folha de ligação faz: duas camadas modais é o que a FolhaDoItem evita.
//
// O CAMINHO DE VOLTA (PRODUCT.md, princípio 3): toda resposta e todo visto deixam um recibo com
// Desfazer no pé da folha. É o aviso com Desfazer da casa, morando dentro da folha porque ela é
// modal: o toast ficaria embaixo dela, sem clique.

import { useEffect, useId, useState, type ReactNode } from "react";
import { Check, ChevronLeft, Pencil, Undo2 } from "lucide-react";
import { useOutliers } from "@/contexts/OutliersContext";
import type { LeituraDoBanco, NovoDoBanco, RespostaDoBanco } from "@/lib/doBanco";
import type { TransacaoDoBanco } from "@/lib/doBanco/tipos";
import { desfazivel, type CandidatoDeVinculo } from "@/lib/importacaoExtrato";
import { avulsasDo } from "@/lib/avulsas";
import { nomeDoInstrumento as nomeDe } from "@/lib/classificacaoDoBanco";
import { SEM_CATEGORIA } from "@/lib/composicao";
import { familiaresDo, fmtBRLcent, mesLabel, mesLongo } from "@/lib/outliers";
import { fmtUSDcent } from "@/lib/moeda";
import { fmtDataCurta } from "@/lib/relatorio";
import { transferenciasDo } from "@/lib/transferencias";
import type { EstadoOutliers, ReferenciaExtrato } from "@/types/outliers";
import FormLancamento, { type LancamentoEmEdicao } from "@/components/outliers/FormLancamento";
import { FolhaDoItem } from "@/components/outliers/FolhaDoItem";
import { Valor } from "./Privacidade";
import { cn } from "@/lib/utils";

/** O lançamento do plano que a referência aponta, como o formulário o edita. */
function lancamentoDe(estado: EstadoOutliers, ref: ReferenciaExtrato): LancamentoEmEdicao | undefined {
  const v = ref.vinculos[0];
  const avulsa = v?.tipo === "avulsa" ? avulsasDo(estado).find(a => a.id === v.id) : undefined;
  const linha = v?.tipo === "linha" ? estado.linhas.find(l => l.id === v.id) : undefined;
  return avulsa ? { avulsa } : linha ? { linha } : undefined;
}

/**
 * O budget da saída que o banco criou: o Visto concorda com ele (DEC-O-0025), e por isso ele
 * aparece. A entrada não consome budget e não diz nada.
 */
function oBudget(estado: EstadoOutliers, alvo: LancamentoEmEdicao): string {
  const [saida, id] = "linha" in alvo ? [alvo.linha.tipo === "Saida", alvo.linha.budget] : [alvo.avulsa.valor > 0, alvo.avulsa.budgetId];
  const nome = estado.budgets.find(b => b.id === id)?.nome;
  return !saida ? "" : nome ? `, no ${nome}` : ", sem budget";
}

/** O que o banco fez com o movimento, na língua da tela: "Entrou em A classificar", "Confirmou Netflix de dezembro". */
function oQueOBancoFez(estado: EstadoOutliers, ref: ReferenciaExtrato, alvo?: LancamentoEmEdicao): string {
  const v = ref.vinculos[0];
  if (v?.tipo === "recebimento") return recebidoDe(estado, v.id);
  if (v?.tipo !== "avulsa" && v?.tipo !== "linha") return "Entrou no plano";
  if (!alvo) return "O lançamento não está mais no plano";
  const { categoria, descricao } = "linha" in alvo ? alvo.linha : alvo.avulsa;
  // A classificar é o lançamento que o banco criou e ainda está sem categoria (CONTEXT.md)
  if (ref.criado) return !categoria || categoria === SEM_CATEGORIA ? "Entrou em A classificar" : `Entrou em ${categoria}${oBudget(estado, alvo)}`;
  const nome = descricao?.trim() || "o lançamento";
  return "linha" in alvo ? `Confirmou ${nome} de ${mesLongo(estado, v.mes!)}` : `Confirmou ${nome}`;
}

/**
 * O candidato sem o valor, que é o mesmo do movimento: o que os separa é o nome e a data. O
 * nome que o decisor deu traz o valor em texto, fora do olho da privacidade, e não vai à tela.
 */
function rotuloDoCandidato(estado: EstadoOutliers, c: CandidatoDeVinculo): { nome: string; quando?: string } {
  const v = c.vinculo;
  const a = v.tipo === "avulsa" ? avulsasDo(estado).find(x => x.id === v.id) : undefined;
  if (a) return { nome: a.descricao?.trim() || "Lançamento", quando: fmtDataCurta(a.data) };
  const l = v.tipo === "linha" ? estado.linhas.find(x => x.id === v.id) : undefined;
  if (l) return { nome: l.descricao, quando: mesLabel(estado, v.mes!) };
  const tr = v.tipo === "transferencia" ? transferenciasDo(estado).find(x => x.id === v.id) : undefined;
  const conta = (id: string) => nomeDe(estado, { tipo: "conta", id });
  if (tr) return { nome: tr.descricao?.trim() || `${conta(tr.contaOrigem)} para ${conta(tr.contaDestino)}`, quando: `transferência de ${fmtDataCurta(tr.data)}` };
  // o familiar do Pix, ao lado das linhas, na pergunta do movimento que o dono desfez (DEC-O-0023)
  const f = v.tipo === "recebimento" ? familiaresDo(estado).find(x => x.id === v.id) : undefined;
  if (f) return { nome: f.nome, quando: "recebimento da Família" };
  return { nome: "Lançamento do plano" };
}

/** A pergunta pelo número de candidatos: o movimento que o dono desfez pode não ter nenhum. */
const qualE = (candidatos: number) => (candidatos === 0 ? "Nenhum lançamento do plano combina com este."
  : candidatos === 1 ? "Um lançamento do plano combina com este." : "Mais de um lançamento do plano combina com este. Qual é?");

/** O Pix que virou recebimento, pelo nome do familiar (DEC-O-0023). */
const recebidoDe = (estado: EstadoOutliers, familiar: string) =>
  `Recebido de ${familiaresDo(estado).find(f => f.id === familiar)?.nome ?? "um familiar"}`;

/** O recibo da última ação; sem `desfazer`, só o recado. */
interface Feito { texto: string; detalhe?: string; desfazer?: () => boolean }

/** O formulário aberto: o lançamento como estava ao abrir e o mês que a régua tinha antes. */
interface Edicao { novo: NovoDoBanco; alvo: LancamentoEmEdicao; mesAntes?: number }

export function FolhaDeRevisao({ aberta, aoFechar, leitura }: { aberta: boolean; aoFechar: () => void; leitura: LeituraDoBanco }) {
  const { estado, mesSel, setMesSel, marcarVisto, salvarLancamento } = useOutliers();
  const [editando, setEditando] = useState<Edicao | null>(null);
  const [feito, setFeito] = useState<Feito | null>(null);

  // O ALVO NÃO CONGELA: o motor pode reaplicar o banco com o formulário aberto. Se o lançamento
  // mudou ou sumiu, a edição fecha e o salvar nunca grava por cima o valor antigo.
  const ref = editando && estado.importacoesExtrato?.find(r => r.chave === editando.novo.referencia.chave);
  const mudou = !!editando && JSON.stringify(ref && lancamentoDe(estado, ref)) !== JSON.stringify(editando.alvo);
  useEffect(() => {
    if (!mudou || !editando) return;
    if (editando.mesAntes !== undefined) setMesSel(editando.mesAntes);
    setEditando(null);
    setFeito({ texto: "O banco mudou este lançamento", detalhe: "A edição fechou sem gravar. Abra de novo para editar como ele está agora." });
  }, [mudou, editando, setMesSel]);

  /** Sai do formulário e devolve à régua o mês que ela tinha antes de editar. */
  const sairDaEdicao = () => {
    if (editando?.mesAntes !== undefined) setMesSel(editando.mesAntes);
    setEditando(null);
  };
  const fechar = () => {
    sairDaEdicao();
    setFeito(null);
    aoFechar();
  };
  const editar = (novo: NovoDoBanco, alvo: LancamentoEmEdicao) => {
    // o formulário edita a linha no mês selecionado: o do lançamento, e não o da régua
    const mes = novo.referencia.vinculos[0].mes;
    const trocaMes = "linha" in alvo && mes !== undefined && mes !== mesSel;
    if (trocaMes) setMesSel(mes);
    setFeito(null);
    setEditando({ novo, alvo, ...(trocaMes ? { mesAntes: mesSel } : {}) });
  };
  const desfazer = (d: () => boolean) =>
    setFeito(d() ? null : { texto: "Não deu para desfazer", detalhe: "O plano mudou depois disso, e nada foi desfeito." });

  if (editando && !mudou) {
    const { novo, alvo } = editando;
    const t = novo.transacao;
    return (
      <FolhaDoItem aberta={aberta} aoFechar={fechar} titulo="Editar lançamento" className={LARGURA}
        sub={t ? `${t.descricao ?? "Movimento do banco"}, ${fmtDataCurta(t.data)}` : nomeDe(estado, novo.referencia.instrumento)}>
        <button type="button" onClick={sairDaEdicao}
          className="-mt-1 mb-2 inline-flex min-h-11 items-center gap-1 txt-corpo font-medium text-[hsl(var(--primary-ink))]">
          <ChevronLeft size={18} aria-hidden /> Voltar ao que chegou
        </button>
        <FormLancamento key={novo.referencia.chave} inicial={alvo} expandido
          aoSalvar={g => {
            salvarLancamento(g);
            // quem abriu e salvou já viu: o cartão sai da lista
            marcarVisto([novo.referencia.chave]);
            sairDaEdicao();
          }} />
      </FolhaDoItem>
    );
  }

  return (
    <FolhaDoItem aberta={aberta} aoFechar={fechar} titulo="O que chegou do banco" className={LARGURA}
      sub={leitura.atualizado ? `Atualizado ${leitura.atualizado}` : undefined}>
      {/* os cartões só montam com a folha aberta: fechada, a folha não tem conteúdo */}
      <OQueChegou leitura={leitura} aoEditar={editar} aoFazer={setFeito} />
      <div role="status" className="sticky bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-10">
        {feito && (
          <div className="mt-1 flex min-h-[60px] items-center gap-3 rounded-xl border border-border bg-card py-2 pl-4 pr-2 shadow-elevated">
            <span className="min-w-0 flex-1">
              <span className="block break-words txt-corpo font-medium">{feito.texto}</span>
              {feito.detalhe && <span className="block break-words txt-micro text-muted-foreground">{feito.detalhe}</span>}
            </span>
            {feito.desfazer && (
              <button type="button" onClick={() => desfazer(feito.desfazer!)}
                className="pressionavel inline-flex min-h-11 shrink-0 items-center rounded-full bg-primary px-4 txt-corpo font-semibold text-primary-foreground">
                Desfazer
              </button>
            )}
          </div>
        )}
      </div>
    </FolhaDoItem>
  );
}

/** A lista do que chegou: perguntas, avisos e o que entrou sozinho. */
function OQueChegou({ leitura, aoEditar, aoFazer }: {
  leitura: LeituraDoBanco; aoEditar: (novo: NovoDoBanco, alvo: LancamentoEmEdicao) => void; aoFazer: (f: Feito) => void;
}) {
  const { estado, doBanco, responderPergunta, concordar, desfazerDoBanco } = useOutliers();
  const [erro, setErro] = useState<{ id: string; texto: string } | null>(null);
  const contasDoBanco = doBanco?.bruto?.contas ?? [];
  const { perguntas, avisos, novos } = leitura;

  const responder = (t: TransacaoDoBanco, resposta: RespostaDoBanco, texto: string) => {
    const r = responderPergunta(t.id, resposta);
    setErro(r.ok ? null : { id: t.id, texto: r.erro ?? "Não deu para gravar a resposta." });
    if (r.ok) aoFazer({ texto, detalhe: t.descricao ?? undefined, desfazer: r.desfazer });
  };
  // o que o banco fez sozinho na conta volta como pergunta (DEC-O-0023); o recibo traz o Desfazer disto
  const desfazerOQueEntrou = (chave: string, detalhe?: string) => {
    const r = desfazerDoBanco(chave);
    setErro(r.ok ? null : { id: chave, texto: r.erro ?? "Não deu para desfazer." });
    if (r.ok) aoFazer({ texto: "Voltou para você responder", detalhe, desfazer: r.desfazer });
  };
  // UMA RESPOSTA VALE NOS DOIS LUGARES (DEC-O-0025): o Visto concorda com o budget que o app pôs, e a
  // Classificação do Início não pergunta de novo; o palpite, que este cartão não mostra, fica de fora
  const visto = (chaves: string[], texto: string, detalhe?: string) =>
    aoFazer({ texto, detalhe, desfazer: concordar(chaves, ["sozinho"]) });
  const fmtDa = (contaId?: string) => (contasDoBanco.find(c => c.id === contaId)?.moeda === "USD" ? fmtUSDcent : fmtBRLcent);
  const erroDe = (id: string) => (erro?.id === id ? <p role="alert" className="mt-2 txt-corpo text-destructive">{erro.texto}</p> : null);

  if (perguntas.length + avisos.length + novos.length === 0) return <p className="pb-2 txt-corpo text-muted-foreground">Nada para revisar agora.</p>;
  return (
    <>
      {perguntas.length > 0 && (
        <Secao titulo="Para responder">
          {perguntas.map(p => p.deQuem ? (
            <Cartao key={p.transacao.id} movimento={daTransacao(p.transacao)} destino={nomeDe(estado, p.para)} fmt={fmtDa(p.transacao.conta_id)}>
              <p className="mt-2 txt-corpo text-muted-foreground">De quem é este Pix?</p>
              {/* os familiares moram no mesmo painel dos candidatos do empate: a resposta que liga ao plano tem a cor da ação */}
              <div role="group" aria-label="De quem é este Pix" className="mt-2.5 flex flex-wrap gap-2 rounded-[14px] bg-secondary p-2">
                {p.candidatos.map(c => (
                  <button key={c.chave} type="button" className={cn(BOTAO, "font-semibold text-[hsl(var(--primary-ink))]")}
                    onClick={() => responder(p.transacao, { tipo: "candidato", vinculo: c.vinculo }, recebidoDe(estado, c.vinculo.id))}>
                    {c.nome}
                  </button>
                ))}
              </div>
              <div className="-mb-2 mt-2.5 flex flex-wrap items-center gap-2">
                <button type="button" onClick={() => responder(p.transacao, { tipo: "novo" }, "Entrou em A classificar")} className={BOTAO}>
                  Não é da Família
                </button>
                <button type="button" onClick={() => responder(p.transacao, { tipo: "ignorar" }, "Ignorado")} className={BOTAO_DISCRETO}>
                  Ignorar
                </button>
              </div>
              {erroDe(p.transacao.id)}
            </Cartao>
          ) : (
            <Cartao key={p.transacao.id} movimento={daTransacao(p.transacao)} destino={nomeDe(estado, p.para)} fmt={fmtDa(p.transacao.conta_id)}>
              <p className="mt-2 txt-corpo text-muted-foreground">{qualE(p.candidatos.length)}</p>
              {p.candidatos.length > 0 && (
                <div role="group" aria-label="Lançamentos que combinam" className="mt-2.5 overflow-hidden rounded-[14px] bg-secondary">
                  {p.candidatos.map(c => {
                    const { nome, quando } = rotuloDoCandidato(estado, c);
                    const feito = c.vinculo.tipo === "recebimento" ? recebidoDe(estado, c.vinculo.id) : `Confirmado: ${nome}`;
                    return (
                      <button key={c.chave} type="button" aria-label={`É este: ${nome}${quando ? `, ${quando}` : ""}`}
                        onClick={() => responder(p.transacao, { tipo: "candidato", vinculo: c.vinculo }, feito)}
                        className="pressionavel flex min-h-[52px] w-full items-center gap-3 border-t border-border px-3.5 py-2 text-left first:border-t-0">
                        <span className="min-w-0 flex-1">
                          <span className="block break-words text-[14px] leading-snug">{nome}</span>
                          {quando && <span className="block txt-micro text-muted-foreground nums">{quando}</span>}
                        </span>
                        <span className="shrink-0 txt-corpo font-semibold text-[hsl(var(--primary-ink))]">É este</span>
                      </button>
                    );
                  })}
                </div>
              )}
              <div className="-mb-2 mt-2.5 flex flex-wrap items-center gap-2">
                <button type="button" onClick={() => responder(p.transacao, { tipo: "novo" }, "Entrou em A classificar")} className={BOTAO}>
                  É um lançamento novo
                </button>
                <button type="button" onClick={() => responder(p.transacao, { tipo: "ignorar" }, "Ignorado")} className={BOTAO_DISCRETO}>
                  Ignorar
                </button>
              </div>
              {erroDe(p.transacao.id)}
            </Cartao>
          ))}
        </Secao>
      )}

      {avisos.length > 0 && (
        <Secao titulo="Avisos">
          {avisos.map(a => (
            <Cartao key={a.transacao.id} movimento={daTransacao(a.transacao)} destino={nomeDe(estado, a.para)} fmt={fmtDa(a.transacao.conta_id)}>
              <p className="mt-2 txt-corpo text-warning-fg">{a.motivo}</p>
              <div className="-mb-2 mt-1 flex">
                <button type="button" onClick={() => responder(a.transacao, { tipo: "ignorar" }, "Ignorado")} className={cn(BOTAO_DISCRETO, "-ml-3")}>
                  Ignorar
                </button>
              </div>
              {erroDe(a.transacao.id)}
            </Cartao>
          ))}
        </Secao>
      )}

      {novos.length > 0 && (
        <Secao titulo="Entraram sozinhos" acao={novos.length > 1 && (
          // sem número: o que entrou sozinho não é um contador que cobra o dono (DEC-O-0019)
          <button type="button" onClick={() => visto(novos.map(n => n.referencia.chave), "Tudo marcado como visto")}
            className="pressionavel -my-3 -mr-2 inline-flex min-h-11 items-center gap-1.5 px-2 txt-corpo font-medium text-[hsl(var(--primary-ink))]">
            <Check size={16} aria-hidden /> Tudo visto
          </button>
        )}>
          {novos.map(novo => {
            const ref = novo.referencia;
            const alvo = lancamentoDe(estado, ref);
            const t = novo.transacao;
            // saiu da janela lida: o cartão fala pelo nome do lançamento que ficou no plano
            const movimento = t ? daTransacao(t) : { descricao: (alvo && ("linha" in alvo ? alvo.linha : alvo.avulsa).descricao) ?? null, entrada: false };
            const feito = oQueOBancoFez(estado, ref, alvo);
            return (
              <Cartao key={ref.chave} movimento={movimento} destino={nomeDe(estado, ref.instrumento)} fmt={fmtDa(t?.conta_id)} pendente={!!ref.pendente}>
                <p className="mt-1 txt-corpo">{feito}</p>
                <div className="-mb-2 mt-2.5 flex flex-wrap items-center gap-2">
                  <button type="button" onClick={() => visto([ref.chave], "Marcado como visto", movimento.descricao ?? undefined)} className={BOTAO}>
                    <Check size={16} aria-hidden /> Visto
                  </button>
                  {alvo && (
                    <button type="button" onClick={() => aoEditar(novo, alvo)} className={BOTAO_DISCRETO}>
                      <Pencil size={15} aria-hidden /> Editar
                    </button>
                  )}
                  {/* o Desfazer pergunta de novo sobre o movimento: sem ele na leitura, não há o que perguntar */}
                  {t && desfazivel(ref) && (
                    <button type="button" aria-label={`Desfazer: ${feito}`} onClick={() => desfazerOQueEntrou(ref.chave, movimento.descricao ?? undefined)}
                      className={BOTAO_DISCRETO}>
                      <Undo2 size={15} aria-hidden /> Desfazer
                    </button>
                  )}
                </div>
                {erroDe(ref.chave)}
              </Cartao>
            );
          })}
        </Secao>
      )}
    </>
  );
}

// no PC a folha não atravessa a tela inteira: a largura de leitura de um cartão
const LARGURA = "md:mx-auto md:max-w-[560px]";
const BOTAO = "pressionavel inline-flex min-h-11 items-center gap-1.5 rounded-full border border-border bg-card px-4 txt-corpo font-medium";
const BOTAO_DISCRETO = "pressionavel inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 txt-corpo font-medium text-muted-foreground";

function Secao({ titulo, acao, children }: { titulo: string; acao?: ReactNode; children: ReactNode }) {
  return (
    <section className="mb-5">
      <div className="mb-2 flex items-center justify-between gap-3">
        <h3 className="text-[15px] font-semibold tracking-tight">{titulo}</h3>
        {acao}
      </div>
      <ul className="overflow-hidden rounded-[18px] border border-border bg-card">{children}</ul>
    </section>
  );
}

type Movimento = { descricao: string | null; data?: string; valor?: number; entrada: boolean };
const daTransacao = (t: TransacaoDoBanco): Movimento => ({ descricao: t.descricao, data: t.data, valor: t.valor, entrada: t.direcao === "entrada" });

/** O cabeçalho comum: o que o banco escreveu, o valor, e onde e quando caiu. */
function Cartao({ movimento: m, destino, fmt, pendente, children }: {
  movimento: Movimento; destino: string; fmt: (v: number) => string; pendente?: boolean; children: ReactNode;
}) {
  const id = useId();
  const onde = [destino, m.data && fmtDataCurta(m.data), pendente && "pendente no banco"].filter(Boolean).join(", ");
  return (
    <li aria-labelledby={id} className="border-t border-border px-4 py-3.5 first:border-t-0">
      <div className="flex items-baseline justify-between gap-3">
        <p id={id} className="min-w-0 break-words text-[14px] font-medium leading-snug">{m.descricao || "Movimento do banco"}</p>
        {m.valor !== undefined && (
          <Valor className={cn("shrink-0 whitespace-nowrap text-[14px] font-semibold nums", m.entrada && "text-pos")}>
            {m.entrada ? "+ " : ""}{fmt(m.valor)}
          </Valor>
        )}
      </div>
      <p className="txt-micro text-muted-foreground nums">{onde}</p>
      {children}
    </li>
  );
}
