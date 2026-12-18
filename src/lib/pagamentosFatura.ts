import { Cartao, CONTA_CORRENTE, EstadoOutliers } from "@/types/outliers";
import { cartaoDaChave, faturaPrevista } from "@/lib/fechamento";
import { renomearCartao } from "@/lib/cartoes";
import { avulsasDo, mesAlvoDaAvulsa } from "@/lib/avulsas";

/**
 * Uma fatura paga é fato de caixa. O legado omitia `valorReal` quando o número
 * confirmado batia no previsto. Pagamentos novos sempre registram o valor, para
 * nenhuma edição futura das compras reescrever quanto já saiu da conta.
 */
export function valorRealAoTickar(
  estado: EstadoOutliers, mi: number, chave: string, valorReal?: number,
): number | undefined {
  if (valorReal !== undefined) return valorReal;
  const cartao = cartaoDaChave(chave);
  if (cartao === null) return undefined;
  const jaGravado = estado.execucoes[mi]?.ticks[chave]?.valorReal;
  return jaGravado ?? faturaPrevista(estado, mi, cartao);
}

/**
 * Materializa o previsto anterior somente nas faturas realmente afetadas pela mutação.
 * Tique com `valorReal` explícito é intocável. Tique órfão cujo previsto anterior já era
 * zero não contém informação suficiente para reconstruir um pagamento e segue intacto.
 */
export function preservarPagamentosAoAlterarCompras(
  antes: EstadoOutliers, depois: EstadoOutliers,
): EstadoOutliers {
  // Converter uma compra entre plano e execução pode manter o total. Ainda assim,
  // congelar o pagamento da própria fatura preserva a proteção já oferecida no editor.
  const comprasAlteradas = new Set<string>();
  for (const [origem, destino] of [[antes, depois], [depois, antes]]) {
    const linhasDestino = new Map(destino.linhas.map(l => [l.id, l]));
    for (const l of origem.linhas) {
      if (l.onde === CONTA_CORRENTE || linhasDestino.get(l.id) === l) continue;
      for (const mi of Object.keys(l.valores)) comprasAlteradas.add(`${mi}\u0000${l.onde}`);
    }
    const avulsasDestino = new Map(avulsasDo(destino).map(a => [a.id, a]));
    for (const a of avulsasDo(origem)) {
      if (a.onde === CONTA_CORRENTE || avulsasDestino.get(a.id) === a) continue;
      comprasAlteradas.add(`${mesAlvoDaAvulsa(origem, a)}\u0000${a.onde}`);
    }
  }
  let execucoes = depois.execucoes;
  for (const [mes, anterior] of Object.entries(antes.execucoes)) {
    const mi = Number(mes);
    for (const [chave, tickAntes] of Object.entries(anterior.ticks)) {
      const cartao = cartaoDaChave(chave);
      if (cartao === null) continue;
      const tickDepois = execucoes[mi]?.ticks[chave];
      if (tickAntes.valorReal !== undefined || !tickDepois || tickDepois.valorReal !== undefined) continue;

      const valorAnterior = faturaPrevista(antes, mi, cartao);
      if (valorAnterior <= 0) continue;
      if (!comprasAlteradas.has(`${mi}\u0000${cartao}`)
        && Math.abs(faturaPrevista(depois, mi, cartao) - valorAnterior) < 0.005) continue;

      const ex = execucoes[mi];
      execucoes = {
        ...execucoes,
        [mi]: {
          ...ex,
          ticks: {
            ...ex.ticks,
            [chave]: { ...tickDepois, valorReal: valorAnterior },
          },
        },
      };
    }
  }
  return execucoes === depois.execucoes ? depois : { ...depois, execucoes };
}

/** A prévia da tela e a ação de contexto usam exatamente a mesma mutação. */
export function alterarCadastroCartao(
  estado: EstadoOutliers, dados: Cartao, nomeAnterior?: string,
): EstadoOutliers {
  const nome = dados.nome.trim();
  if (!nome) return estado;
  const anterior = nomeAnterior?.trim();
  let base = estado;
  if (anterior && anterior !== nome) {
    base = renomearCartao(estado, anterior, nome);
    if (base === estado) return estado;
  }
  const cartao = { ...dados, nome };
  const existe = base.cartoes.some(c => c.nome === nome);
  const cartoes = existe
    ? base.cartoes.map(c => c.nome === nome ? cartao : c)
    : [...base.cartoes, cartao];
  // Após reapontar os nomes, a fatura anterior ainda é calculável com o ciclo antigo.
  return preservarPagamentosAoAlterarCompras(base, { ...base, cartoes });
}
