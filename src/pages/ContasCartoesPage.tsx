// Cartões & Faturas: cartão físico por marca, KPIs do mês, gantt dos ciclos (fecha ao vence)
// e editor de ciclo/limite. Os números vêm inteiros do motor (resumoMes/parcelamentos).
//
// Pele RV-F4A, 1:1 com a referência: eyebrow "Acompanhar", tile físico com faixa da
// marca + banho gradiente na face, monograma, "•••• vence dd", fatura em display e
// "Paguei" em gradient da marca. TODAS as features ficam: ordenação persistida
// (Valor · A a Z · Minha ordem) com drag, lápis do ciclo, aviso de cadastro
// incompleto, TickFalante no Paguei e a conciliação de avulsas dele.
//
// "PAGUEI" CONCLUI, NÃO PULA (spec 30/07, item 4). O card mostra sempre a fatura do
// mês que está na régua. Pagar não troca o ciclo exibido: o card entra em estado
// CONCLUÍDO ali mesmo (placa apagada, selo mint "paga em dd/mm" e o valor realmente
// pago). Quem quer ver a próxima fatura anda na régua, que é o gesto natural.

import { useEffect, useMemo, useState } from "react";
import {
  Check, ChevronDown, ChevronUp, CreditCard, GripVertical, Landmark, Layers, Pencil, Plus, TrendingUp, Wallet,
} from "lucide-react";
import { useOutliers } from "@/contexts/OutliersContext";
import { useAbrirRecorte } from "@/hooks/useAbrirRecorte";
import { Cartao, Conta, EstadoOutliers, Tick } from "@/types/outliers";
import {
  dataCurta, diasNoMes, fmtBRLcent, fmtCompact, mesIndexHoje, mesLabel, mesLongo, parcelamentos,
} from "@/lib/outliers";
import {
  chaveFatura, execucaoDoMes, faturaPrevista, FaturaAtrasada, faturasAtrasadas,
} from "@/lib/fechamento";
import { avulsasCartaoNoMes } from "@/lib/avulsas";
import { contasCorrentes } from "@/lib/contas";
import { diaEfetivoNoMes, mesAlvoParaGastoEmCartao, mesDoFechamentoDaFatura } from "@/lib/ciclo";
import { alterarCadastroCartao } from "@/lib/pagamentosFatura";
import { faturasPagasAfetadasNaAlteracao, type FaturaPagaAfetada } from "@/lib/protecaoFaturaPaga";
import ConfirmacaoFaturaPaga from "@/components/outliers/ConfirmacaoFaturaPaga";
import {
  hexDaCor, LUM_TINTA_ESCURA, luminanciaRelativa, razaoDeContraste, TINTAS_BANCO,
} from "@/lib/coresBancos";
import { toast } from "@/components/ui/sonner";
import { TelaHeader, Bloco, EstadoVazio, StatCard, IconChip, Badge, Segmented } from "@/components/outliers/primitives";
import { ChipMesFechado } from "@/components/outliers/fechamentoUI";
import InputMoeda from "@/components/outliers/InputMoeda";
import {
  corDaMarca, marcaDoCartao, MARCAS_COM_LOGO, SeloBanco,
} from "@/components/outliers/logosBancos";
import { SeletorDeMarca } from "@/components/outliers/SeletorDeMarca";
import { EIXO } from "@/components/outliers/axis";
import { TooltipGrafico, useTooltipGrafico } from "@/components/outliers/TooltipGrafico";
import { DialogoFatura } from "@/components/outliers/TickFalante";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { DialogoDaCasa } from "@/components/outliers/DialogoDaCasa";
import { NumeroQueConta } from "@/components/outliers/NumeroQueConta";
import { cn } from "@/lib/utils";
import { useIsMobile } from "@/hooks/use-mobile";
import { CartoesCelular, type ItemCartao } from "@/components/cartoes/CartoesCelular";
import { faturaFechadaDoBanco, instrumentoManual } from "@/lib/doBanco";
import { SeloManual } from "@/components/outliers/SeloManual";

/* A PALETA SAIU DAQUI (12/08). Ela era a lista de cores que o dono escolhia à mão, e
   virou consequência da MARCA escolhida: `MARCAS_COM_LOGO` em `logosBancos.tsx` é quem
   diz qual banco tem logo e qual cor ele veste, num lugar só. Duas listas para o mesmo
   assunto já divergiam: esta tinha "Porto" e "Neutro", a das logos tem "Porto Seguro",
   "XP" e "Avenue". */

/**
 * TINTA DO SELO E DO RÓTULO SOBRE A COR DA MARCA
 *
 * Antes isto era uma lista de exceções escrita na mão ("se for MLivre, tinta escura; senão,
 * branco"), e a lista estava errada: branco sobre o laranja do Itaú dá 2,42:1, sobre o ciano
 * do Neon 2,37:1 e sobre o laranja da Amazon 2,03:1, tudo abaixo do mínimo de 3:1 que a WCAG
 * 1.4.11 pede para elemento gráfico. E errava nos DOIS temas, porque o disco é a cor da marca,
 * que não muda com o tema.
 *
 * Agora quem decide é a LUMINÂNCIA do fundo daquele cartão: mede-se o contraste do branco
 * contra a cor da marca e, se ele não alcança 3:1, o selo cai para a tinta escura. Marca nova
 * entra sozinha, sem ninguém lembrar de atualizar lista nenhuma.
 */

/** mínimo da WCAG 1.4.11 para elemento gráfico não textual */
const MIN_CONTRASTE_GRAFICO = 3;

/**
 * MARGEM, e ela não é frescura.
 *
 * A conta de contraste usa a cor CHAPADA da marca, mas a tela pinta outra coisa: o selo mora
 * sobre um banho gradiente da própria marca, e o glifo tem antialias. Medindo pixel de verdade
 * no navegador, o monograma do Itaú entregava 2,42:1 onde a conta chapada prometia 3,05:1;
 * traço fino é onde o antialias come mais. Já o Nubank, que é path cheio, entregou 7,21:1 para
 * 7,21:1 prometido: desenho sólido não perde quase nada.
 *
 * Então pedimos 3,6:1 no papel para garantir os 3:1 na tela. Quem passa raspando não passa.
 */
const MARGEM_ANTIALIAS = 1.2;
const ALVO_CONTRASTE = MIN_CONTRASTE_GRAFICO * MARGEM_ANTIALIAS;

const BRANCO = "hsl(0 0% 100%)";
const TINTA_ESCURA = "hsl(var(--tinta-escura))";

// O espelho `TINTAS_BANCO` dos tokens `--bank-*`, a medição WCAG (`luminanciaRelativa`,
// `razaoDeContraste`) e o leitor `hexDaCor` nasceram AQUI e mudaram para
// `lib/coresBancos` quando o export Excel v2 também precisou da cor como valor
// (o Excel não resolve `var()`). A régua de TELA continua nesta página: o alvo com
// margem de antialias e a escolha da tinta em tokens hsl são semântica do selo, não
// da cor em si.

/**
 * A tinta que enxerga em cima da cor daquele cartão. Branco enquanto ele alcançar a régua,
 * porque é o visual da casa; abaixo disso, a tinta escura, que é token fixo nos dois temas.
 */
function corDoTextoNaBarra(cor: string): string {
  const hex = hexDaCor(cor);
  if (!hex) return BRANCO;
  const fundo = luminanciaRelativa(hex);
  const comBranco = razaoDeContraste(fundo, 1);
  if (comBranco >= 4.5) return BRANCO;
  return razaoDeContraste(fundo, LUM_TINTA_ESCURA) >= 4.5 ? TINTA_ESCURA : "hsl(0 0% 0%)";
}

/**
 * Porta única para o teste medir a régua desta página, em vez de reescrever a conta lá e
 * arriscar que as duas versões discordem. Sai como um objeto só de propósito: cada export
 * solto num arquivo de componente vira aviso de fast refresh.
 */
export const reguaDeContraste = {
  TINTAS_BANCO,
  ALVO_CONTRASTE,
  MIN_CONTRASTE_GRAFICO,
  LUM_TINTA_ESCURA,
  BRANCO,
  TINTA_ESCURA,
  luminanciaRelativa,
  razaoDeContraste,
  corDoTextoNaBarra,
};

/** Faixa de utilização do limite: verde < 50%, âmbar < 80%, vermelho acima. */
export function corDaFaixa(pct: number): string {
  if (pct < 0.5) return "hsl(var(--success))";
  if (pct < 0.8) return "hsl(var(--warning))";
  return "hsl(var(--destructive))";
}

const doisDigitos = (n: number) => String(n).padStart(2, "0");

/**
 * O aviso de atraso escrito: nomeia o MÊS da dívida, nunca o valor. Trazer o número
 * para cá voltaria a misturar dois meses no mesmo card, que é justamente o que o
 * "Paguei conclui" veio desfazer.
 */
function textoAtraso(estado: EstadoOutliers, a: FaturaAtrasada): string {
  return a.quantas === 1
    ? `fatura de ${mesLabel(estado, a.mi)} em aberto`
    : `${a.quantas} faturas em aberto desde ${mesLabel(estado, a.mi)}`;
}

// ---------- de qual conta corrente sai a fatura (spec 01/08, item 2) ----------

/** O valor do seletor enquanto o cartão não declara de onde sai a fatura. */
const SEM_CONTA = "__sem_conta__";

/**
 * A conta declarada NO CARTÃO, e só quando ela ainda existe no cadastro.
 *
 * Conta apagada não vira escolha fantasma no seletor: sem esta peneira, o campo abriria
 * em branco e ninguém saberia se aquilo era "nunca declarei" ou "apontava para a conta
 * que sumiu". As duas coisas passam a ser a mesma, e é a verdadeira: falta declarar.
 */
function contaValidaDoCartao(cartao: Cartao, contas: Conta[]): string {
  return contas.some(c => c.id === cartao.conta) ? (cartao.conta as string) : SEM_CONTA;
}

/**
 * DE QUAL CONTA SAI A FATURA DESTE CARTÃO.
 *
 * "De quem é este gasto" era opinião e foi por isso que o campo `dono` não distinguia
 * nada. Aqui a pergunta é outra e tem UMA resposta certa: o débito da fatura aparece no
 * extrato de uma conta só, e ele confere. São nove escolhas factuais, feitas uma vez, e
 * cada linha lançada no cartão herda a conta dele sem ninguém precisar tocar na linha.
 *
 * "Ainda não declarada" é opção de primeira classe, e não um estado de erro: enquanto
 * ela estiver marcada, as linhas do cartão ficam no grupo "não classificado" do saldo,
 * à mostra, que é melhor do que o app escolher um banco por ele.
 */
function SeletorDaConta({ valor, contas, rotulo, aoEscolher }: {
  /** o id da conta declarada, ou `SEM_CONTA` */
  valor: string;
  contas: Conta[];
  rotulo: string;
  aoEscolher: (contaId?: string) => void;
}) {
  return (
    <Select value={valor} onValueChange={v => aoEscolher(v === SEM_CONTA ? undefined : v)}>
      <SelectTrigger aria-label={rotulo} className="h-8 w-full txt-corpo sm:w-[220px]">
        <SelectValue />
      </SelectTrigger>
      <SelectContent className="max-h-[280px]">
        <SelectItem value={SEM_CONTA}>Ainda não declarada</SelectItem>
        {contas.map(c => <SelectItem key={c.id} value={c.id}>{c.nome}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}

// ---------- ordenação da grade de cartões (só ela; listas e gantt seguem sua própria ordem) ----------

type OrdemModo = "valor" | "az" | "minha";

const CHAVE_MODO = "outliers-ordem-modo";
const CHAVE_ORDEM = "outliers-ordem-cartoes";

const OPCOES_ORDEM: { valor: OrdemModo; rotulo: string }[] = [
  { valor: "valor", rotulo: "Valor" },
  { valor: "az", rotulo: "A a Z" },
  { valor: "minha", rotulo: "Minha ordem" },
];

function leuModo(): OrdemModo {
  try {
    const v = localStorage.getItem(CHAVE_MODO);
    return v === "az" || v === "minha" ? v : "valor";
  } catch {
    return "valor";
  }
}

function leuOrdem(): string[] {
  try {
    const cru = JSON.parse(localStorage.getItem(CHAVE_ORDEM) ?? "[]");
    return Array.isArray(cru) ? cru.filter((n): n is string => typeof n === "string") : [];
  } catch {
    return [];
  }
}

/**
 * Aplica a ordem salva por cima da lista real de cartões: nomes salvos que ainda existem vêm
 * primeiro, na ordem gravada; o resto (cartão novo, ou nunca arrastado) entra no fim, na ordem
 * base. Nome removido do app some sozinho.
 */
export function aplicarOrdemManual<T>(itens: T[], nomeDe: (x: T) => string, ordem: string[]): T[] {
  const porNome = new Map(itens.map(x => [nomeDe(x), x]));
  const fora = new Set(itens.map(nomeDe));
  const out: T[] = [];
  for (const n of ordem) {
    const achou = porNome.get(n);
    if (achou !== undefined && fora.delete(n)) out.push(achou);
  }
  for (const x of itens) if (fora.has(nomeDe(x))) out.push(x);
  return out;
}

interface Ciclo {
  cartao: Cartao;
  valor: number;
  /** posição contínua no eixo: 0..(ndAnterior + ndAtual), centro do dia */
  tFecha: number;
  tVence: number;
  fechaNoMesAnterior: boolean;
  diaFecha: number;
  diaVence: number;
  /** A fatura tickada mantém o contraste integral e ganha o rótulo "(paga)". */
  pago: boolean;
}

function GanttCiclos({ ciclos, ndAnterior, ndAtual, labelAnterior, labelAtual, diaHoje }: {
  ciclos: Ciclo[];
  ndAnterior: number; ndAtual: number;
  labelAnterior: string; labelAtual: string;
  diaHoje: number | null;
}) {
  const { ponto, indice, aoMover, aoSair } = useTooltipGrafico();
  const L = 138, R = Math.max(26, ...ciclos.filter(c => c.tVence === c.tFecha)
    .map(c => fmtBRLcent(c.valor).length * 3.3 + 8)), T = 44, B = 26, alturaLinha = 34, alturaBarra = 20;
  const total = ndAnterior + ndAtual;
  const larguraTemporalBase = 980 - L - R;
  // Cada dia cresce por igual quando o menor ciclo precisa de mais espaço. Assim o
  // valor fica dentro da barra sem encurtar a duração desenhada nem encolher a fonte.
  const larguraTemporal = Math.ceil(ciclos.reduce((maior, c) => {
    const duracao = c.tVence - c.tFecha;
    if (duracao === 0) return maior;
    const larguraDoRotulo = fmtBRLcent(c.valor).length * 6.6 + 14;
    return Math.max(maior, (larguraDoRotulo * total) / duracao);
  }, larguraTemporalBase));
  const W = L + larguraTemporal + R;
  const H = T + ciclos.length * alturaLinha + B;
  const x = (t: number) => L + (t * (W - L - R)) / Math.max(total, 1);
  const xCorte = x(ndAnterior);
  const xHoje = diaHoje != null ? x(ndAnterior + Math.min(diaHoje, ndAtual) - 0.5) : 0;

  const marcasAnt = [1, 10, 20].filter(d => d <= ndAnterior);
  const marcasAtual = Array.from(new Set([1, 10, 20, ndAtual])).filter(d => d <= ndAtual);

  return (
    <>
    <div data-ciclo-scroll role="region" className="scrollbar-thin overflow-x-auto pb-1" tabIndex={0}
      aria-label="Ciclo das faturas: deslize horizontalmente para ver todo o período">
    <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" style={{ minWidth: W }} role="img"
      aria-label="linha do tempo do fechamento ao vencimento de cada cartão">
      <text x={x(ndAnterior / 2)} y={16} textAnchor="middle" style={EIXO}>{labelAnterior}</text>
      <text x={x(ndAnterior + ndAtual / 2)} y={16} textAnchor="middle"
        style={{ fontSize: 11, fill: "hsl(var(--foreground))", fontWeight: 600 }}>{labelAtual}</text>
      <line x1={xCorte} x2={xCorte} y1={22} y2={H - B} stroke="hsl(var(--border))" strokeWidth={1} />

      {diaHoje != null && (
        <g>
          <line x1={xHoje} x2={xHoje} y1={36} y2={H - B}
            stroke="hsl(var(--muted-foreground))" strokeWidth={1} strokeDasharray="3 3" opacity={0.75} />
          <text x={xHoje} y={32} textAnchor="middle" style={EIXO}>hoje</text>
        </g>
      )}

      {ciclos.map((c, i) => {
        const cy = T + i * alturaLinha + alturaLinha / 2;
        const x0 = x(c.tFecha), x1 = x(c.tVence);
        const largura = x1 - x0;
        const coincidem = largura === 0;
        return (
          <g key={c.cartao.nome} data-ciclo-pago={c.pago ? "true" : "false"}>
            <rect x={10} y={cy - 4.5} width={9} height={9} rx={2} style={{ fill: c.cartao.cor }} />
            <text x={25} y={cy + 4} style={{ fontSize: 11.5, fill: "hsl(var(--foreground))" }}>
              {c.pago ? `${c.cartao.nome} (paga)` : c.cartao.nome}
            </text>

            <line x1={L} x2={W - R} y1={cy} y2={cy} stroke="hsl(var(--border))" strokeWidth={1} opacity={indice === i ? 1 : 0.7} />
            {/* a barra fala pela tooltip da casa; o <title> nativo abria um segundo
                cartão por cima dela, e o padrão do app é um só */}
            <rect data-ciclo-barra={c.cartao.nome} x={x0} y={cy - alturaBarra / 2}
              width={largura} height={alturaBarra} rx={8}
              style={{ fill: c.cartao.cor, cursor: "crosshair" }}
              onMouseMove={aoMover(i)} onMouseLeave={aoSair} />
            <text data-ciclo-valor={c.cartao.nome} x={x0 + largura / 2} y={coincidem ? cy - 8 : cy + 4}
              textAnchor="middle" className="nums" pointerEvents="none"
              style={{ fontSize: 11, fontWeight: 600, fill: coincidem ? "hsl(var(--foreground))" : corDoTextoNaBarra(c.cartao.cor) }}>
              {fmtBRLcent(c.valor)}
            </text>
            <circle cx={x1} cy={cy} r={4.5}
              data-ciclo-coincidente={coincidem ? c.cartao.nome : undefined}
              aria-label={coincidem ? "Fechamento e vencimento no mesmo dia" : undefined}
              onMouseMove={aoMover(i)} onMouseLeave={aoSair}
              style={{ fill: c.cartao.cor, stroke: "hsl(var(--card))", strokeWidth: 2 }} />
          </g>
        );
      })}

      {marcasAnt.map(d => (
        <text key={`a${d}`} x={x(d - 0.5)} y={H - 8} textAnchor="middle" style={EIXO}>{d}</text>
      ))}
      {marcasAtual.map(d => (
        <text key={`b${d}`} x={x(ndAnterior + d - 0.5)} y={H - 8} textAnchor="middle" style={EIXO}>{d}</text>
      ))}
    </svg>
    </div>
    <TooltipGrafico
      ponto={ponto}
      titulo={indice != null ? ciclos[indice].cartao.nome : ""}
      itens={indice != null ? [
        {
          rotulo: ciclos[indice].fechaNoMesAnterior ? "fecha (mês anterior)" : "fecha",
          valor: `dia ${ciclos[indice].diaFecha}`,
        },
        { rotulo: `vence em ${labelAtual}`, valor: `dia ${ciclos[indice].diaVence}` },
        { rotulo: "valor da fatura", valor: fmtBRLcent(ciclos[indice].valor), cor: ciclos[indice].cartao.cor },
        { rotulo: "situação", valor: ciclos[indice].pago ? "fatura paga" : "fatura prevista" },
      ] : []} />
    </>
  );
}

/** Fatura de um cartão no mês selecionado: o que o card e a carteira mostram. */
interface FaturaDoMes {
  cartao: string;
  mi: number;
  /** previsto do motor, ou o valor realmente pago quando o tick trouxe outro */
  valor: number;
  /** presente quando o pagamento já foi registrado neste mês */
  tick?: Tick;
}

export default function ContasCartoesPage({ embutida = false }: { embutida?: boolean }) {
  const { estado, mesSel, upsertCartao, setContaDoCartao, tickar, destickar, doBanco } = useOutliers();
  const bruto = doBanco?.bruto;
  // o selo "manual": o cartão que nenhum banco conectado alimenta (T34)
  const manual = (nome: string) => !!bruto && instrumentoManual(estado, bruto)({ tipo: "cartao", id: nome });
  const abrirRecorte = useAbrirRecorte("Cartões & Faturas");
  // no celular a grade vira lista de banco (Fase 1b); contas e ações são as mesmas
  const celular = useIsMobile();

  /**
   * As contas correntes CADASTRADAS, que são as únicas que pagam fatura. Conta de
   * investimento fica de fora porque corretora não debita cartão nenhum, e
   * sem cadastro nenhum a pergunta não é feita: o app segue exatamente como era.
   */
  const correntes = useMemo(() => contasCorrentes(estado), [estado]);

  /** quantas linhas do plano já sabem de qual conta sai o dinheiro por herança do cartão */
  const heranca = useMemo(() => {
    const contaDe = new Map(estado.cartoes.map(c => [c.nome, contaValidaDoCartao(c, correntes)]));
    const emCartao = estado.linhas.filter(l => contaDe.has(l.onde));
    return {
      linhas: emCartao.length,
      resolvidas: emCartao.filter(l => contaDe.get(l.onde) !== SEM_CONTA).length,
      cartoesSemConta: estado.cartoes.filter(c => contaValidaDoCartao(c, correntes) === SEM_CONTA).length,
    };
  }, [estado, correntes]);

  /**
   * Nome da conta que paga cada cartão, para o RODAPÉ DO TILE dizer o fato sem obrigar
   * ninguém a abrir o editor. Antes isto morava numa tabela só dele, embaixo da tela:
   * a mesma informação, dita duas vezes, longe do cartão a que pertence.
   */
  const contaQuePaga = useMemo(() => {
    const nomePorId = new Map(correntes.map(ct => [ct.id, ct.nome]));
    return new Map(
      estado.cartoes.map(c => [c.nome, nomePorId.get(contaValidaDoCartao(c, correntes))]),
    );
  }, [estado.cartoes, correntes]);

  /** fatura com o mini diálogo aberto (o "Paguei" do card) */
  const [pagando, setPagando] = useState<FaturaDoMes | null>(null);

  // O previsto inclui avulsas e plano. Para fatura já paga, o fato explícito vence
  // esta projeção no card, no total e na barra (CON-004).
  const porCartaoPrevisto = useMemo(() => {
    const mapa: Record<string, number> = Object.create(null);
    for (const c of estado.cartoes) mapa[c.nome] = faturaPrevista(estado, mesSel, c.nome);
    return mapa;
  }, [estado, mesSel]);

  /**
   * Fatura paga é fato em todas as lentes desta página, inclusive quando o previsto zerou. A
   * fechada que o banco informou e ainda não tem tique vale o total dele (M5, DEC-O-0023).
   */
  const hojeReal = mesIndexHoje(estado);
  // FATURA ATUAL no mês de hoje: a aberta (fecha 3, vence 10: em 18/dez é a que vence
  // em jan, só gastos após 3/dez), não a que venceu dia 10. Resumo e maior seguem.
  const miDaFatura = (nome: string) => mesSel === hojeReal
    ? mesAlvoParaGastoEmCartao(estado, nome, new Date()) : mesSel;
  const ticksDoMes = useMemo(() => execucaoDoMes(estado, mesSel).ticks, [estado, mesSel]);
  const porCartaoDoMes = useMemo(() => Object.fromEntries(estado.cartoes.map(c => {
    const mi = miDaFatura(c.nome);
    const tick = execucaoDoMes(estado, mi).ticks[chaveFatura(c.nome)];
    return [c.nome, tick?.valorReal
      ?? (bruto && faturaFechadaDoBanco(estado, bruto, c.nome, mi))
      ?? faturaPrevista(estado, mi, c.nome)];
  })), [estado, bruto, mesSel, hojeReal]);
  const faturas = useMemo(
    () => Object.entries(porCartaoDoMes).filter(([nome, v]) => v > 0 || ticksDoMes[chaveFatura(nome)])
      .sort((a, b) => b[1] - a[1]),
    [porCartaoDoMes, ticksDoMes],
  );
  const totalFaturas = Object.values(porCartaoDoMes).reduce((s, v) => s + v, 0);
  // a legenda do total cita o banco só quando uma fatura do mês entrou pelo total dele
  const algumaPeloBanco = !!bruto && faturas.some(([nome]) => !ticksDoMes[chaveFatura(nome)] && faturaFechadaDoBanco(estado, bruto, nome, mesSel) !== undefined);
  const maior = faturas[0];
  const pctMaior = maior && totalFaturas > 0 ? Math.round((maior[1] / totalFaturas) * 100) : 0;

  const ndAnterior = diasNoMes(estado, mesSel - 1);
  const ndAtual = diasNoMes(estado, mesSel);
  // Hoje fora do horizonte: o primeiro mes assume o posto de mes operavel.
  const hojeIdx = hojeReal ?? 0;
  const diaHoje = hojeReal === mesSel ? Math.min(new Date().getDate(), ndAtual) : null;

  /**
   * AVISO DE ATRASO. Dívida não some da vista: mês anterior ao selecionado com fatura
   * ainda em aberto vira um aviso discreto no card e na carteira. A janela para no mês
   * de hoje de propósito, porque fatura que ainda não venceu não está atrasada, e o
   * valor dela NUNCA é trazido para o card do mês, que continua contando só o seu mês.
   */
  const atrasadas = useMemo(
    () => faturasAtrasadas(estado, Math.min(mesSel, hojeIdx)),
    [estado, mesSel, hojeIdx],
  );

  /**
   * A fatura que a tela mostra: sempre a DO MÊS SELECIONADO. Paga, o valor exibido é o
   * que saiu de verdade (o `valorReal` do tick quando existir); fechada no banco, o total
   * dele; senão o previsto.
   */
  const faturaDoMes = (nome: string): FaturaDoMes => {
    const tick = ticksDoMes[chaveFatura(nome)];
    return { cartao: nome, mi: mesSel, valor: porCartaoDoMes[nome] ?? 0, tick };
  };

  /**
   * TICK FALANTE: o "Paguei" nunca fecha a fatura no escuro. Abre o mesmo mini
   * diálogo do checklist (DialogoFatura), com o valor da fatura preenchido (o previsto,
   * ou o total do banco na fechada), Enter confirmando e a diferença escrita quando o
   * valor pago diverge.
   */
  function confirmarPagamento(valor: number) {
    const alvo = pagando;
    if (!alvo) return;
    const chave = chaveFatura(alvo.cartao);
    // sempre o valor confirmado: na fechada pelo banco o diálogo preenche o total dele, e omitir
    // o valor gravaria a prevista no lugar do número que a tela mostrou (M5)
    tickar(alvo.mi, chave, valor);
    toast.success(`Fatura ${alvo.cartao} de ${mesLabel(estado, alvo.mi)} paga: ${fmtBRLcent(valor)}`, {
      description: "o mês deste cartão está concluído",
      action: { label: "Desfazer", onClick: () => destickar(alvo.mi, chave) },
    });
  }

  /**
   * DESFAZER O PAGAMENTO, decisão do item 4: depois de pago o "Paguei" não vira
   * fantasma nem some de vez. O gradient (a chamada para agir) sai, e no lugar fica
   * uma ação de texto discreta. Tick errado se conserta onde foi dado, sem caçar o
   * wizard, e a tela mesmo assim fica quieta: quem concluiu o mês não vê mais botão
   * pedindo nada.
   */
  function desfazerPagamento(nome: string) {
    const chave = chaveFatura(nome);
    const antes = ticksDoMes[chave];
    destickar(mesSel, chave);
    toast.success(`Pagamento da fatura ${nome} de ${mesLabel(estado, mesSel)} desfeito`, {
      description: "a fatura do mês volta a aparecer em aberto",
      action: { label: "Refazer", onClick: () => tickar(mesSel, chave, antes?.valorReal) },
    });
  }

  /** média das 12 últimas faturas de cada cartão (janela que termina no mês selecionado) */
  const media12 = useMemo(() => {
    const ini = Math.max(mesSel - 11, 0);
    const mapa: Record<string, number> = Object.create(null);
    let n = 0;
    for (let mi = ini; mi <= mesSel; mi++) {
      for (const c of estado.cartoes) mapa[c.nome] = (mapa[c.nome] ?? 0) + faturaPrevista(estado, mi, c.nome);
      n++;
    }
    for (const k of Object.keys(mapa)) mapa[k] = mapa[k] / Math.max(n, 1);
    return mapa;
  }, [estado, mesSel]);

  /** quantos parcelamentos ativos caem em cada cartão neste mês */
  const parcelasPorCartao = useMemo(() => {
    const mapa: Record<string, number> = Object.create(null);
    for (const p of parcelamentos(estado, mesSel)) {
      mapa[p.linha.onde] = (mapa[p.linha.onde] ?? 0) + 1;
    }
    return mapa;
  }, [estado, mesSel]);

  const ciclos = useMemo<Ciclo[]>(() => {
    const out: Ciclo[] = [];
    const ticks = ticksDoMes;
    for (const c of estado.cartoes) {
      const valor = porCartaoDoMes[c.nome] ?? 0;
      if ((!valor && !ticks[chaveFatura(c.nome)]) || !c.fecha || !c.vence) continue;
      const mesFecha = mesDoFechamentoDaFatura(c.fecha, c.vence, mesSel);
      const fechaAntes = mesFecha < mesSel;
      const diaFecha = diaEfetivoNoMes(estado, mesFecha, c.fecha);
      const diaVence = diaEfetivoNoMes(estado, mesSel, c.vence);
      out.push({
        cartao: c,
        valor,
        tFecha: (fechaAntes ? 0 : ndAnterior) + diaFecha - 0.5,
        tVence: ndAnterior + diaVence - 0.5,
        fechaNoMesAnterior: fechaAntes,
        diaFecha, diaVence,
        pago: !!ticks[chaveFatura(c.nome)],
      });
    }
    return out.sort((a, b) => a.tVence - b.tVence);
  }, [estado, mesSel, ticksDoMes, porCartaoDoMes, ndAnterior]);

  // ---------- ordenação da grade (Valor · A a Z · Minha ordem) ----------

  const [modo, setModo] = useState<OrdemModo>(leuModo);
  const [ordemManual, setOrdemManual] = useState<string[]>(leuOrdem);
  /** cartão sendo arrastado e onde ele cairia: só existem no modo "minha ordem" */
  const [arrastando, setArrastando] = useState<string | null>(null);
  const [armado, setArmado] = useState<string | null>(null);
  const [alvoDrop, setAlvoDrop] = useState<{ nome: string; lado: "antes" | "depois" } | null>(null);

  useEffect(() => {
    try { localStorage.setItem(CHAVE_MODO, modo); } catch { /* modo anônimo: só não persiste */ }
  }, [modo]);

  useEffect(() => {
    try { localStorage.setItem(CHAVE_ORDEM, JSON.stringify(ordemManual)); } catch { /* idem */ }
  }, [ordemManual]);

  /** base = por valor, que é também a ordem em que um cartão novo entra na "minha ordem" */
  const porValor = useMemo(
    () => [...estado.cartoes]
      .map(c => ({ c, fat: porCartaoDoMes[c.nome] ?? 0 }))
      .sort((a, b) => b.fat - a.fat),
    [estado, porCartaoDoMes],
  );

  /** a "minha ordem" resolvida contra os cartões que existem hoje, vale mesmo fora do modo */
  const nomesMinhaOrdem = useMemo(
    () => aplicarOrdemManual(porValor, x => x.c.nome, ordemManual).map(x => x.c.nome),
    [porValor, ordemManual],
  );

  const cartoesOrdenados = useMemo(() => {
    if (modo === "az") return [...porValor].sort((a, b) => a.c.nome.localeCompare(b.c.nome, "pt-BR"));
    if (modo === "minha") return aplicarOrdemManual(porValor, x => x.c.nome, ordemManual);
    return porValor;
  }, [porValor, modo, ordemManual]);

  /** solta `nome` antes/depois de `alvo`, partindo da ordem que está na tela */
  function soltarEm(nome: string, alvo: string, lado: "antes" | "depois") {
    if (nome === alvo) return;
    const atual = cartoesOrdenados.map(x => x.c.nome);
    const sem = atual.filter(n => n !== nome);
    const i = sem.indexOf(alvo);
    if (i < 0) return;
    sem.splice(lado === "antes" ? i : i + 1, 0, nome);
    setOrdemManual(sem);
  }

  /** fallback acessível do Dialog: anda uma casa na "minha ordem" */
  function moverUmaCasa(nome: string, passo: -1 | 1) {
    const atual = [...nomesMinhaOrdem];
    const i = atual.indexOf(nome);
    const j = i + passo;
    if (i < 0 || j < 0 || j >= atual.length) return;
    [atual[i], atual[j]] = [atual[j], atual[i]];
    setOrdemManual(atual);
  }

  // ---------- editor de cartão (ciclo + limite) e criação ----------

  const [aberto, setAberto] = useState(false);
  const [novo, setNovo] = useState(false);
  const [alvo, setAlvo] = useState<Cartao | null>(null);
  const [nome, setNome] = useState("");
  const [marca, setMarca] = useState<string | undefined>(undefined);
  const [fecha, setFecha] = useState("");
  const [vence, setVence] = useState("");
  const [limite, setLimite] = useState<number | null>(null);
  /** de qual conta corrente sai a fatura deste cartão, no rascunho do editor */
  const [contaDaFatura, setContaDaFatura] = useState<string>(SEM_CONTA);
  const [cadastroPendente, setCadastroPendente] = useState<{
    cartao: Cartao; nomeAntigo?: string; conta: string; alteracoes: FaturaPagaAfetada[];
  } | null>(null);

  function abrirEditor(c: Cartao) {
    setNovo(false);
    setAlvo(c);
    setNome(c.nome);
    /* marca ausente = cartão de antes da lista: o nome dele ainda acerta a logo por
       adivinhação, então o editor mostra o que a tela mostra, e não «sem marca» */
    setMarca(c.marca ?? MARCAS_COM_LOGO.find(m => marcaDoCartao(c.nome).marca === m.nome)?.nome);
    setFecha(c.fecha ? String(c.fecha) : "");
    setVence(c.vence ? String(c.vence) : "");
    setLimite(c.limite ?? null);
    setContaDaFatura(contaValidaDoCartao(c, correntes));
    setAberto(true);
  }

  function abrirNovo() {
    setNovo(true);
    setAlvo(null);
    setNome("");
    setMarca(undefined);
    setFecha("");
    setVence("");
    setLimite(null);
    setContaDaFatura(SEM_CONTA);
    setAberto(true);
  }

  const nomeLimpo = nome.trim();
  const nomeRepetido = estado.cartoes.some(c => c.nome === nomeLimpo && c.nome !== alvo?.nome);
  const podeSalvar = nomeLimpo.length > 0 && !nomeRepetido && (novo || !!alvo);
  /** índice do cartão em edição na "minha ordem": −1 quando não há alvo */
  const posNaMinhaOrdem = alvo ? nomesMinhaOrdem.indexOf(alvo.nome) : -1;

  function gravarCadastro(cartao: Cartao, nomeAntigo: string | undefined, conta: string) {
    upsertCartao(cartao, nomeAntigo);
    setContaDoCartao(cartao.nome, conta === SEM_CONTA ? undefined : conta);
    if (nomeAntigo && nomeAntigo !== cartao.nome && ordemManual.includes(nomeAntigo)) {
      setOrdemManual(ordemManual.map(n => (n === nomeAntigo ? cartao.nome : n)));
    }
    setAberto(false);
  }

  function alteracoesDoCadastro(cartao: Cartao, nomeAntigo?: string) {
    return faturasPagasAfetadasNaAlteracao(estado,
      alterarCadastroCartao(estado, cartao, nomeAntigo),
      nomeAntigo ? { [nomeAntigo]: cartao.nome } : {});
  }

  function salvar() {
    if (!podeSalvar) return;
    const f = Number(fecha), v = Number(vence);
    const lim = limite ?? 0;
    const cartao: Cartao = {
      ...(novo
        ? { nome: nomeLimpo, marca, cor: corDaMarca(marca) }
        : { ...(alvo as Cartao), nome: nomeLimpo, marca, cor: corDaMarca(marca) }),
      fecha: f >= 1 && f <= 31 ? Math.round(f) : undefined,
      vence: v >= 1 && v <= 31 ? Math.round(v) : undefined,
      limite: lim > 0 ? Math.round(lim) : undefined,
    };
    const nomeAntigo = novo ? undefined : alvo?.nome;
    const alteracoes = alteracoesDoCadastro(cartao, nomeAntigo);
    if (alteracoes.length) {
      setCadastroPendente({ cartao, nomeAntigo, conta: contaDaFatura, alteracoes });
      return;
    }
    gravarCadastro(cartao, nomeAntigo, contaDaFatura);
  }

  /** as compras de uma fatura, na tabela-mãe: o mesmo recorte no card e na linha do celular */
  const abrirFatura = (c: Cartao, fat: number, pago: boolean) => abrirRecorte({
    mi: mesSel, titulo: `Fatura de ${c.nome}`, ondes: [c.nome],
    observacao: pago
      ? `Pagamento confirmado: ${fmtBRLcent(fat)}. A lista mostra as compras e os créditos lançados, cuja previsão de fatura é ${fmtBRLcent(porCartaoPrevisto[c.nome] ?? 0)}. O pagamento pode ter valor diferente.`
      : "A lista mostra as compras e os créditos desta fatura, no mês do pagamento.",
  });

  /** a face do cartão no celular: os mesmos números do card do desktop, já escritos */
  const itemDoCartao = (c: Cartao): ItemCartao => {
    // fatura ATUAL: a aberta hoje (fecha 3, vence 10: em 18/dez é a que vence em jan,
    // só com gastos após 3/dez). Mês navegado diferente de hoje mostra a dele.
    const miFatura = miDaFatura(c.nome);
    const fatura = miFatura === mesSel ? faturaDoMes(c.nome)
      : { cartao: c.nome, mi: miFatura, valor: faturaPrevista(estado, miFatura, c.nome), tick: undefined };
    const fat = fatura.valor;
    const pago = fatura.tick;
    const media = media12[c.nome] ?? 0;
    const nParc = parcelasPorCartao[c.nome] ?? 0;
    const pctLimite = c.limite && c.limite > 0 ? Math.round((fat / c.limite) * 100) : null;
    const atrasada = atrasadas[c.nome];
    return {
      nome: c.nome, cor: c.cor, corDoGlifo: corDoTextoNaBarra(c.cor),
      vence: c.vence ? `•••• vence ${doisDigitos(c.vence)}` : "•••• sem vencimento",
      fecha: c.fecha ? `fecha ${doisDigitos(c.fecha)}` : "sem fechamento",
      rotuloFatura: `fatura atual · vence ${mesLabel(estado, miFatura)}`,
      valor: fat, valorTexto: fmtBRLcent(fat), media, mediaTexto: fmtCompact(media),
      paga: pago ? `paga em ${dataCurta(pago.pagoEm)}` : undefined,
      manual: manual(c.nome),
      situacao: fat > 0 ? `vence dia ${c.vence ?? "a definir"} de ${mesLabel(estado, miFatura)}` : "sem fatura neste mês",
      limite: pctLimite != null && c.limite
        ? { usado: fat, total: c.limite, texto: `${pctLimite}% do limite de ${fmtBRLcent(c.limite)}` }
        : undefined,
      parcelamentos: nParc > 0 ? `${nParc} ${nParc === 1 ? "parcelamento ativo" : "parcelamentos ativos"}` : "sem parcelamentos ativos",
      conta: correntes.length > 0 ? (contaQuePaga.get(c.nome) ?? "conta não declarada") : undefined,
      semConta: correntes.length > 0 && !contaQuePaga.get(c.nome),
      atrasada: atrasada ? `Atrasada: ${textoAtraso(estado, atrasada)}` : undefined,
      aoAbrir: () => abrirFatura(c, fat, !!pago),
      aoEditar: () => abrirEditor(c),
      aoPagar: !pago && fat > 0 && miFatura === mesSel ? () => setPagando(fatura) : undefined,
      aoDesfazer: pago ? () => desfazerPagamento(c.nome) : undefined,
    };
  };
  const totalPago = faturas.reduce((s, [nome, v]) => s + (ticksDoMes[chaveFatura(nome)] ? v : 0), 0);

  return (
    <div className="space-y-4">
      {celular ? (
        <CartoesCelular embutida={embutida}
          resumo={{
            rotulo: mesSel === hojeReal ? "Faturas atuais" : `Faturas de ${mesLongo(estado, mesSel)}`,
            total: totalFaturas, totalTexto: fmtBRLcent(totalFaturas),
            pago: totalPago, pagoTexto: fmtBRLcent(totalPago),
            faltaTexto: fmtBRLcent(Math.max(totalFaturas - totalPago, 0)),
            maior: maior && pctMaior > 50 ? `${maior[0]} concentra ${pctMaior}% do total` : undefined,
          }}
          cartoes={cartoesOrdenados.map(({ c }) => itemDoCartao(c))}
          board={{
            ciclos: ciclos.map(k => ({
              nome: k.cartao.nome, cor: k.cartao.cor, corDoGlifo: corDoTextoNaBarra(k.cartao.cor),
              valor: k.valor, tFecha: k.tFecha, tVence: k.tVence, pago: k.pago,
              diaFecha: k.diaFecha, diaVence: k.diaVence,
              rotulo: `${k.cartao.nome}: fecha dia ${k.diaFecha}${k.fechaNoMesAnterior ? " do mês anterior" : ""}, vence dia ${k.diaVence}, ${fmtBRLcent(k.valor)}${k.pago ? ", paga" : ""}`,
            })),
            ndAnterior, ndAtual,
            labelAnterior: mesLabel(estado, mesSel - 1), labelAtual: mesLabel(estado, mesSel), diaHoje,
          }}
          aviso={correntes.length > 0 && heranca.cartoesSemConta > 0
            ? `${heranca.cartoesSemConta} ${heranca.cartoesSemConta === 1 ? "cartão ainda não diz" : "cartões ainda não dizem"} de qual conta sai a fatura. Toque no lápis para escolher.`
            : undefined}
          aoNovo={abrirNovo} conexoes={bruto ? { usadas: Math.min(bruto.itens.length,5), total: 5 } : undefined}
          cabecalhoExtra={<ChipMesFechado estado={estado} mi={mesSel} />}
          ordem={(
            <label className="relative inline-flex min-h-9 items-center rounded-full border border-border bg-card pl-3 pr-7 txt-micro font-medium">
              <select aria-label="Ordem dos cartões" value={modo} onChange={e => setModo(e.target.value as OrdemModo)}
                className="appearance-none bg-transparent outline-none">
                {OPCOES_ORDEM.map(o => <option key={o.valor} value={o.valor}>{o.rotulo}</option>)}
              </select>
              <ChevronDown size={13} aria-hidden className="pointer-events-none absolute right-2.5 text-muted-foreground" />
            </label>
          )}
        />
      ) : (<>
      {!embutida && (<div>
        <p className="eyebrow mb-1">Acompanhar</p>
        <TelaHeader
          titulo="Cartões & Faturas"
          sub="os ciclos, as faturas do mês e a carteira do plano"
          acao={
            <div className="flex flex-wrap items-center gap-2.5">
              <ChipMesFechado estado={estado} mi={mesSel} />
              <span className="chip hidden sm:inline-flex">
                <CreditCard size={13} className="text-primary" aria-hidden />
                <span className="text-muted-foreground">faturas de {mesLongo(estado, mesSel)}</span>
              </span>
              <Button size="sm" onClick={abrirNovo}>
                <Plus size={16} aria-hidden />
                Cartão
              </Button>
            </div>
          }
        />
      </div>)}

      <div className="grid gap-3 md:grid-cols-3">
        <StatCard rotulo={mesSel === hojeReal ? "Total em faturas atuais" : "Total em faturas do mês"} valor={<NumeroQueConta valor={totalFaturas} formatar={fmtBRLcent} />}
          Icone={CreditCard} corIcone="hsl(var(--primary))"
          sub={faturas.length ? `${faturas.length} ${faturas.length === 1 ? "cartão com fatura" : "cartões com fatura"}. ${algumaPeloBanco
            ? "Pagas pelo valor registrado; fechadas pelo total do banco; abertas pelo previsto."
            : "Pagas pelo valor registrado; abertas pelo previsto."}` : "nenhuma fatura neste mês"} />
        <StatCard rotulo="Maior fatura" valor={<NumeroQueConta valor={maior ? maior[1] : 0} formatar={fmtBRLcent} />}
          Icone={TrendingUp} corIcone="hsl(var(--warning))"
          tone={maior && pctMaior > 50 ? "warn" : undefined}
          badge={maior && pctMaior > 50 ? <Badge tone="apertado">{pctMaior}% do total</Badge> : undefined}
          sub={maior ? `${maior[0]} · ${pctMaior}% do total` : "sem faturas para comparar"} />
        <StatCard rotulo="Cartões ativos" valor={String(faturas.length)}
          Icone={Wallet} corIcone="hsl(var(--success))"
          sub={`de ${estado.cartoes.length} cadastrados`} />
      </div>

      {/* seletor de ordem: vale só para a grade de cartões físicos logo abaixo */}
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="txt-corpo text-muted-foreground">Ordenar os cartões por</span>
          <Segmented<OrdemModo> opcoes={OPCOES_ORDEM} valor={modo} onChange={setModo}
            ariaLabel="ordem dos cartões" />
        </div>
        {modo === "minha" && (
          <p className="flex items-center gap-1.5 txt-corpo text-muted-foreground">
            <GripVertical size={13} aria-hidden />
            arraste pela alça no canto do cartão, a ordem fica salva neste navegador
          </p>
        )}
      </div>

      <div className="grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(232px,1fr))]">
        {cartoesOrdenados.map(({ c }, i) => {
          const fatura = faturaDoMes(c.nome);
          const fat = fatura.valor;
          const pago = fatura.tick;
          const atrasada = atrasadas[c.nome];
          const media = media12[c.nome] ?? 0;
          const escala = Math.max(fat, media, 1);
          const pctUso = c.limite && c.limite > 0 ? fat / c.limite : null;
          const corUso = pctUso != null ? corDaFaixa(pctUso) : "";
          const nParc = parcelasPorCartao[c.nome] ?? 0;
          const textoBanda = corDoTextoNaBarra(c.cor);
          const podeArrastar = modo === "minha";
          /** CONCLUÍDO: a PLACA apaga (faixa, banho e barra), o TEXTO não. Contraste AA
           *  se mantém nos dois temas porque nenhum texto ganha opacidade. */
          const tintaPlaca = pago ? `color-mix(in srgb, ${c.cor} 34%, transparent)` : c.cor;
          /** o canto do card só existe quando há o que fazer: pagar, ou desfazer */
          const temAcao = !!pago || fat > 0;
          const marcado = alvoDrop?.nome === c.nome ? alvoDrop.lado : null;
          /** de que lado do cartão o ponteiro está: decide se o arrastado entra antes ou depois */
          const ladoDoPonteiro = (el: HTMLElement, x: number): "antes" | "depois" => {
            const box = el.getBoundingClientRect();
            return x < box.left + box.width / 2 ? "antes" : "depois";
          };
          return (
            <div key={c.nome} className="relative h-full"
              draggable={podeArrastar && armado === c.nome}
              onDragStart={e => {
                e.dataTransfer.effectAllowed = "move";
                e.dataTransfer.setData("text/plain", c.nome);
                setArrastando(c.nome);
              }}
              onDragEnd={() => { setArrastando(null); setArmado(null); setAlvoDrop(null); }}
              onDragOver={e => {
                if (!arrastando || arrastando === c.nome) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = "move";
                const lado = ladoDoPonteiro(e.currentTarget, e.clientX);
                setAlvoDrop(a => (a?.nome === c.nome && a.lado === lado ? a : { nome: c.nome, lado }));
              }}
              onDragLeave={e => {
                if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
                setAlvoDrop(a => (a?.nome === c.nome ? null : a));
              }}
              onDrop={e => {
                e.preventDefault();
                const quem = e.dataTransfer.getData("text/plain") || arrastando;
                if (quem) soltarEm(quem, c.nome, ladoDoPonteiro(e.currentTarget, e.clientX));
                setArrastando(null); setArmado(null); setAlvoDrop(null);
              }}>
              {/* indicador de onde o cartão vai cair */}
              {marcado && (
                <i aria-hidden
                  className={cn("absolute inset-y-2 z-10 w-[3px] rounded-full bg-primary",
                    marcado === "antes" ? "left-0" : "right-0")} />
              )}
            <button type="button" id={`fatura-${encodeURIComponent(c.nome)}`} onClick={() => abrirFatura(c, fat, !!pago)}
              aria-label={`ver lançamentos da fatura ${c.nome} de ${mesLabel(estado, mesSel)}`}
              className={cn(
                "card-hover animate-fade-in flex h-full w-full flex-col overflow-hidden rounded-2xl bg-card text-left hairline",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
                fat === 0 && "opacity-60",
                arrastando === c.nome && "opacity-40",
              )}
              style={{ animationDelay: `${i * 30}ms` }}>
              {/* faixa da marca no topo, como no cartão físico da referência */}
              <div aria-hidden className="h-1.5 w-full shrink-0" style={{ background: tintaPlaca }} />

              {/* face do cartão: banho diagonal na tinta da marca */}
              <div className="flex flex-1 flex-col gap-3 p-3.5"
                style={{ background: `linear-gradient(135deg, color-mix(in srgb, ${c.cor} ${pago ? 4 : 13}%, transparent) 0%, transparent 62%)` }}>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <SeloBanco nome={c.nome} tamanho={34} cor={textoBanda} fundo={c.cor} />
                    <div className="min-w-0">
                      <div className="truncate font-display txt-corpo font-semibold leading-tight">{c.nome}</div>
                      <div className="nums txt-secundario leading-tight text-muted-foreground">
                        {c.vence ? `•••• vence ${doisDigitos(c.vence)}` : "•••• sem vencimento"}
                      </div>
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-0.5">
                    <span className="nums text-right txt-micro leading-4 text-muted-foreground">
                      {c.fecha ? `fecha ${doisDigitos(c.fecha)}` : "sem fechamento"}
                    </span>
                    {manual(c.nome) && <SeloManual />}
                  </div>
                </div>

                <div>
                  <span className="eyebrow">fatura de {mesLabel(estado, mesSel)}</span>
                  <div className="nums mt-1 font-display text-[26px] font-bold leading-none tracking-tight">
                    {fmtBRLcent(fat)}
                  </div>
                  {pago ? (
                    <div className="mt-1.5 inline-flex items-center gap-1 rounded-full px-2 py-[3px] txt-micro font-semibold"
                      style={{ background: "hsl(var(--success) / .16)", color: "hsl(var(--success))" }}>
                      <Check size={11} strokeWidth={3} aria-hidden />
                      paga em {dataCurta(pago.pagoEm)}
                    </div>
                  ) : (
                    <div className="nums mt-1 txt-secundario text-muted-foreground">
                      {fat > 0
                        ? `vence dia ${c.vence ?? "a definir"} de ${mesLabel(estado, mesSel)}`
                        : "sem fatura neste mês"}
                    </div>
                  )}
                  {atrasada && (
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      <span className="rounded-full px-1.5 py-0.5 txt-micro font-semibold uppercase tracking-wide"
                        style={{ background: "hsl(var(--warning) / .16)", color: "hsl(var(--warning))" }}>
                        atrasada
                      </span>
                      <span className="nums txt-secundario text-muted-foreground">{textoAtraso(estado, atrasada)}</span>
                    </div>
                  )}
                </div>

                <div>
                  <div className="nums txt-secundario text-muted-foreground">média 12m {fmtCompact(media)}</div>
                  <div className="relative mt-1 h-[3px] rounded-full surface-2" role="presentation">
                    <div className="h-full rounded-full"
                      style={{ width: `${((fat / escala) * 100).toFixed(1)}%`, background: tintaPlaca }} />
                    {media > 0 && (
                      <i className="absolute top-[-2px] h-[7px] w-px"
                        style={{
                          left: `${((media / escala) * 100).toFixed(1)}%`,
                          background: "hsl(var(--muted-foreground))",
                        }} />
                    )}
                  </div>
                </div>

                {pctUso != null && (
                  <div>
                    <div className="h-1.5 rounded-full surface-2" role="presentation">
                      <div className="h-full rounded-full transition-[width] duration-500"
                        style={{ width: `${Math.min(pctUso, 1) * 100}%`, background: corUso }} />
                    </div>
                    <div className="nums mt-1 flex items-center justify-between txt-secundario">
                      <span className="font-semibold" style={{ color: corUso }}>
                        {Math.round(pctUso * 100)}% utilizado
                      </span>
                      <span className="text-muted-foreground">limite {fmtBRLcent(c.limite ?? 0)}</span>
                    </div>
                  </div>
                )}

                {/* espaço reservado para os controles que ficam por cima do card (irmãos do botão) */}
                <div className={cn(
                  "mt-auto flex flex-col gap-1 border-t border-border pt-2 txt-secundario text-muted-foreground",
                  temAcao && podeArrastar ? "pr-[148px]" : temAcao ? "pr-[120px]" : podeArrastar ? "pr-[76px]" : "pr-11",
                )}>
                  <div className="flex items-center gap-1.5">
                    <Layers size={12} aria-hidden />
                    <span className="nums">
                      {nParc > 0
                        ? `${nParc} ${nParc === 1 ? "parcelamento ativo" : "parcelamentos ativos"}`
                        : "sem parcelamentos ativos"}
                    </span>
                  </div>
                  {/* de qual conta sai esta fatura: fato, e no cartão a que pertence */}
                  {correntes.length > 0 && (
                    <div className="flex items-center gap-1.5">
                      <Landmark size={12} className="shrink-0" aria-hidden />
                      <span className={cn("nums truncate",
                        contaQuePaga.get(c.nome) ? "" : "text-warn")}>
                        {contaQuePaga.get(c.nome) ?? "conta não declarada"}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </button>

            {/* controles irmãos do cartão (não filhos), então clicar neles não abre o editor */}
            {(
              <div className="absolute bottom-2 right-2 z-10 flex items-center gap-1">
                <button type="button" onClick={() => abrirEditor(c)} aria-label={`editar o cartão ${c.nome}`}
                  className="flex size-11 items-center justify-center rounded-md text-muted-foreground hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  <Pencil size={15} aria-hidden />
                </button>
                {temAcao && (pago ? (
                  <button type="button"
                    aria-label={`desfazer o pagamento da fatura ${c.nome} de ${mesLabel(estado, mesSel)}`}
                    onClick={() => desfazerPagamento(c.nome)}
                    className={cn(
                      "rounded-full px-2 py-1 txt-secundario text-muted-foreground underline decoration-dotted underline-offset-2",
                      "transition-colors hover:bg-secondary hover:text-foreground",
                      "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    )}>
                    desfazer
                  </button>
                ) : (
                  <button type="button"
                    aria-label={`marcar a fatura ${c.nome} de ${mesLabel(estado, mesSel)} como paga`}
                    onClick={() => setPagando(fatura)}
                    className={cn(
                      "inline-flex items-center gap-1 rounded-full px-2.5 py-1 txt-secundario font-semibold",
                      "bg-brand-gradient text-primary-foreground shadow-glow-brand",
                      "transition-transform hover:scale-[1.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    )}>
                    <Check size={12} strokeWidth={3} aria-hidden />
                    Paguei
                  </button>
                ))}
                {podeArrastar && (
                  <button type="button"
                    aria-label={`mover o cartão ${c.nome} na minha ordem: arraste, ou use as setas ← e →`}
                    onMouseDown={() => setArmado(c.nome)}
                    onMouseUp={() => setArmado(null)}
                    onKeyDown={e => {
                      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
                      e.preventDefault();
                      moverUmaCasa(c.nome, e.key === "ArrowLeft" ? -1 : 1);
                    }}
                    className={cn(
                      "rounded-md p-1 text-muted-foreground",
                      "cursor-grab transition-colors hover:bg-secondary hover:text-foreground active:cursor-grabbing",
                      "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    )}>
                    <GripVertical size={14} aria-hidden />
                  </button>
                )}
              </div>
            )}
            </div>
          );
        })}

        {estado.cartoes.length === 0 && (
          <div className="rounded-2xl bg-card p-4 hairline md:p-5">
            <EstadoVazio Icone={CreditCard}
              titulo="Nenhum cartão cadastrado"
              dica="Comece pelo botão “Cartão” lá em cima: nome, cor da marca e os dias do ciclo." />
          </div>
        )}
      </div>

      {/* A HERANÇA, EM NÚMEROS (spec 01/08, item 2). Uma escolha no cartão resolve o cartão
          inteiro, porque linha lançada nele herda a conta dele. O contador fica colado nos
          tiles, que é onde o rodapé de cada cartão já diz a conta: o número explica os
          rodapés que estão logo acima, em vez de virar tabela própria. */}
      {correntes.length > 0 && estado.cartoes.length > 0 && heranca.linhas > 0 && (
        <p className="nums txt-corpo leading-relaxed text-muted-foreground">
          {heranca.resolvidas} de {heranca.linhas}{" "}
          {heranca.linhas === 1 ? "linha de cartão já sabe" : "linhas de cartão já sabem"} de qual
          conta sai o dinheiro
          {heranca.cartoesSemConta > 0 ? (
            <>
              , e {heranca.cartoesSemConta}{" "}
              {heranca.cartoesSemConta === 1
                ? "cartão ainda não aponta a conta que paga"
                : "cartões ainda não apontam a conta que paga"}. Abra o cartão para declarar. O
              que ficar sem conta aparece no grupo “não classificado” do saldo, à mostra: é melhor
              você ver o que falta do que ver uma divisão bonita e errada.
            </>
          ) : (
            ". Todos os cartões já apontam a conta que paga."
          )}
        </p>
      )}

      <Bloco titulo="Ciclo das faturas" Icone={CreditCard} corIcone="hsl(var(--primary))"
        desc="cada barra vai do fechamento ao vencimento; o que você compra depois do fechamento cai na fatura seguinte">
        {ciclos.length > 0 ? (
          <GanttCiclos ciclos={ciclos} ndAnterior={ndAnterior} ndAtual={ndAtual}
            labelAnterior={mesLabel(estado, mesSel - 1)} labelAtual={mesLabel(estado, mesSel)}
            diaHoje={diaHoje} />
        ) : (
          <EstadoVazio Icone={CreditCard}
            titulo="Nenhum ciclo para desenhar neste mês"
            dica="O gantt precisa de cartões com fatura no mês e com os dias de fechamento e vencimento preenchidos. Complete o ciclo na lista ao lado." />
        )}
      </Bloco>
      </>)}

      {pagando && (
        <DialogoFatura
          aberto
          cartao={pagando.cartao}
          previsto={pagando.valor}
          avulsas={avulsasCartaoNoMes(estado, pagando.mi, pagando.cartao)}
          aoConfirmar={confirmarPagamento}
          aoFechar={() => setPagando(null)}
        />
      )}

      <Dialog open={aberto} onOpenChange={setAberto}>
        <DialogoDaCasa tamanho="padrao" marca="cartão">
          <DialogHeader>
            <DialogTitle>{novo ? "Novo cartão" : `Cartão ${alvo?.nome}`}</DialogTitle>
            <DialogDescription>
              Dias do mês em que a fatura fecha e em que ela é debitada e, se quiser, o limite total.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-1.5">
            <Label htmlFor="cartao-nome">Nome</Label>
            <Input id="cartao-nome" placeholder="ex.: Cartão principal" value={nome}
              onChange={e => setNome(e.target.value)} />
            {nomeRepetido && (
              <p className="txt-corpo text-warn">Já existe um cartão com esse nome.</p>
            )}
          </div>

          {/* A MARCA APOSENTOU O SELETOR DE COR (pedido dele, 12/08). Eram duas perguntas
              para a mesma resposta, e nada impedia escolher Nubank e pintar de laranja: o
              cadastro deixava mentir sobre a própria marca. Agora a cor SAI da marca e
              vale em todo lugar que desenha o cartão. */}
          <div className="space-y-1.5">
            <Label htmlFor="cartao-marca">Marca, opcional</Label>
            <SeletorDeMarca
              valor={marca}
              aoEscolher={setMarca}
              rotuloAcessivel="Marca do cartão"
              className="w-full"
            />
            <p className="txt-corpo text-muted-foreground">
              A logo e a cor do cartão saem daqui. Sem marca, o cartão fica com o
              monograma do nome sobre o cinza neutro.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="cartao-fecha">Fecha no dia</Label>
              <Input id="cartao-fecha" inputMode="numeric" className="nums" placeholder="ex.: 25"
                value={fecha} onChange={e => setFecha(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cartao-vence">Vence no dia</Label>
              <Input id="cartao-vence" inputMode="numeric" className="nums" placeholder="ex.: 1"
                value={vence} onChange={e => setVence(e.target.value)} />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="cartao-limite">Limite total (R$), opcional</Label>
            <InputMoeda id="cartao-limite" placeholder="ex.: 8.000,00"
              valor={limite} aoMudar={setLimite} />
            <p className="txt-corpo text-muted-foreground">
              Preenchido, o cartão ganha a barra de utilização: verde até 50%, âmbar até 80%, vermelho acima.
            </p>
          </div>

          {/* a mesma pergunta do bloco da tela, no lugar em que o cartão é configurado:
              o seletor é o MESMO componente e o escritor é a MESMA ação do contexto */}
          {correntes.length > 0 && (
            <div className="space-y-1.5">
              <Label>Conta que paga a fatura</Label>
              <SeletorDaConta
                valor={contaDaFatura}
                contas={correntes}
                rotulo="conta que paga a fatura deste cartão"
                aoEscolher={id => setContaDaFatura(id ?? SEM_CONTA)}
              />
              <p className="txt-corpo text-muted-foreground">
                Toda linha lançada neste cartão herda esta conta, e o saldo dela passa a mostrar a
                fatura saindo daqui. Em branco não é erro: a linha fica no “não classificado”.
              </p>
            </div>
          )}

          {!novo && alvo && (
            <div className="space-y-1.5">
              <Label>Posição na “Minha ordem”</Label>
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => moverUmaCasa(alvo.nome, -1)}
                  disabled={posNaMinhaOrdem < 1}
                  aria-label={`mover o cartão ${alvo.nome} uma posição para trás na minha ordem`}
                  className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground disabled:pointer-events-none disabled:opacity-40">
                  <ChevronUp size={16} aria-hidden />
                </button>
                <button type="button" onClick={() => moverUmaCasa(alvo.nome, 1)}
                  disabled={posNaMinhaOrdem < 0 || posNaMinhaOrdem >= nomesMinhaOrdem.length - 1}
                  aria-label={`mover o cartão ${alvo.nome} uma posição para frente na minha ordem`}
                  className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground disabled:pointer-events-none disabled:opacity-40">
                  <ChevronDown size={16} aria-hidden />
                </button>
                <span className="nums txt-corpo text-muted-foreground">
                  {posNaMinhaOrdem >= 0
                    ? `${posNaMinhaOrdem + 1}º de ${nomesMinhaOrdem.length}`
                    : "sem posição"}
                </span>
              </div>
              <p className="txt-corpo text-muted-foreground">
                Vale para a grade de cartões quando o seletor está em “Minha ordem”: é a alternativa a
                arrastar, para quem navega pelo teclado.
              </p>
            </div>
          )}

          <p className="txt-corpo leading-relaxed text-muted-foreground">
            Quando o dia cadastrado de fechamento é maior que o vencimento, o fechamento fica no mês anterior.
            Em meses curtos, usamos o último dia civil válido. Datas coincidentes aparecem como um marco, sem duração inventada.
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAberto(false)}>Cancelar</Button>
            <Button onClick={salvar} disabled={!podeSalvar}>
              {novo ? "Criar cartão" : "Salvar cartão"}
            </Button>
          </DialogFooter>
        </DialogoDaCasa>
      </Dialog>
      <ConfirmacaoFaturaPaga estado={estado} alteracoes={cadastroPendente?.alteracoes ?? []}
        aoCancelar={() => setCadastroPendente(null)}
        aoConfirmar={() => {
          if (!cadastroPendente) return;
          const { cartao, nomeAntigo, conta, alteracoes } = cadastroPendente;
          const atuais = alteracoesDoCadastro(cartao, nomeAntigo);
          if (atuais.length && JSON.stringify(atuais) !== JSON.stringify(alteracoes)) {
            setCadastroPendente({ ...cadastroPendente, alteracoes: atuais });
            return;
          }
          setCadastroPendente(null);
          gravarCadastro(cartao, nomeAntigo, conta);
        }} />
    </div>
  );
}
