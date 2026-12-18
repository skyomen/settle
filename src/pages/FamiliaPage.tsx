// FAMÍLIA como P&L DO GRUPO (spec 28/07, item 14): o grupo Família não é pauta de
// alerta, é um consolidador com resultado. O que sai vinculado ao plano (parcelas das
// motos, seguros, compras deles nos cartões) menos o que volta (devoluções, acertos)
// dá o LÍQUIDO DO GRUPO, em destaque no mês e no horizonte inteiro.
//
// A exposição restante continua aqui, porque é informação de risco real, mas sem tom
// de bronca: o número manda, o texto acompanha.

import { ReactNode, useCallback, useMemo, useState } from "react";
import {
  ArrowDownLeft, ArrowUpRight, HandCoins, LucideIcon, Scale, ShieldAlert, TrendingDown,
  UserPlus, Users, Wallet, X,
} from "lucide-react";
import { useOutliers } from "@/contexts/OutliersContext";
import {
  /* CENTAVOS EM TODA A PÁGINA (pedido dele, 14/08): "coloque vírgula nos números mostrados
     em toda a página". A tela usava `fmtBRL`, que arredonda para o real inteiro, e isso é o
     certo em hero e chip do resto do app, onde o número é ordem de grandeza. Aqui não é: o
     que a Família responde é quanto cada familiar deve, e essa conta se acerta no Pix até o
     último centavo. Mesma régua da tabela-mãe de Lançamentos, pelo mesmo motivo. */
  catRepasses, exposicaoRestante, fmtBRLcent, mesLabel, mesLongo, offsetMesHoje,
} from "@/lib/outliers";
import { CONTA_CORRENTE, Linha } from "@/types/outliers";
import { agruparFixas, FixaAgrupada, VARIOS } from "@/lib/agrupar";
import {
  aReceberDoMes, familiaresDo, idFamiliar, linhasQueVoltamNoMes, plGrupoDoMes,
  totalRecebidoDoFamiliar,
} from "@/lib/familia";
import { montarRelatorio } from "@/lib/relatorio";
import { Badge, Bloco, EstadoVazio, IconChip, StatCard, TelaHeader } from "@/components/outliers/primitives";
import { AreaLine, HBars } from "@/components/outliers/charts";
import {
  AvatarFamiliar, corDoFamiliar, RecebimentosFamiliar,
} from "@/components/outliers/RecebimentosFamiliar";
import { RelatorioCobranca } from "@/components/outliers/RelatorioCobranca";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NumeroQueConta } from "@/components/outliers/NumeroQueConta";
import { cn } from "@/lib/utils";
import { useIsMobile } from "@/hooks/use-mobile";
import { FamiliaCelular } from "@/components/familia/FamiliaCelular";
import type { Dica } from "@/lib/outliers";

/** Onde o movimento acontece: a conta corrente com dia, ou o cartão em que foi comprado. */
function ondeDoGrupo(g: FixaAgrupada): string {
  if (g.onde === VARIOS) return "na conta e no cartão";
  if (g.onde !== CONTA_CORRENTE) return `no cartão ${g.onde}`;
  return g.dia ? `na conta, dia ${g.dia}` : "na conta, sem dia definido";
}

/**
 * Coluna de composição do P&L: um total no topo e a lista que o forma, já
 * consolidada por descrição (o SOMASE da planilha: a mesma parcela nas duas abas
 * aparece uma vez só, somada).
 */
function Composicao({ titulo, desc, Icone, cor, total, itens, familiarDe, vazio }: {
  titulo: string; desc: string; Icone: LucideIcon; cor: string;
  total: number; itens: FixaAgrupada[]; familiarDe: (id: string) => string | undefined; vazio: string;
}) {
  // sem self-start: as duas colunas do P&L esticam juntas (respiro do item 9)
  return (
    <Bloco titulo={titulo} desc={desc} Icone={Icone} corIcone={cor}>
      <div className="nums font-display text-[26px] font-semibold tracking-tight" style={{ color: cor }}>
        {fmtBRLcent(total)}
      </div>
      <ul className="mt-2 divide-y divide-border">
        {itens.map((g, i) => {
          const nome = familiarDe(g.id);
          return (
            <li key={g.id} className="animate-fade-in flex items-center justify-between gap-3 py-2.5"
              style={{ animationDelay: `${i * 30}ms` }}>
              <div className="flex min-w-0 items-center gap-2.5">
                <IconChip Icone={Icone} cor={cor} tamanho={28} />
                <div className="min-w-0">
                  <div className="truncate txt-corpo">{g.descricao}</div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5 txt-secundario text-muted-foreground">
                    {/* O NOME SÓ APARECE QUANDO ELE CONTA ALGO NOVO (achado do dono,
                        08/08: "redundância em etiqueta/repasse da família"). No plano dele
                        a descrição já carrega o nome do familiar, e a tela
                        inteira já é sobre o grupo: o chip dizia pela terceira vez o que a
                        linha e o título já diziam. Quando a descrição NÃO trouxer o nome,
                        ele volta, porque aí ele é a única pista de quem é aquele gasto.
                        Desde a frente E quem responde é o campo `familiar`, o eixo
                        explícito; a etiqueta que fazia esse papel foi aposentada. */}
                    {nome && !g.descricao.toLowerCase().includes(nome.toLowerCase()) && (
                      <span className="rounded-full px-1.5 py-0.5 surface-2">{nome}</span>
                    )}
                    <span className="nums">{ondeDoGrupo(g)}</span>
                  </div>
                </div>
              </div>
              <span className="nums shrink-0 txt-corpo font-semibold">{fmtBRLcent(g.valor)}</span>
            </li>
          );
        })}
        {itens.length === 0 && (
          <li>
            <EstadoVazio compacto Icone={Icone} titulo={vazio}
              dica="Quando um repasse aparecer no mês, ele entra nesta coluna sozinho." />
          </li>
        )}
      </ul>
    </Bloco>
  );
}

/** Stat-pill do topo da tela, no desenho da referência: rótulo em caixa alta e número em display. */
function PilulaResumo({ rotulo, valor, pos }: { rotulo: string; valor: ReactNode; pos?: boolean }) {
  return (
    <div className="rounded-xl border border-border/70 bg-card px-3 py-2">
      <div className="txt-micro font-medium uppercase tracking-[0.08em] text-muted-foreground">
        {rotulo}
      </div>
      <div className={cn("nums font-display text-[16px] font-semibold tracking-tight", pos && "text-pos")}>
        {valor}
      </div>
    </div>
  );
}

/** Pílula de composição do hero: rótulo e valor, sem juízo de valor. */
function ChipGrupo({ Icone, cor, rotulo, valor }: {
  Icone: LucideIcon; cor: string; rotulo: string; valor: ReactNode;
}) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 hairline item-hover"
      style={{ background: "hsl(var(--secondary) / .5)" }}>
      <Icone size={13} style={{ color: cor }} aria-hidden />
      <span className="txt-corpo text-muted-foreground">{rotulo}</span>
      <span className="nums txt-corpo font-semibold">{valor}</span>
    </span>
  );
}

/**
 * Cadastro leve de familiares: quem faz parte do combinado. Adicionar cria o id
 * estável a partir do nome; remover solta as linhas marcadas (o contexto cuida disso).
 */
function CadastroFamiliares() {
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
    <Bloco titulo="Quem faz parte" Icone={Users} corIcone="hsl(var(--primary))"
      desc="as pessoas do combinado: cada gasto marcado com um nome vira conta a receber dele no mês">
      <div className="flex flex-wrap items-center gap-2">
        {familiares.map(f => (
          <span key={f.id}
            className="inline-flex items-center gap-1.5 rounded-full py-1 pl-1 pr-2 txt-corpo font-medium hairline item-hover surface-2">
            <AvatarFamiliar nome={f.nome} cor={corDoFamiliar(f.id)} tamanho={20} />
            {f.nome}
            <button type="button" aria-label={`remover familiar ${f.nome}`}
              className="rounded-full p-0.5 text-muted-foreground transition-colors hover:text-destructive"
              onClick={() => removerFamiliar(f.id)}>
              <X size={12} aria-hidden />
            </button>
          </span>
        ))}
        {familiares.length === 0 && (
          <span className="txt-corpo text-muted-foreground">
            Ninguém cadastrado ainda. Comece por quem devolve com frequência.
          </span>
        )}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Input id="novo-familiar-nome" aria-label="nome do novo familiar"
          placeholder="nome do familiar" className="h-9 w-[190px]"
          value={nome} onChange={(e) => setNome(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); adicionar(); } }} />
        <Button size="sm" className="h-9" disabled={!nome.trim()} onClick={adicionar}>
          <UserPlus aria-hidden /> Adicionar
        </Button>
      </div>
    </Bloco>
  );
}

export default function FamiliaPage() {
  const { estado, mesSel } = useOutliers();
  const [relatorioDe, setRelatorioDe] = useState<string | null>(null);

  const contas = useMemo(() => aReceberDoMes(estado, mesSel), [estado, mesSel]);
  const dadosRelatorio = useMemo(
    () => (relatorioDe ? montarRelatorio(estado, mesSel, relatorioDe) : null),
    [estado, mesSel, relatorioDe],
  );

  const exposicao = useMemo(() => exposicaoRestante(estado, mesSel), [estado, mesSel]);

  // O P&L do grupo vem do MOTOR (plGrupoDoMes, RF-A): repasses que saem e voltam
  // MAIS o ganho DIRETO (entrada com familiar fora de Repasses, como uma venda a ele).
  // Positivo = o grupo devolveu mais do que consumiu no período.
  const pl = useMemo(() => plGrupoDoMes(estado, mesSel), [estado, mesSel]);
  const liquidoMes = pl.liquido;
  const foraDoZero = Math.abs(liquidoMes) > 500;
  const cobertura = pl.sai > 0 ? Math.round((pl.volta / pl.sai) * 100) : 100;
  // mês que ainda não chegou não "está" fora do zero: ele está PREVISTO assim.
  const futuro = mesSel > offsetMesHoje(estado);

  const horizonte = useMemo(() => {
    let entra = 0, sai = 0;
    for (let mi = 0; mi < estado.config.totalMeses; mi++) {
      const m = plGrupoDoMes(estado, mi);
      entra += m.volta;
      sai += m.sai;
    }
    return { entra, sai, liquido: entra - sai };
  }, [estado]);

  const doGrupo = useMemo(
    () => estado.linhas.filter(l => l.categoria === catRepasses(estado) && (l.valores[mesSel] ?? 0) !== 0),
    [estado, mesSel],
  );
  // O QUE VOLTA (spec 31/07): a lista sai do MESMO lugar que o total, o
  // `linhasQueVoltamNoMes`. Antes a coluna mostrava só devolução cadastrada à mão, e
  // quem apagou as linhas de "Acerto cartões" via um total de milhares com um item só.
  const voltando = useMemo(() => linhasQueVoltamNoMes(estado, mesSel), [estado, mesSel]);
  const consolidar = useCallback((linhas: Linha[]) => {
    const porDia = (a: Linha, b: Linha) => (a.dia ?? 99) - (b.dia ?? 99);
    return agruparFixas([...linhas].sort(porDia), mesSel);
  }, [mesSel]);
  const saidas = useMemo(
    () => consolidar(doGrupo.filter(l => l.tipo === "Saida")),
    [consolidar, doGrupo],
  );
  const entradas = useMemo(() => consolidar(voltando), [consolidar, voltando]);
  // o espelho aparece nas DUAS colunas (sai no nome do plano, volta como dívida deles),
  // então contá-lo duas vezes inflaria o "N movimentos no mês": conta cada um uma vez.
  const movimentos = useMemo(
    () => new Set([...saidas, ...entradas].map(f => f.id)).size,
    [saidas, entradas],
  );
  // o familiar some no agrupamento por descrição: recupera o nome pela primeira
  // linha de cada grupo, via campo explícito (a etiqueta que fazia isso aposentou)
  const nomePorFamiliar = useMemo(
    () => new Map(familiaresDo(estado).map(f => [f.id, f.nome])),
    [estado],
  );
  const familiarDe = (id: string) => {
    const fam = estado.linhas.find(l => l.id === id)?.familiar;
    return fam ? nomePorFamiliar.get(fam) : undefined;
  };

  // curva da exposição caindo, calculada decrementalmente (exp[i+1] = exp[i] − saídas de i).
  const curvaExposicao = useMemo(() => {
    const { totalMeses } = estado.config;
    const saidaPorMes: number[] = Array.from({ length: totalMeses }, () => 0);
    for (const l of estado.linhas) {
      if (l.categoria !== catRepasses(estado) || l.tipo !== "Saida") continue;
      for (const [k, v] of Object.entries(l.valores)) {
        const mi = Number(k);
        if (mi >= 0 && mi < totalMeses) saidaPorMes[mi] += v;
      }
    }
    const serie: number[] = [];
    let acumulado = exposicaoRestante(estado, mesSel);
    for (let mi = mesSel; mi < totalMeses; mi++) {
      serie.push(acumulado);
      acumulado -= saidaPorMes[mi];
      if (acumulado < 0) acumulado = 0;
    }
    return serie;
  }, [estado, mesSel]);

  const zeraEm = useMemo(() => {
    const idx = curvaExposicao.findIndex(v => v <= 0.5);
    return idx >= 0 ? mesSel + idx : null;
  }, [curvaExposicao, mesSel]);

  // exposição restante por pessoa: quem deve o quê daqui pra frente. A pessoa é o
  // campo `familiar` (o eixo explícito); linha de repasse sem familiar cai na própria
  // descrição, que era o mesmo fallback do tempo da etiqueta.
  const porPessoa = useMemo(() => {
    const mapa: Record<string, number> = Object.create(null);
    for (const l of estado.linhas) {
      if (l.categoria !== catRepasses(estado) || l.tipo !== "Saida") continue;
      const chave = (l.familiar && nomePorFamiliar.get(l.familiar)) || l.descricao;
      for (const [k, v] of Object.entries(l.valores)) if (Number(k) >= mesSel) mapa[chave] = (mapa[chave] ?? 0) + v;
    }
    return Object.entries(mapa)
      .map(([label, valor]) => ({ label, valor }))
      .sort((a, b) => b.valor - a.valor);
  }, [estado, mesSel, nomePorFamiliar]);

  // no futuro o badge também fala de previsão: nada "está" fora do zero antes da hora
  const rotuloBadge = futuro
    ? (foraDoZero ? "Previsto fora do zero" : "Previsto equilibrado")
    : (foraDoZero ? "Desequilibrado" : "Equilibrado");

  // sem nenhum repasse no horizonte inteiro, o P&L não tem o que consolidar: melhor
  // um convite simpático do que um hero de zeros com gráfico vazio.
  const grupoSemMovimento = horizonte.entra === 0 && horizonte.sai === 0
    && doGrupo.length === 0 && voltando.length === 0;

  const totalDevidoMes = contas.reduce((s, c) => s + c.totalDevido, 0);
  const totalRecebidoMes = contas.reduce(
    (s, c) => s + totalRecebidoDoFamiliar(estado, mesSel, c.familiar.id), 0,
  );

  // ---- o celular (Fase 1b, 12/12): a mesma conta, desenhada em FamiliaCelular ----
  const celular = useIsMobile();
  if (celular) {
    const paraCelular = (g: FixaAgrupada) => {
      const nome = familiarDe(g.id);
      return {
        id: g.id, descricao: g.descricao, onde: ondeDoGrupo(g), valor: g.valor,
        // o nome só quando a descrição não o traz (achado de 08/08, o mesmo do computador)
        quem: nome && !g.descricao.toLowerCase().includes(nome.toLowerCase()) ? nome : undefined,
      };
    };
    const dicas: Dica[] = foraDoZero ? [{
      id: "fora-do-zero", tone: liquidoMes >= 0 ? "info" : "atencao",
      texto: liquidoMes >= 0
        ? `${futuro ? "O grupo deve voltar" : "O grupo voltou"} ${fmtBRLcent(liquidoMes)} a mais do que saiu em ${mesLabel(estado, mesSel)}`
        : `${futuro ? "Devem sair" : "Saíram"} ${fmtBRLcent(-liquidoMes)} a mais do que voltou em ${mesLabel(estado, mesSel)}`,
      detalhe: liquidoMes >= 0
        ? "é dinheiro que entra no caixa do plano; vale conferir se algum acerto entrou adiantado"
        : "a devolução vem nos próximos meses; o relatório de cada familiar mostra o que falta",
    }] : [];
    return (
      <>
        <FamiliaCelular
          mi={mesSel} mesRotulo={mesLabel(estado, mesSel)} contas={contas}
          totalDevido={totalDevidoMes} totalRecebido={totalRecebidoMes}
          grupoSemMovimento={grupoSemMovimento} pl={pl} horizonte={horizonte}
          totalMeses={estado.config.totalMeses}
          saidas={saidas.map(paraCelular)} entradas={entradas.map(paraCelular)}
          exposicao={exposicao} curvaExposicao={curvaExposicao}
          rotuloDaCurva={i => mesLabel(estado, mesSel + i)}
          zeraEm={zeraEm != null ? mesLabel(estado, zeraEm) : null}
          porPessoa={porPessoa} dicas={dicas} aoRelatorio={setRelatorioDe}
        />
        {dadosRelatorio && (
          <RelatorioCobranca aberto dados={dadosRelatorio} aoFechar={() => setRelatorioDe(null)}
            cobranca={estado.config.cobranca} />
        )}
      </>
    );
  }

  return (
    <div className="space-y-4">
      <div>
        <p className="eyebrow mb-1">Acompanhar</p>
        <TelaHeader
          titulo="Família"
          sub="o grupo Família como um P&L: o que sai vinculado ao plano, o que volta e o líquido do grupo"
          acao={contas.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              <PilulaResumo rotulo="a receber no mês"
                valor={<NumeroQueConta valor={totalDevidoMes} formatar={fmtBRLcent} />} />
              <PilulaResumo rotulo="já recebido"
                valor={<NumeroQueConta valor={totalRecebidoMes} formatar={fmtBRLcent} />}
                pos={totalRecebidoMes > 0} />
            </div>
          ) : undefined}
        />
      </div>

      {/* SEÇÃO 1: contas a receber por familiar no mês selecionado. O propósito é
          acompanhar cada Pix até quitar, nunca cobrar: o tom é o do combinado. */}
      <div className="flex flex-wrap items-center gap-2.5">
        <IconChip Icone={HandCoins} cor="hsl(var(--success))" tamanho={30} />
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-[17px] font-semibold tracking-tight">
            Contas a receber em {mesLongo(estado, mesSel)}
          </h2>
          <p className="txt-corpo text-muted-foreground">
            o que cada familiar devolve no mês e os Pix que já chegaram
          </p>
        </div>
      </div>

      {contas.length > 0 ? (
        // items-start: cartão com menos itens não estica atrás do vizinho deixando
        // um vão morto entre o formulário de Pix e o rodapé; ultrawide ganha a 3ª
        // coluna (item 1) em vez de esticar card
        <div className="grid items-start gap-4 md:grid-cols-2 2xl:grid-cols-3">
          {contas.map(c => (
            <RecebimentosFamiliar key={c.familiar.id} conta={c} mi={mesSel}
              aoGerarRelatorio={setRelatorioDe} />
          ))}
        </div>
      ) : (
        <div className="rounded-2xl bg-card p-4 hairline md:p-5">
          <EstadoVazio Icone={HandCoins}
            titulo="Nenhum familiar tem itens neste mês"
            dica="Marque um lançamento com o nome da pessoa e a conta dela aparece aqui sozinha, com os Pix acompanhados até quitar." />
        </div>
      )}

      <CadastroFamiliares />

      {dadosRelatorio && (
        <RelatorioCobranca aberto dados={dadosRelatorio} aoFechar={() => setRelatorioDe(null)}
          cobranca={estado.config.cobranca} />
      )}

      {/* SEÇÃO 2: o P&L consolidado do grupo, para acompanhar sem alarme. O header
          repete a gramática da seção 1 (icon-chip + título + desc), um ritmo só. */}
      <div className="flex flex-wrap items-center gap-2.5 pt-3">
        <IconChip Icone={Users} cor="hsl(var(--primary))" tamanho={30} />
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-[17px] font-semibold tracking-tight">O grupo como P&L</h2>
          <p className="txt-corpo text-muted-foreground">
            o resultado consolidado: o que sai vinculado ao plano, o que volta e o líquido
          </p>
        </div>
        <Badge tone={foraDoZero ? "desequilibrado" : "equilibrado"}>{rotuloBadge}</Badge>
      </div>

      {grupoSemMovimento ? (
        <div className="rounded-2xl bg-card p-4 hairline md:p-5">
          <EstadoVazio Icone={Scale}
            titulo="O grupo ainda não tem movimentos no plano"
            dica={`Marque um lançamento na categoria ${catRepasses(estado)} e o consolidado se monta aqui sozinho: o que sai, o que volta e o líquido.`} />
        </div>
      ) : (
        <>
      <div className="grid items-stretch gap-4 lg:grid-cols-[1.4fr_1fr]">
        <div className="rounded-2xl bg-card p-5 hairline card-hover-glow">
          <div className="flex items-center gap-2.5">
            <IconChip Icone={Scale} cor="hsl(var(--primary))" tamanho={30} />
            <div className="txt-corpo text-muted-foreground">
              Líquido do grupo em {mesLongo(estado, mesSel)}
            </div>
          </div>

          {/* o herói desta tela também conta (revisão de 10/08): ele estava cru aqui
              enquanto os StatCards ao lado já contavam. O formatador vai inline, com o
              sinal que a peça sempre teve, porque a contagem nunca inventa formato. */}
          <div className={cn("nums mt-1 font-display text-5xl font-bold tracking-tight md:text-6xl",
            liquidoMes >= 0 ? "text-pos" : "text-neg")}>
            <NumeroQueConta valor={liquidoMes} formatar={v => fmtBRLcent(v, true)} />
          </div>
          <div className="mt-0.5 txt-corpo text-muted-foreground">
            {liquidoMes >= 0
              ? "o que volta cobre o que sai: o grupo fecha o mês a saldo positivo"
              : "há mais valores adiantados mais do que recebem de volta neste mês, e a devolução vem depois"}
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <ChipGrupo Icone={ArrowDownLeft} cor="hsl(var(--success))" rotulo="volta"
              valor={fmtBRLcent(pl.volta)} />
            <ChipGrupo Icone={ArrowUpRight} cor="hsl(var(--destructive))" rotulo="sai"
              valor={fmtBRLcent(pl.sai)} />
            <span className="nums txt-secundario text-muted-foreground">
              ({movimentos} {movimentos === 1 ? "movimento" : "movimentos"} no mês)
            </span>
          </div>

          {/* quanto do que sai já foi coberto pelo que voltou: a leitura de cobertura
              do mês, sem alarme, com o teto em 100%. */}
          <div className="mt-4">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 txt-secundario text-muted-foreground">
              <span className="nums">
                {pl.sai > 0
                  ? `o que volta cobre ${cobertura}% do que sai neste mês`
                  : "nada saiu pelo grupo neste mês: tudo que entrou é líquido"}
              </span>
              <span className="nums">exposição de {fmtBRLcent(exposicao)} ainda em aberto</span>
            </div>
            <div className="mt-1.5 h-2 rounded-full surface-2" role="presentation">
              <div className="h-full rounded-full transition-[width] duration-500"
                style={{
                  width: `${Math.min(cobertura, 100)}%`,
                  background: cobertura >= 100 ? "hsl(var(--success))" : "hsl(var(--primary))",
                }} />
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-4">
          <StatCard
            rotulo="Líquido do grupo no horizonte"
            valor={<NumeroQueConta valor={horizonte.liquido} formatar={v => fmtBRLcent(v, true)} />}
            tone={horizonte.liquido >= 0 ? "pos" : "neg"}
            Icone={Wallet}
            corIcone="hsl(var(--primary))"
            sub={<>
              <span className="nums">{fmtBRLcent(horizonte.entra)}</span> voltando contra{" "}
              <span className="nums">{fmtBRLcent(horizonte.sai)}</span> saindo, nos {estado.config.totalMeses} meses do plano
            </>}
          />
          <StatCard
            rotulo="Exposição restante"
            valor={<NumeroQueConta valor={exposicao} formatar={fmtBRLcent} />}
            tone={exposicao > 0 ? "warn" : "pos"}
            Icone={ShieldAlert}
            corIcone="hsl(var(--warning))"
            sub={zeraEm != null
              ? `o que ainda vai sair vinculado ao plano, zerando em ${mesLabel(estado, zeraEm)}`
              : "o que ainda vai sair vinculado ao plano daqui pra frente"}
          />
        </div>
      </div>

      {/* respiro do P&L (item 9): gap único e alturas alinhadas (items-stretch) */}
      <div className="grid items-stretch gap-4 lg:grid-cols-2">
        <Composicao
          titulo={`O que sai em ${mesLongo(estado, mesSel)}`}
          desc="parcelas, seguros e as compras deles nos cartões: os repasses que saem vinculado ao plano"
          Icone={ArrowUpRight}
          cor="hsl(var(--destructive))"
          total={pl.sai}
          itens={saidas}
          familiarDe={familiarDe}
          vazio="Nada sai pelo grupo neste mês."
        />
        <Composicao
          titulo={`O que volta em ${mesLongo(estado, mesSel)}`}
          desc="o que eles devem no mês: as compras deles que voltam, os acertos e os ganhos diretos"
          Icone={ArrowDownLeft}
          cor="hsl(var(--success))"
          total={pl.volta}
          itens={entradas}
          familiarDe={familiarDe}
          vazio="Nada volta pelo grupo neste mês."
        />
      </div>

      <div className="grid items-stretch gap-4 lg:grid-cols-[1.4fr_1fr]">
        <Bloco
          titulo="A exposição caindo mês a mês"
          Icone={TrendingDown}
          corIcone="hsl(var(--warning))"
          desc={zeraEm != null
            ? `mantendo o combinado, zera em ${mesLabel(estado, zeraEm)}`
            : "soma do que ainda vai sair vinculado ao plano, a partir do mês selecionado"}
        >
          <AreaLine
            valores={curvaExposicao}
            labelX={(i) => mesLabel(estado, mesSel + i)}
            altura={240}
            cor="hsl(var(--warning))"
            rotuloValor="exposição restante"
            formatar={fmtBRLcent}
          />
        </Bloco>

        <Bloco titulo="Quem deve o quê" desc="exposição restante por pessoa, do mês selecionado em diante"
          Icone={Users} corIcone="hsl(var(--warning))">
          <HBars itens={porPessoa.map(p => ({ ...p, cor: "hsl(var(--warning))" }))}
            formatar={fmtBRLcent}
            vazio="Ninguém está devendo daqui pra frente. Combinado em dia." />
        </Bloco>
      </div>
        </>
      )}
    </div>
  );
}
