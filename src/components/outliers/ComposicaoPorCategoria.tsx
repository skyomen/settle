// A ABA "POR CATEGORIA" DA TELA BUDGETS (08/08).
//
// Budget e categoria respondem perguntas diferentes, e por isso viram duas abas e não
// dois blocos: budget é "quanto posso gastar em quê", um envelope que o dono cria quando
// quer; categoria é "em que isto foi", um carimbo que TODA linha já tem. Quem nunca
// criou budget nenhum continua tendo 136 linhas classificadas, e é por isso que esta aba
// aparece mesmo sem envelope nenhum.
//
// A ROSCA É O RESUMO, AS BARRAS SÃO A VARREDURA. A rosca desenha as oito maiores mais
// uma fatia "outras", porque a paleta da casa tem oito cores e repetir cor numa rosca é
// convidar a ler errado. As barras logo ao lado mostram TODAS, uma a uma, na mesma ordem
// e na mesma cor: quem quer o retrato olha a rosca, quem quer o item desce a lista.

import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAbrirRecorte } from "@/hooks/useAbrirRecorte";
import { useMemoriaNavegacao } from "@/contexts/memoriaNavegacao";
import { ChevronDown, Layers, PieChart, TrendingDown } from "lucide-react";
import { EstadoOutliers, RESERVA_BUDGET } from "@/types/outliers";
import { fmtBRL, mesLongo } from "@/lib/outliers";
import {
  composicaoPorCategoria, composicaoPorGrupo, type GrupoDaComposicao,
} from "@/lib/composicao";
import { ICONE_DO_GRUPO } from "@/lib/categoriasPadrao";
import { fmtBRL as fmtDinheiro } from "@/lib/outliers";
import { cn } from "@/lib/utils";
import { Bloco, EstadoVazio, StatCard } from "@/components/outliers/primitives";
import { Donut, FatiaDonut, HBars } from "@/components/outliers/charts";
import { CORES_BUDGET } from "@/components/outliers/paletaBudgets";
import { NumeroQueConta } from "@/components/outliers/NumeroQueConta";

/** A fatia que junta o que não coube na paleta: cinza da casa, nunca uma cor de marca. */
const COR_OUTRAS = "hsl(var(--muted-foreground))";

/**
 * A porcentagem dita sem mentir de arredondamento: uma categoria de 0,4% existe e não
 * pode aparecer como "0% do mês", que soletra "não gastei nada aqui".
 */
function pctDoMes(fracao: number): string {
  const pct = fracao * 100;
  if (pct > 0 && pct < 1) return "menos de 1% do mês";
  return `${Math.round(pct)}% do mês`;
}

/**
 * UMA CATEGORIA PAI NA LISTA, com as filhas dobradas dentro dela.
 *
 * A barra mede o grupo contra o MAIOR GRUPO do mês, e não contra o total: com 16 grupos,
 * medir contra o total deixaria quase todas as barras invisíveis, e barra que não se vê
 * não compara nada. O número em reais e a porcentagem ao lado é que dizem o tamanho
 * absoluto; a barra serve para o olho ordenar.
 *
 * A MAIOR JÁ NASCE ABERTA. Ela é a resposta que a pessoa veio buscar em nove de cada dez
 * visitas, e obrigar um clique para ver o que puxou o mês seria esconder a manchete.
 */
function LinhaDeGrupo({ grupo, cor, maior, aberturaInicial, aoAbrir }: {
  grupo: GrupoDaComposicao;
  cor: string;
  maior: number;
  aberturaInicial: boolean;
  aoAbrir: (categoria: string) => void;
}) {
  const memoria = useMemoriaNavegacao();
  const chave = `grupo-categoria-${grupo.id}`;
  const [aberto, setAberto] = useState(() => memoria.ler<boolean>(chave) ?? aberturaInicial);
  useEffect(() => { memoria.guardar(chave, aberto); }, [memoria, chave, aberto]);
  const icone = ICONE_DO_GRUPO[grupo.id];
  const largura = maior > 0 ? Math.max((grupo.valor / maior) * 100, 2) : 0;

  return (
    <div className="overflow-hidden rounded-xl hairline">
      <button
        type="button"
        onClick={() => setAberto(!aberto)}
        aria-expanded={aberto}
        className="w-full px-3 py-2.5 text-left transition-colors hover:bg-accent/40"
      >
        <div className="flex min-w-0 items-center gap-2">
          {icone
            ? <span className="shrink-0 text-[14px] leading-none" aria-hidden>{icone}</span>
            : <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: cor }} aria-hidden />}
          <span className="min-w-0 flex-1 truncate txt-corpo font-medium">{grupo.nome}</span>
          <span className="nums shrink-0 txt-corpo font-semibold">{fmtDinheiro(grupo.valor)}</span>
          <ChevronDown
            size={15}
            className={cn(
              "shrink-0 text-muted-foreground transition-transform duration-200",
              aberto && "rotate-180",
            )}
            aria-hidden
          />
        </div>
        <div className="mt-1.5 flex items-center gap-2">
          <span className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-secondary/50" aria-hidden>
            <span className="block h-full rounded-full" style={{ width: `${largura}%`, background: cor }} />
          </span>
          <span className="nums shrink-0 txt-secundario text-muted-foreground">
            {pctDoMes(grupo.fracao)}
            {grupo.itens.length > 1 && ` · ${grupo.itens.length} subcategorias`}
          </span>
        </div>
      </button>

      {aberto && (
        <div className="border-t border-border/50 px-3 py-2" style={{ background: "hsl(var(--secondary) / .14)" }}>
          <HBars
            itens={grupo.itens.map(f => ({
              label: f.categoria,
              valor: f.valor,
              cor,
              sub: pctDoMes(f.fracao),
              aoClicar: () => aoAbrir(f.categoria),
              rotuloAcao: `Detalhar ${f.categoria}`,
              idAcao: `categoria-${encodeURIComponent(f.categoria)}`,
            }))}
            vazio="Nada aqui neste mês."
          />
        </div>
      )}
    </div>
  );
}

export default function ComposicaoPorCategoria({ estado, mi }: {
  estado: EstadoOutliers;
  mi: number;
}) {
  const abrirRecorte = useAbrirRecorte("Budgets por categoria");
  const navigate = useNavigate();
  const abrirCategoria = (categoria: string) => {
    const prefixo = `${RESERVA_BUDGET}: `;
    if (categoria.startsWith(prefixo)) {
      const budget = estado.budgets.find(b => b.nome === categoria.slice(prefixo.length));
      navigate("/budgets", { state: { budgetId: budget?.id } });
    } else abrirRecorte({ mi, titulo: `Composição de ${categoria}`, categorias: [categoria], despesas: true });
  };
  const comp = useMemo(() => composicaoPorCategoria(estado, mi), [estado, mi]);
  /**
   * OS DOIS NÍVEIS (pedido dele, 11/08): "não está dividido por Categoria e
   * Subcategoria". Com 104 subcategorias, a lista corrida deixou de responder "em que o
   * mês foi" e virou um extrato de 40 barras; a categoria pai é a resposta curta, e a
   * subcategoria continua a um clique para quem quiser o detalhe.
   *
   * As duas visões leem a MESMA `composicaoPorCategoria`, então a rosca ao lado e esta
   * lista somam o mesmo total: agrupar é olhar por cima, não recontar.
   */
  const dois = useMemo(() => composicaoPorGrupo(estado, mi), [estado, mi]);
  const mes = mesLongo(estado, mi);

  /** a mesma cor para a mesma categoria na rosca e na barra: a ordem é que manda */
  const corDe = useMemo(() => {
    const mapa = new Map<string, string>();
    comp.topo.forEach((f, i) => mapa.set(f.categoria, CORES_BUDGET[i % CORES_BUDGET.length]));
    return (categoria: string) => mapa.get(categoria) ?? COR_OUTRAS;
  }, [comp.topo]);

  const fatias = useMemo<FatiaDonut[]>(() => {
    const topo = comp.topo.map(f => ({ label: f.categoria, valor: f.valor, cor: corDe(f.categoria) }));
    if (!comp.outras) return topo;
    return [...topo, {
      label: `outras ${comp.outras.quantas} categorias`,
      valor: comp.outras.valor,
      cor: COR_OUTRAS,
    }];
  }, [comp.topo, comp.outras, corDe]);

  const maior = comp.itens[0];
  const temAbatimentos = comp.abatimentos.length > 0;

  if (comp.itens.length === 0 && !temAbatimentos) {
    return (
      <Bloco Icone={PieChart} corIcone="hsl(var(--info))"
        titulo={`Composição de ${mes}`}
        desc="despesas e reservas do mês de pagamento, agrupadas por categoria">
        <EstadoVazio Icone={PieChart}
          titulo={`Nenhuma saída em ${mes}`}
          dica="A composição nasce sozinha do plano: toda linha de saída já tem categoria, e a soma delas aparece aqui assim que o mês tiver movimento." />
      </Bloco>
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard Icone={TrendingDown} corIcone="hsl(var(--warning))"
          rotulo={`${temAbatimentos ? "Saídas líquidas" : "Saídas"} de ${mes}`}
          valor={<NumeroQueConta valor={comp.total} />}
          sub={temAbatimentos
            ? "categorias positivas menos créditos e abatimentos, com repasses de fora"
            : "despesas e reservas do mês, sem repasses da família"} />
        {maior && (
          <StatCard Icone={PieChart} corIcone="hsl(var(--primary))"
            rotulo="Maior categoria"
            valor={<NumeroQueConta valor={maior.valor} />}
            sub={<>{maior.categoria}, {pctDoMes(maior.fracao)}</>} />
        )}
        {maior && (
          <StatCard Icone={Layers} corIcone="hsl(var(--info))"
            rotulo="Categorias com gasto"
            valor={String(comp.itens.length)}
            sub={comp.itens.length === 1
              ? "uma só carrega as saídas positivas"
              : `a menor delas é ${comp.itens[comp.itens.length - 1].categoria}`} />
        )}
      </div>

      {maior && (
        <div className="grid items-start gap-4 lg:grid-cols-3">
          <Bloco className="lg:col-span-2" Icone={Layers} corIcone="hsl(var(--info))"
            titulo="Por categoria, e dentro dela as subcategorias"
            desc="abra um grupo e toque na subcategoria para ver os lançamentos; reservas abrem o budget correspondente">
            <div className="space-y-1.5">
              {dois.grupos.map((g, i) => (
                <LinhaDeGrupo
                  key={g.id}
                  grupo={g}
                  cor={CORES_BUDGET[i % CORES_BUDGET.length]}
                  maior={dois.grupos[0].valor}
                  aberturaInicial={i === 0}
                  aoAbrir={abrirCategoria}
                />
              ))}
            </div>
          </Bloco>

          <Bloco Icone={PieChart} corIcone="hsl(var(--primary))"
            titulo={`Composição de ${mes}`}
            desc={temAbatimentos
              ? "as fatias mostram categorias com saldo positivo antes dos abatimentos listados abaixo"
              : "as oito maiores ganham cor própria e o resto vira uma fatia só; a rosca inteira é o total de saídas do mês"}>
            <Donut
              fatias={fatias}
              total={comp.totalPositivo}
              rotuloCentro={temAbatimentos ? "saldo positivo" : "em saídas"}
              rotuloTooltip="composição do mês"
              vazio={`Nenhuma saída em ${mes}.`}
            />
          </Bloco>
        </div>
      )}

      {temAbatimentos && (
        <Bloco Icone={TrendingDown} corIcone="hsl(var(--success))"
          titulo="Créditos e abatimentos"
          desc="reduzem o total líquido e ficam fora da rosca, porque uma fatia não representa valor negativo">
          <ul className="space-y-2">
            {comp.abatimentos.map(item => (
              <li key={item.categoria} className="flex items-center justify-between gap-3 txt-corpo">
                <button type="button" onClick={() => abrirCategoria(item.categoria)} className="min-h-11 min-w-0 rounded text-left underline decoration-border underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{item.categoria}</button>
                <span className="nums shrink-0 font-semibold text-success">{fmtDinheiro(item.valor)}</span>
              </li>
            ))}
          </ul>
        </Bloco>
      )}

      <p className="px-1 txt-corpo leading-relaxed text-muted-foreground">
        {temAbatimentos ? (
          <>As categorias com saldo positivo somam <b className="nums text-foreground">{fmtBRL(comp.totalPositivo)}</b>.
            Créditos e abatimentos levam o total líquido a <b className="nums text-foreground">{fmtBRL(comp.total)}</b>.</>
        ) : (
          <>A rosca fecha com <b className="nums text-foreground">{fmtBRL(comp.total)}</b>, que é o
            total de saídas de {mes}.</>
        )}{" "}Ela inclui linhas do plano, lançamentos, ajustes e reservas do mês de pagamento. Parte desse total ainda é previsão.
        O pagamento confirmado de uma fatura pode diferir da soma das compras. Repasse da
        família fica de fora de propósito, porque é dinheiro que passa e não gasto de vocês;
        ele tem a tela dele. Entrada também não entra: composição de saída só fala de saída.
      </p>
    </div>
  );
}
