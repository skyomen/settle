// FAMÍLIA NO CELULAR (Fase 1b, 12/12). Em 390px a tela troca a do computador, com a
// hierarquia das telas aprovadas: o dinheiro primeiro, as dicas numa zona à parte.
//   1. A receber: o que a família devolve no mês, o que já chegou e o que falta, numa
//      lava contra o devido.
//   2. Quem devolve: uma linha por familiar, a lava do recebido na cor dele e o que
//      falta à direita. Tocar abre a folha do familiar (FolhaDoItem): devido, chegou e
//      falta, os itens do mês, os Pix (com a lixeira e a conta) e o "Registrar Pix".
//   3. O grupo: o líquido do mês, volta contra sai em duas lavas, o horizonte numa
//      linha e os movimentos do mês numa lista só, alternando "sai" e "volta" (no
//      computador são duas colunas que repetem os mesmos itens).
//   4. Exposição: o que ainda vai sair vinculado ao plano, na curva de lava, e quem
//      deve o quê, cada pessoa na sua cor.
//   5. Quem faz parte e as dicas.
// Os centavos ficam em toda a tela, como no computador (pedido de 14/08: o acerto é no
// Pix até o último centavo). Os números chegam do motor (familia.ts, outliers.ts).

import { useState, type ReactNode } from "react";
import { Check, ChevronRight, HandCoins, Landmark, MessageCircle, Plus, Trash2, UserPlus, X } from "lucide-react";
import { useOutliers } from "@/contexts/OutliersContext";
import { BarraLava } from "@/components/outliers/BarraLava";
import { CurvaDeLava } from "@/components/outliers/CurvaDeLava";
import { FaixaDeDicas } from "@/components/outliers/FaixaDeDicas";
import { FolhaDoItem } from "@/components/outliers/FolhaDoItem";
import { FormRecebimento } from "@/components/outliers/FormRecebimento";
import { SeloComDisco } from "@/components/outliers/logosBancos";
import { Segmented } from "@/components/outliers/primitives";
import { AvatarFamiliar, corDoFamiliar } from "@/components/outliers/RecebimentosFamiliar";
import { BotaoOlho, Valor } from "@/components/inicio/Privacidade";
import { Input } from "@/components/ui/input";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { fmtBRLcent, type Dica } from "@/lib/outliers";
import {
  dividaDoFamiliar, familiaresDo, idFamiliar, recebimentosDoFamiliar, saldoAbertoFamiliar,
  statusFamiliar, totalRecebidoDoFamiliar, type ContaFamiliar,
} from "@/lib/familia";
import { fmtDataCurta, rotuloParcela } from "@/lib/relatorio";
import { contasCorrentes } from "@/lib/contas";
import { CONTA_CORRENTE } from "@/types/outliers";
import { cn } from "@/lib/utils";
import { NumeroQueConta } from "@/components/outliers/NumeroQueConta";

export interface MovimentoDoGrupoCelular {
  id: string;
  descricao: string;
  /** "na conta, dia 3", "no cartão <nome>" */
  onde: string;
  /** o nome do familiar, só quando a descrição não o traz */
  quem?: string;
  valor: number;
}

export interface FamiliaCelularProps {
  mi: number;
  /** "dez/26" */
  mesRotulo: string;
  contas: ContaFamiliar[];
  totalDevido: number;
  totalRecebido: number;
  grupoSemMovimento: boolean;
  pl: { sai: number; volta: number; liquido: number };
  horizonte: { entra: number; sai: number; liquido: number };
  totalMeses: number;
  saidas: MovimentoDoGrupoCelular[];
  entradas: MovimentoDoGrupoCelular[];
  exposicao: number;
  /** a exposição de cada mês, do selecionado em diante */
  curvaExposicao: number[];
  /** o rótulo do mês i da curva (i = 0 é o selecionado) */
  rotuloDaCurva: (i: number) => string;
  zeraEm: string | null;
  porPessoa: { label: string; valor: number }[];
  dicas: Dica[];
  aoRelatorio: (familiarId: string) => void;
}

export function FamiliaCelular(p: FamiliaCelularProps) {
  const { estado } = useOutliers();
  const [aberto, setAberto] = useState<string | null>(null);
  const falta = p.contas.reduce((s, c) => s + Math.max(saldoAbertoFamiliar(estado, p.mi, c.familiar.id), 0), 0);
  const corPorNome = new Map(familiaresDo(estado).map(f => [f.nome, corDoFamiliar(f.id)]));

  return (
    <div className="pb-2">
      <header className="flex items-center justify-between gap-3">
        <h1 className="text-[22px] font-semibold tracking-tight">Família</h1>
        <BotaoOlho />
      </header>

      {/* 1. a receber */}
      <section aria-label="A receber no mês" className="mt-5">
        <p className="txt-micro text-muted-foreground">A receber em {p.mesRotulo}</p>
        <p className="text-[40px] font-semibold leading-tight tracking-[-0.035em] nums"><Valor><NumeroQueConta valor={p.totalDevido} formatar={fmtBRLcent} /></Valor></p>
        {p.contas.length > 0 ? (
          <>
            <p className="txt-corpo text-muted-foreground">
              {falta > 0.005
                ? <>faltam <b className="font-semibold text-foreground nums"><Valor ordem={1}>{fmtBRLcent(falta)}</Valor></b> para fechar o mês</>
                : "mês fechado: todo mundo em dia"}
            </p>
            <BarraLava className="mt-3" altura="h-3.5" valor={p.totalRecebido} limite={p.totalDevido} />
            <dl className="mt-3 flex gap-8">
              <Dado rotulo="já chegou"><span className={p.totalRecebido > 0 ? "text-pos" : ""}><Valor ordem={1}>{fmtBRLcent(p.totalRecebido)}</Valor></span></Dado>
              <Dado rotulo="pessoas">{p.contas.length}</Dado>
            </dl>
          </>
        ) : (
          <p className="txt-corpo text-muted-foreground">
            ninguém tem itens neste mês. Marque um lançamento com o nome da pessoa e a conta dela aparece aqui.
          </p>
        )}
      </section>

      {/* 2. quem devolve */}
      {p.contas.length > 0 && (
        <Zona titulo="Quem devolve" extra={`${p.contas.length} no mês`}>
          <ul className="divide-y divide-border rounded-[20px] border border-border bg-card px-4">
            {p.contas.map(c => (
              <LinhaFamiliar key={c.familiar.id} conta={c} mi={p.mi} mesRotulo={p.mesRotulo}
                aberta={aberto === c.familiar.id}
                aoAbrir={() => setAberto(c.familiar.id)} aoFechar={() => setAberto(null)}
                aoRelatorio={() => p.aoRelatorio(c.familiar.id)} />
            ))}
          </ul>
        </Zona>
      )}

      {/* 3. o grupo */}
      {!p.grupoSemMovimento && <OGrupo {...p} />}

      {/* 4. exposição */}
      {!p.grupoSemMovimento && p.exposicao > 0 && (
        <Exposicao {...p} corDe={nome => corPorNome.get(nome) ?? "hsl(var(--warning))"} />
      )}

      {/* 5. quem faz parte */}
      <QuemFazParte />

      {p.dicas.length > 0 && <FaixaDeDicas dicas={p.dicas} />}
    </div>
  );
}

// ---------- 2. a linha do familiar ----------

const STATUS = {
  aberto: { texto: "em aberto", cls: "text-muted-foreground" },
  parcial: { texto: "parcial", cls: "text-warning-fg" },
  quitado: { texto: "quitado", cls: "text-pos" },
} as const;

function LinhaFamiliar({ conta, mi, mesRotulo, aberta, aoAbrir, aoFechar, aoRelatorio }: {
  conta: ContaFamiliar; mi: number; mesRotulo: string; aberta: boolean;
  aoAbrir: () => void; aoFechar: () => void; aoRelatorio: () => void;
}) {
  const { estado, removerRecebimento, definirContaDoRecebimento } = useOutliers();
  const [registrando, setRegistrando] = useState(false);
  const fid = conta.familiar.id;
  const nome = conta.familiar.nome;
  const cor = corDoFamiliar(fid);
  const status = statusFamiliar(estado, mi, fid);
  const recebido = totalRecebidoDoFamiliar(estado, mi, fid);
  const saldo = saldoAbertoFamiliar(estado, mi, fid);
  const divida = dividaDoFamiliar(estado, mi, fid);
  const dividaPorLinha = new Map(divida.itens.map(i => [i.linhaId, i]));
  const recebimentos = recebimentosDoFamiliar(estado, mi, fid);
  const contas = contasCorrentes(estado);
  const nomeDaConta = (id?: string) => contas.find(c => c.id === id)?.nome;
  const corDoCartao = (onde: string) => estado.cartoes.find(c => c.nome === onde)?.cor ?? "hsl(var(--primary))";
  const st = STATUS[status];

  return (
    <li>
      <button type="button" aria-haspopup="dialog" aria-label={`abrir a conta de ${nome}`}
        onClick={aoAbrir} className="pressionavel flex w-full items-start gap-3 py-3.5 text-left">
        <AvatarFamiliar nome={nome} cor={cor} tamanho={40} />
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-medium leading-snug [overflow-wrap:anywhere]">{nome}</span>
          <span className="mt-0.5 block txt-micro text-muted-foreground nums">
            <span className={st.cls}>{st.texto}</span> · {conta.itens.length} {conta.itens.length === 1 ? "item" : "itens"} · <Valor>{fmtBRLcent(conta.totalDevido)}</Valor>
          </span>
          <BarraLava className="mt-2" altura="h-1.5" tom="cor" cor={cor} valor={recebido} limite={conta.totalDevido} />
        </span>
        <span className="shrink-0 text-right">
          {saldo > 0.005 ? (
            <>
              <span className="block text-[15px] font-semibold nums"><Valor>{fmtBRLcent(saldo)}</Valor></span>
              <span className="block txt-micro text-muted-foreground">falta</span>
            </>
          ) : saldo < -0.005 ? (
            <>
              <span className="block text-[15px] font-semibold text-pos nums"><Valor>{fmtBRLcent(-saldo)}</Valor></span>
              <span className="block txt-micro text-muted-foreground">adiantado</span>
            </>
          ) : (
            <span className="block text-[15px] font-semibold text-pos">em dia</span>
          )}
        </span>
        <ChevronRight size={18} className="mt-0.5 shrink-0 text-muted-foreground" aria-hidden />
      </button>

      <FolhaDoItem aberta={aberta} aoFechar={aoFechar} titulo={nome} cor={cor}
        visual={<AvatarFamiliar nome={nome} cor={cor} tamanho={48} />}
        sub={<><span className={st.cls}>{st.texto}</span> · {conta.itens.length} {conta.itens.length === 1 ? "item" : "itens"} em {mesRotulo}</>}>
        <p className="txt-micro text-muted-foreground">devido no mês</p>
        <p className="text-[34px] font-semibold leading-tight tracking-[-0.035em] nums"><Valor><NumeroQueConta valor={conta.totalDevido} formatar={fmtBRLcent} /></Valor></p>
        <BarraLava className="mt-3" altura="h-3" tom="cor" cor={cor} valor={recebido} limite={conta.totalDevido} />
        <dl className="mt-4 grid grid-cols-2 gap-2">
          <Quadro rotulo="já chegou" cls={recebido > 0 ? "text-pos" : undefined}><Valor ordem={1}>{fmtBRLcent(recebido)}</Valor></Quadro>
          <Quadro rotulo={saldo < -0.005 ? "adiantado" : "falta"} cls={saldo > 0.005 ? "text-warning-fg" : "text-pos"}>
            <Valor ordem={2}>{fmtBRLcent(Math.abs(saldo))}</Valor>
          </Quadro>
        </dl>

        <div className="mt-5 space-y-4">
          <h3 className="eyebrow">O que forma o devido</h3>
          <ul aria-label={`Itens de ${nome} no mês`} className="space-y-3">
            {conta.itens.map(i => {
              const parcela = rotuloParcela(dividaPorLinha.get(i.linhaId)?.parcela ?? i.parcela);
              const total = dividaPorLinha.get(i.linhaId)?.total;
              const noCartao = i.onde !== CONTA_CORRENTE;
              return (
                <li key={i.linhaId} className="flex items-start gap-3">
                  {noCartao
                    ? <SeloComDisco nome={i.onde} tamanho={28} cor={corDoCartao(i.onde)} />
                    : <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-secondary text-muted-foreground"><Landmark size={14} aria-hidden /></span>}
                  <span className="min-w-0 flex-1">
                    <span className="block txt-corpo font-medium leading-snug [overflow-wrap:anywhere]">{i.descricao}</span>
                    <span className="block txt-micro text-muted-foreground nums">
                      {parcela && <b className="font-semibold text-foreground">{parcela}</b>}
                      {parcela && " · "}
                      {total != null && total !== i.valor && <><Valor ordem={1}>{fmtBRLcent(total)}</Valor> no total · </>}
                      {noCartao ? `no cartão ${i.onde}` : "na conta"}
                    </span>
                  </span>
                  <span className="shrink-0 txt-corpo font-semibold nums"><Valor>{fmtBRLcent(i.valor)}</Valor></span>
                </li>
              );
            })}
          </ul>

          {recebimentos.length > 0 && (
            <div className="rounded-2xl bg-secondary/60 px-3 py-2.5">
              <p className="txt-micro font-medium text-muted-foreground">Pix que chegaram</p>
              <ul className="mt-1 space-y-1">
                {recebimentos.map((r, idx) => (
                  <li key={`${r.data}-${r.valor}-${idx}`} className="flex flex-wrap items-center gap-2">
                    <Check size={14} className="shrink-0 text-pos" aria-hidden />
                    <span className="min-w-0 flex-1 txt-corpo nums">
                      <b className="font-semibold text-pos"><Valor>{fmtBRLcent(r.valor)}</Valor></b>
                      <span className="text-muted-foreground"> em {fmtDataCurta(r.data)}{nomeDaConta(r.conta) ? ` · ${nomeDaConta(r.conta)}` : ""}</span>
                    </span>
                    {contas.length > 0 && r.conta === undefined && (
                      <Select value="" onValueChange={v => definirContaDoRecebimento(mi, fid, idx, v)}>
                        <SelectTrigger aria-label={`apontar a conta do Pix de ${nome} em ${fmtDataCurta(r.data)}`}
                          className="h-8 w-[136px] shrink-0 bg-card txt-micro">
                          <SelectValue placeholder="apontar conta" />
                        </SelectTrigger>
                        <SelectContent>
                          {contas.map(c => <SelectItem key={c.id} value={c.id}>{c.nome}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    )}
                    <button type="button" onClick={() => removerRecebimento(mi, fid, idx)}
                      aria-label={`remover o recebimento de ${fmtBRLcent(r.valor)} de ${nome}`}
                      className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-muted-foreground">
                      <Trash2 size={14} aria-hidden />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {registrando ? (
            <div className="rounded-2xl border border-primary/25 bg-primary/5 px-3 py-3">
              <div className="flex items-center justify-between">
                <p className="txt-micro font-medium text-muted-foreground">Registrar Pix de {nome}</p>
                <button type="button" onClick={() => setRegistrando(false)} aria-label="fechar o registro de Pix"
                  className="grid h-8 w-8 place-items-center rounded-full text-muted-foreground"><X size={16} aria-hidden /></button>
              </div>
              <FormRecebimento mi={mi} familiarId={fid} familiarNome={nome} aoRegistrar={() => setRegistrando(false)} />
            </div>
          ) : (
            <div className="grid grid-cols-[1fr_auto] gap-2">
              <button type="button" onClick={() => setRegistrando(true)}
                className="flex h-11 items-center justify-center gap-2 rounded-full bg-primary text-[15px] font-semibold text-primary-foreground transition-transform active:scale-[0.97]">
                <Plus size={18} aria-hidden /> Registrar Pix
              </button>
              <button type="button" onClick={() => { aoFechar(); aoRelatorio(); }} aria-label={`gerar relatorio de ${nome}`}
                className="flex h-11 items-center gap-2 rounded-full border border-border bg-secondary px-4 text-[15px] font-medium transition-transform active:scale-[0.97]">
                <MessageCircle size={16} className="text-primary" aria-hidden /> Relatório
              </button>
            </div>
          )}

          {status === "quitado" && (
            <p className="flex items-center gap-1.5 txt-micro text-muted-foreground">
              <HandCoins size={14} className="shrink-0 text-pos" aria-hidden /> Mês em dia com {nome}. Tudo certo por aqui.
            </p>
          )}
        </div>
      </FolhaDoItem>
    </li>
  );
}

// ---------- 3. o grupo ----------

function OGrupo(p: FamiliaCelularProps) {
  const [lado, setLado] = useState<"sai" | "volta">("sai");
  const escala = Math.max(p.pl.sai, p.pl.volta, 1);
  const lista = lado === "sai" ? p.saidas : p.entradas;
  return (
    <Zona titulo="O grupo" extra={`resultado de ${p.mesRotulo}`}>
      <div className="rounded-[20px] border border-border bg-card p-4">
        <p className="txt-micro text-muted-foreground">líquido do mês</p>
        <p className={cn("text-[28px] font-semibold leading-tight tracking-[-0.03em] nums", p.pl.liquido >= 0 ? "text-pos" : "text-neg")}>
          <Valor><NumeroQueConta valor={p.pl.liquido} formatar={v => fmtBRLcent(v, true)} /></Valor>
        </p>
        <p className="txt-corpo text-muted-foreground">
          {p.pl.liquido >= 0 ? "o que volta cobre o que sai" : "saiu mais do que voltou; a devolução vem depois"}
        </p>
        <div className="mt-3 space-y-2.5">
          <LadoDoGrupo rotulo="volta" valor={p.pl.volta} escala={escala} cor="hsl(var(--positive))" />
          <LadoDoGrupo rotulo="sai" valor={p.pl.sai} escala={escala} cor="hsl(var(--nature-installment))" />
        </div>
        <p className="mt-3 border-t border-border pt-3 txt-corpo text-muted-foreground">
          nos {p.totalMeses} meses do plano:{" "}
          <b className={cn("font-semibold nums", p.horizonte.liquido >= 0 ? "text-pos" : "text-neg")}><Valor ordem={1}>{fmtBRLcent(p.horizonte.liquido, true)}</Valor></b>
        </p>
      </div>

      <div role="group" aria-label="Movimentos do grupo no mês" className="rounded-[20px] border border-border bg-card p-4">
        <Segmented<"sai" | "volta"> valor={lado} onChange={setLado} ariaLabel="Ver o que sai ou o que volta"
          opcoes={[{ valor: "sai", rotulo: `sai · ${p.saidas.length}` }, { valor: "volta", rotulo: `volta · ${p.entradas.length}` }]} />
        {lista.length === 0 ? (
          <p className="mt-3 txt-corpo text-muted-foreground">{lado === "sai" ? "Nada sai pelo grupo neste mês." : "Nada volta pelo grupo neste mês."}</p>
        ) : (
          <ul className="mt-2 divide-y divide-border">
            {lista.map(m => (
              <li key={m.id} className="flex items-start gap-3 py-2.5">
                <span className="min-w-0 flex-1">
                  <span className="block txt-corpo font-medium leading-snug [overflow-wrap:anywhere]">{m.descricao}</span>
                  <span className="block txt-micro text-muted-foreground nums">{m.quem ? `${m.quem} · ` : ""}{m.onde}</span>
                </span>
                <span className={cn("shrink-0 txt-corpo font-semibold nums", lado === "volta" && "text-pos")}>
                  <Valor>{fmtBRLcent(m.valor)}</Valor>
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Zona>
  );
}

function LadoDoGrupo({ rotulo, valor, escala, cor }: { rotulo: string; valor: number; escala: number; cor: string }) {
  return (
    <div className="grid grid-cols-[3rem_1fr_auto] items-center gap-3">
      <span className="txt-micro text-muted-foreground">{rotulo}</span>
      <BarraLava altura="h-2.5" tom="cor" cor={cor} semLimite valor={valor} limite={escala} />
      <span className="txt-corpo font-medium nums"><Valor ordem={1}>{fmtBRLcent(valor)}</Valor></span>
    </div>
  );
}

// ---------- 4. exposição ----------

function Exposicao(p: FamiliaCelularProps & { corDe: (nome: string) => string }) {
  const [tocado, setTocado] = useState<number | null>(null);
  const n = p.curvaExposicao.length;
  const marcas = n > 1 ? [0, Math.round((n - 1) / 3), Math.round((2 * (n - 1)) / 3), n - 1].map(i => ({ i, texto: p.rotuloDaCurva(i) })) : [];
  const maior = Math.max(...p.porPessoa.map(x => x.valor), 1);
  const manchete = tocado != null ? p.curvaExposicao[tocado] : p.exposicao;
  return (
    <Zona titulo="Exposição" extra={p.zeraEm ? `zera em ${p.zeraEm}` : undefined}>
      <div className="rounded-[20px] border border-border bg-card p-4" aria-live="polite">
        <p className="txt-micro text-muted-foreground">
          {tocado != null ? `ainda em aberto em ${p.rotuloDaCurva(tocado)}` : "ainda vai sair vinculado ao plano"}
        </p>
        <p className="text-[28px] font-semibold leading-tight tracking-[-0.03em] nums"><Valor><NumeroQueConta valor={manchete} formatar={fmtBRLcent} /></Valor></p>
        {n > 1 && (
          <CurvaDeLava className="-mx-4 mt-1" valores={p.curvaExposicao} inicio={0} marcasX={marcas} margem={16} altura={140}
            tocado={tocado} aoTocar={setTocado} rotulo="A exposição caindo mês a mês"
            textoDoPonto={i => `${p.rotuloDaCurva(i)}, ${fmtBRLcent(p.curvaExposicao[i])} em aberto`} />
        )}
        {p.porPessoa.length > 0 && (
          <ul aria-label="Quem deve o quê" className="mt-2 space-y-3 border-t border-border pt-3">
            {p.porPessoa.map(x => (
              <li key={x.label}>
                <div className="flex items-baseline justify-between gap-3 txt-corpo">
                  <span className="min-w-0 [overflow-wrap:anywhere]">{x.label}</span>
                  <span className="shrink-0 font-medium nums"><Valor ordem={1}>{fmtBRLcent(x.valor)}</Valor></span>
                </div>
                <BarraLava className="mt-1.5" altura="h-1.5" tom="cor" cor={p.corDe(x.label)} semLimite valor={x.valor} limite={maior} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </Zona>
  );
}

// ---------- 5. quem faz parte ----------

function QuemFazParte() {
  const { estado, upsertFamiliar, removerFamiliar } = useOutliers();
  const familiares = familiaresDo(estado);
  const [nome, setNome] = useState("");
  const adicionar = () => {
    const limpo = nome.trim();
    if (!limpo) return;
    upsertFamiliar({ id: idFamiliar(limpo), nome: limpo });
    setNome("");
  };
  return (
    <Zona titulo="Quem faz parte">
      <p className="txt-micro text-muted-foreground">cada gasto marcado com um nome vira conta a receber dele no mês</p>
      {familiares.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {familiares.map(f => (
            <li key={f.id} className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card py-1 pl-1 pr-1 txt-corpo font-medium">
              <AvatarFamiliar nome={f.nome} cor={corDoFamiliar(f.id)} tamanho={24} />
              {f.nome}
              <button type="button" aria-label={`remover familiar ${f.nome}`} onClick={() => removerFamiliar(f.id)}
                className="grid h-8 w-8 place-items-center rounded-full text-muted-foreground">
                <X size={14} aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex gap-2">
        <Input aria-label="nome do novo familiar" placeholder="nome do familiar" className="h-11 flex-1 rounded-full px-4"
          value={nome} onChange={e => setNome(e.target.value)}
          onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); adicionar(); } }} />
        <button type="button" onClick={adicionar} disabled={!nome.trim()}
          className="flex h-11 items-center gap-2 rounded-full border border-border bg-secondary px-4 text-[15px] font-medium disabled:opacity-40">
          <UserPlus size={16} aria-hidden /> Adicionar
        </button>
      </div>
    </Zona>
  );
}

// ---------- peças ----------

function Zona({ titulo, extra, children }: { titulo: string; extra?: string; children: ReactNode }) {
  return (
    <section aria-label={titulo} className="mt-8 space-y-3">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="eyebrow">{titulo}</h2>
        {extra && <span className="txt-micro text-muted-foreground nums">{extra}</span>}
      </div>
      {children}
    </section>
  );
}

function Quadro({ rotulo, cls, children }: { rotulo: string; cls?: string; children: ReactNode }) {
  return (
    <div className="min-w-0 rounded-2xl border border-border bg-card px-3 py-2.5">
      <dt className="txt-micro text-muted-foreground">{rotulo}</dt>
      <dd className={cn("text-[17px] font-semibold nums [overflow-wrap:anywhere]", cls)}>{children}</dd>
    </div>
  );
}

function Dado({ rotulo, children }: { rotulo: string; children: ReactNode }) {
  return (
    <div>
      <dt className="txt-micro text-muted-foreground">{rotulo}</dt>
      <dd className="text-[16px] font-semibold nums">{children}</dd>
    </div>
  );
}
