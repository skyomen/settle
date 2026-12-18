// MIGRAÇÃO v4 (spec v2): natureza sugerida em toda linha, cadastro de familiares a
// partir das tags de Repasses e ciclo nos budgets.
//
// A promessa é a mesma da v3: NÃO MUDA UM CENTAVO DO PLANO. `resumoMes`, `saldoAte` e
// `curvaDiaria` saem idênticos antes e depois, em todos os meses do horizonte, e isso
// é provado mês a mês em `__tests__/migracaoV4.test.ts`. O que muda é vocabulário:
// a linha passa a DIZER o que é em vez de o motor adivinhar.

import { Avulsa, CicloBudget, EstadoOutliers, Familiar, Linha, REPASSES } from "@/types/outliers";
import { sugerirNatureza } from "@/lib/outliers";
import { idFamiliar } from "@/lib/familia";

/**
 * A LINHA E A AVULSA COMO CHEGAM DO JSON ANTIGO: ainda podem carregar a etiqueta
 * aposentada em 08/08 (frente E). O campo `tag` saiu do schema oficial junto com o
 * resto do sistema de etiquetas; SÓ a migração conhece esta forma, porque só ela lê
 * arquivo velho. Nenhum outro canto do app volta a enxergar uma tag.
 */
type LinhaComTag = Linha & { tag?: string };
type AvulsaComTag = Avulsa & { tag?: string };

/**
 * A AUSÊNCIA de `familiares` é o marcador de versão: v3 nunca gravou o campo, v4 grava
 * sempre, nem que seja lista vazia. Por isso a migração é idempotente sem precisar de
 * um número de versão no arquivo.
 */
export function ehV4(e: EstadoOutliers): boolean {
  return Array.isArray(e.familiares);
}

/** "<compra> (devolução)" e "<compra> (parcela)" têm o mesmo núcleo. */
function nucleo(descricao: string): string {
  return descricao.replace(/\s*\([^)]*\)\s*$/, "").trim().toLowerCase();
}

function semAcento(t: string): string {
  return t.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
}

/**
 * O vocabulário de devolução da planilha. Uma linha de "acerto" com o nome do familiar
 * (a soma das compras dele no mês) não espelha um gasto só: ela fecha o mês inteiro
 * daquela pessoa.
 */
const PADRAO_DEVOLUCAO = /\b(acerto|devolu|estorno|reembolso|ressarc)/i;

/**
 * As devoluções agregadas da planilha não têm tag, mas NOMEIAM o familiar na descrição.
 * Ganha o nome mais longo que aparecer como palavra inteira (o nome composto antes do
 * nome curto que ele contém).
 */
export function familiarNaDescricao(descricao: string, familiares: Familiar[]): string | undefined {
  const alvo = semAcento(descricao);
  let achado: Familiar | undefined;
  for (const f of familiares) {
    const nome = semAcento(f.nome).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    if (!new RegExp(`(^|[^a-z0-9])${nome}([^a-z0-9]|$)`).test(alvo)) continue;
    if (!achado || f.nome.length > achado.nome.length) achado = f;
  }
  return achado?.id;
}

function mesmosValores(a: Linha, b: Linha): boolean {
  const ka = Object.keys(a.valores);
  const kb = Object.keys(b.valores);
  if (ka.length !== kb.length) return false;
  return ka.every(k => a.valores[Number(k)] === b.valores[Number(k)]);
}

/** Familiares na ordem em que aparecem nas tags das linhas de Repasses Família. */
export function familiaresDasTags(linhas: Linha[]): Familiar[] {
  const nomes: string[] = [];
  for (const l of linhas as LinhaComTag[]) {
    if (l.categoria === REPASSES && l.tag && !nomes.includes(l.tag)) nomes.push(l.tag);
  }
  return nomes.map(nome => ({ id: idFamiliar(nome), nome }));
}

/**
 * Casa cada devolução cadastrada à mão com o gasto que ela espelha e grava `espelhoDe`.
 *
 * Três passes, do mais forte ao mais fraco: núcleo da descrição igual; mesmo calendário
 * de valores; e, para as devoluções AGREGADAS (as que dizem "acerto", "devolução",
 * "estorno"), uma âncora no primeiro gasto daquele familiar, já que elas não espelham
 * um lançamento e sim o mês inteiro da pessoa. Sobrando entrada que não parece
 * devolução nenhuma, ela é um item DIRETO a receber (um ganho direto do familiar) e
 * fica como está.
 */
function marcarEspelhos(linhas: Linha[]): void {
  const usadas = new Set<string>();
  for (const ent of linhas) {
    if (ent.tipo !== "Entrada" || !ent.familiar || ent.espelhoDe) continue;
    const doFamiliar = linhas.filter(s => s.tipo === "Saida" && s.familiar === ent.familiar);
    const livres = doFamiliar.filter(s => !usadas.has(s.id));
    const par = livres.find(s => nucleo(s.descricao) === nucleo(ent.descricao))
      ?? livres.find(s => mesmosValores(s, ent));
    if (par) {
      ent.espelhoDe = par.id;
      usadas.add(par.id);
      continue;
    }
    // âncora da devolução agregada: não consome o gasto, que segue disponível
    if (PADRAO_DEVOLUCAO.test(ent.descricao) && doFamiliar.length) ent.espelhoDe = doFamiliar[0].id;
  }
}

/**
 * Migração v3 para v4. Idempotente: um estado que já é v4 volta como veio.
 *
 * 1. toda linha sem natureza recebe a SUGERIDA (`naturezaSugerida: true`), para a UI da
 *    F2 pedir confirmação e zerar a marca num clique;
 * 2. as tags das linhas de Repasses viram o cadastro de familiares e as próprias linhas
 *    ganham `familiar`;
 * 3. as devoluções manuais ganham `espelhoDe` e param de contar duas vezes;
 * 4. todo budget sem ciclo passa a medir pelo mês-calendário. Seguir o fechamento de um
 *    cartão é escolha de quem tem o plano, feita no próprio budget, e não da migração.
 */
/**
 * VÍNCULO EXPLÍCITO (spec 08/08): a etiqueta perdeu o poder de vincular budget e
 * familiar; quem vincula é o CAMPO. Esta fixação escreve o campo em toda linha cujo
 * vínculo por nome funcionava até ontem, para nenhum número do dono se mover:
 *
 * - SAÍDA etiquetada com o nome de um budget e sem campo ganha `budget`. Entrada fica
 *   de fora de propósito: pela regra de 01/08 ela nunca abateu envelope por etiqueta
 *   (o caso do salário etiquetado com o nome de um budget), e ganhar o campo a faria começar a
 *   abater. Fixar congela o comportamento de hoje, nunca cria um novo.
 * - linha cuja etiqueta resolve para um familiar CADASTRADO e sem campo ganha
 *   `familiar`, exatamente como `familiarDaLinha` resolvia por nome.
 *
 * Idempotente e conservadora: estado sem nada a fixar volta na MESMA referência, e o
 * gate da regra de ouro (3.356 campos) prova que a fixação não move um centavo.
 */
export function fixarVinculos(e: EstadoOutliers): EstadoOutliers {
  // os `?? []` são defesa para arquivo cru chamado fora da corrente de migração; na
  // corrente, a v3 já normalizou os dois campos
  /* v8 ignore next 2 */
  const budgetPorNome = new Map((e.budgets ?? []).map(b => [b.nome.trim().toLowerCase(), b.id]));
  const familiaresCadastrados = new Set((e.familiares ?? []).map(f => f.id));
  let mudou = false;
  const linhas = e.linhas.map(l => {
    const tag = (l as LinhaComTag).tag?.trim();
    if (!tag) return l;
    let nova: Linha | null = null;
    if (l.budget === undefined && l.tipo === "Saida") {
      const id = budgetPorNome.get(tag.toLowerCase());
      if (id !== undefined) nova = { ...l, budget: id };
    }
    if (l.familiar === undefined) {
      const alvo = idFamiliar(tag);
      if (familiaresCadastrados.has(alvo)) nova = { ...(nova ?? l), familiar: alvo };
    }
    if (nova === null) return l;
    mudou = true;
    return nova;
  });
  return mudou ? { ...e, linhas } : e;
}

/**
 * A APOSENTADORIA DA ETIQUETA (spec 08/08, frente E): depois de `fixarVinculos`
 * materializar os vínculos, o campo `tag` DEIXA DE EXISTIR. A etiqueta nasceu como o
 * sistema de tags da planilha aposentada e virou redundância com risco: o vínculo
 * implícito por nome já custou um typo real (uma letra a menos no nome). Ficam os três
 * eixos explícitos: CATEGORIA classifica, BUDGET envelopa, FAMILIAR marca o repasse.
 *
 * NADA DO DONO SE PERDE, e a regra de preservação é esta:
 *
 * - tag que casa com o NOME de um budget ou de um familiar CADASTRADO é a
 *   classificação que os eixos já respondem: onde o vínculo era devido, a fixação
 *   acabou de gravar o campo (entrada etiquetada com nome de budget segue sem campo
 *   DE PROPÓSITO, regra de 01/08: ela nunca abateu envelope). Cai sem dobra.
 * - tag ÓRFÃ, a que não casa com eixo nenhum (um projeto, por exemplo), DOBRA NA
 *   DESCRIÇÃO no padrão que a própria planilha usava ("<tag> *<descrição>"): a busca
 *   textual continua achando o grupo e nenhum campo novo nasce no schema. A dobra só
 *   acontece quando a descrição AINDA NÃO contém o texto da tag, senão uma descrição
 *   que já cita a tag ganharia a tag repetida na frente, à toa.
 *
 * Idempotente e conservadora como a fixação: estado sem tag nenhuma volta na MESMA
 * referência, e a régua de ouro prova que dropar o campo não move um centavo.
 */
export function aposentarEtiquetas(e: EstadoOutliers): EstadoOutliers {
  // mesma defesa da fixação para arquivo cru chamado fora da corrente de migração
  /* v8 ignore next 2 */
  const budgetsPorNome = new Set((e.budgets ?? []).map(b => b.nome.trim().toLowerCase()));
  const familiaresCadastrados = new Set((e.familiares ?? []).map(f => f.id));
  const cobertaPelosEixos = (tag: string) =>
    budgetsPorNome.has(tag.toLowerCase()) || familiaresCadastrados.has(idFamiliar(tag));
  const dobrar = (tag: string, descricao: string) => {
    if (descricao.toLowerCase().includes(tag.toLowerCase())) return descricao;
    return descricao ? `${tag} *${descricao}` : tag;
  };
  let mudou = false;
  const linhas = e.linhas.map(l => {
    const { tag, ...limpa } = l as LinhaComTag;
    if (tag === undefined) return l;
    mudou = true;
    const nome = tag.trim();
    if (!nome || cobertaPelosEixos(nome)) return limpa;
    return { ...limpa, descricao: dobrar(nome, limpa.descricao) };
  });
  const avulsas = (e.avulsas ?? []).map(a => {
    const { tag, ...limpa } = a as AvulsaComTag;
    if (tag === undefined) return a;
    mudou = true;
    const nome = tag.trim();
    if (!nome || cobertaPelosEixos(nome)) return limpa;
    return { ...limpa, descricao: dobrar(nome, limpa.descricao ?? "") };
  });
  if (!mudou) return e;
  // `avulsas` ausente segue ausente: a aposentadoria não inventa campo no estado
  return { ...e, linhas, ...(e.avulsas ? { avulsas } : {}) };
}

export function migrarParaV4(e: EstadoOutliers): EstadoOutliers {
  // a fixação roda TAMBÉM para estado já v4: o arquivo vivo do dono é v4 e é nele que
  // os vínculos por etiqueta precisam virar campo antes de o campo `tag` ser dropado
  // logo em seguida; a ordem fixar -> aposentar é o que garante que nada se perde
  if (ehV4(e)) return aposentarEtiquetas(fixarVinculos(e));
  const familiares = familiaresDasTags(e.linhas);
  const idPorTag = new Map(familiares.map(f => [f.nome, f.id]));

  const linhas: Linha[] = e.linhas.map(l => {
    const nova: Linha = { ...l };
    const tag = (l as LinhaComTag).tag;
    if (!nova.natureza) {
      nova.natureza = sugerirNatureza(l);
      nova.naturezaSugerida = true;
    }
    if (nova.familiar === undefined && l.categoria === REPASSES) {
      nova.familiar = tag
        ? idPorTag.get(tag)
        // devolução agregada não tem tag, mas diz de quem é na descrição
        : (l.tipo === "Entrada" ? familiarNaDescricao(l.descricao, familiares) : undefined);
    }
    return nova;
  });
  marcarEspelhos(linhas);

  const calendario: CicloBudget = { tipo: "calendario" };
  const budgets = e.budgets.map(b => (b.ciclo ? b : { ...b, ciclo: calendario }));

  return aposentarEtiquetas(fixarVinculos({ ...e, familiares, linhas, budgets }));
}
