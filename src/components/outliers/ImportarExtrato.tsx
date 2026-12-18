import { cloneElement, isValidElement, useId, useMemo, useRef, useState, type ReactElement, type ReactNode } from "react";
import type { EstadoOutliers, InstrumentoExtrato } from "@/types/outliers";
import {
  candidatosDeVinculo, chaveDeOutraOcorrencia, chaveDoVinculo, dataDoExtrato, lerExtrato, LIMITE_BYTES_EXTRATO, linhasCSV,
  referenciaJaImportada, sugestaoCategoriaExtrato,
  type ExtratoLido, type ItemImportacaoExtrato, type ItemLidoExtrato, type LoteImportacaoExtrato, type MapeamentoCSV,
} from "@/lib/importacaoExtrato";
import type { FaturaPagaAfetada } from "@/lib/protecaoFaturaPaga";
import { contasParaTransferencia, pendenciasDeSaldoDaTransferencia } from "@/lib/transferencias";
import { categoriasDoEstado } from "@/lib/categorias";
import { hojeISO } from "@/lib/avulsas";
import { fmtBRLcent, mesIndexDaData, mesLabel } from "@/lib/outliers";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import InputMoeda from "@/components/outliers/InputMoeda";
import ConfirmacaoFaturaPaga from "@/components/outliers/ConfirmacaoFaturaPaga";
import { DialogoDaCasa } from "@/components/outliers/DialogoDaCasa";
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export interface ResultadoImportacaoExtrato {
  ok: boolean;
  erro?: string;
  resumo?: string;
  faturasAfetadas?: FaturaPagaAfetada[];
}

type Previa = Omit<ItemImportacaoExtrato, "tipo"> & {
  tipo: ItemImportacaoExtrato["tipo"] | "pendente";
  original: ItemLidoExtrato;
  selecionado: boolean;
  duplicado: boolean;
  outraOcorrencia?: boolean;
};

const selectClass = "h-10 w-full min-w-0 rounded-md border border-input bg-background px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
const mapaInicial: MapeamentoCSV = { separador: ";", cabecalho: true, data: 0, descricao: 1, valor: 2, convencao: "negativo-saida", decimal: "virgula" };
const TAMANHO_PAGINA = 10;

function Campo({ nome, children }: { nome: string; children: ReactNode }) {
  const id = useId();
  return <div className="grid min-w-0 gap-1.5 text-sm"><label htmlFor={id} className="font-medium">{nome}</label>{isValidElement(children) ? cloneElement(children as ReactElement<{ id?: string }>, { id }) : children}</div>;
}

function pendenciasDeConfirmacao(estado: EstadoOutliers, instrumento: InstrumentoExtrato, item: Previa) {
  if (instrumento.tipo !== "conta" || item.tipo !== "transferencia" || item.vinculoExistente || !item.contaDestino) return [];
  return pendenciasDeSaldoDaTransferencia(estado, {
    data: item.data,
    valor: item.valor,
    contaOrigem: item.direcao === "saida" ? instrumento.id : item.contaDestino,
    contaDestino: item.direcao === "saida" ? item.contaDestino : instrumento.id,
  });
}

export default function ImportarExtrato({ estado, aoAplicar }: {
  estado: EstadoOutliers;
  aoAplicar: (lote: LoteImportacaoExtrato, confirmarFaturasPagas?: boolean) => ResultadoImportacaoExtrato;
}) {
  const id = useId();
  const transferiveis = contasParaTransferencia(estado);
  const contas = transferiveis;
  const [instrumento, setInstrumento] = useState<InstrumentoExtrato | null>(null);
  const [arquivo, setArquivo] = useState<{ nome: string; bytes: ArrayBuffer }>();
  const [formato, setFormato] = useState<"ofx" | "csv">("ofx");
  const [encoding, setEncoding] = useState("utf-8");
  const [mapa, setMapa] = useState<MapeamentoCSV>(mapaInicial);
  const [extrato, setExtrato] = useState<ExtratoLido>();
  const [itens, setItens] = useState<Previa[]>([]);
  const [pagina, setPagina] = useState(0);
  const [erro, setErro] = useState<string>();
  const [sucesso, setSucesso] = useState<string>();
  const [lendo, setLendo] = useState(false);
  const [revisao, setRevisao] = useState(false);
  const [afetadas, setAfetadas] = useState<FaturaPagaAfetada[]>([]);
  const aplicando = useRef(false);
  const versaoLeitura = useRef(0);
  const versaoArquivo = useRef(0);
  const texto = useMemo(() => arquivo ? new TextDecoder(encoding).decode(arquivo.bytes) : "", [arquivo, encoding]);
  const amostra = useMemo(() => {
    if (formato !== "csv" || !texto) return [];
    try { return linhasCSV(texto, mapa.separador).slice(0, 4); } catch { return []; }
  }, [formato, texto, mapa.separador]);
  const colunas = amostra[0] ?? [];
  const categorias = categoriasDoEstado(estado);
  const selecionados = itens.filter(i => i.selecionado);
  const atuais = itens.slice(pagina * TAMANHO_PAGINA, (pagina + 1) * TAMANHO_PAGINA);
  const nomeInstrumento = instrumento?.tipo === "cartao" ? instrumento.id : contas.find(c => c.id === instrumento?.id)?.nome;
  const instrumentoInvestimento = instrumento?.tipo === "conta"
    && estado.contas?.some(c => c.id === instrumento.id && c.tipo === "investimento");

  function limparPrevia() { versaoLeitura.current++; setLendo(false); setExtrato(undefined); setItens([]); setPagina(0); setErro(undefined); setSucesso(undefined); }
  function atualizar(indice: number, patch: Partial<Previa>) {
    setItens(antes => antes.map((item, i) => i === indice ? { ...item, ...patch } : item));
    setErro(undefined); setSucesso(undefined);
  }
  async function abrirArquivo(file?: File) {
    limparPrevia(); setArquivo(undefined);
    const versao = ++versaoArquivo.current;
    if (!file) return;
    if (file.size > LIMITE_BYTES_EXTRATO) { setErro("Arquivo maior que 5 MB. Divida o extrato antes de importar."); return; }
    try {
      const bytes = await file.arrayBuffer();
      if (versao !== versaoArquivo.current) return;
      const cabecalho = new TextDecoder("utf-8").decode(bytes.slice(0, 500));
      setEncoding(/(?:CHARSET\s*:\s*1252|encoding\s*=\s*["'](?:windows-1252|ISO-8859-1))/i.test(cabecalho) ? "windows-1252" : "utf-8");
      setFormato(/\.csv$/i.test(file.name) ? "csv" : "ofx");
      setArquivo({ nome: file.name, bytes });
    } catch { setErro("Não foi possível abrir o arquivo local. Escolha o arquivo novamente."); }
  }
  async function analisar() {
    if (!instrumento || !arquivo) { setErro("Escolha o arquivo e a conta ou cartão de destino."); return; }
    setLendo(true); setErro(undefined); setSucesso(undefined);
    const versao = versaoLeitura.current;
    const resultado = await lerExtrato(texto, { formato, csv: mapa });
    if (versao !== versaoLeitura.current) return;
    setExtrato(resultado); setPagina(0);
    const vistas = new Set<string>();
    setItens(resultado.itens.map(original => {
      const duplicado = referenciaJaImportada(estado, instrumento, original.chaveOrigem) || vistas.has(original.chaveOrigem);
      vistas.add(original.chaveOrigem);
      return {
        original, referencia: { chave: original.chaveOrigem }, data: original.data, descricao: original.descricao,
        valor: original.valor, direcao: original.direcao,
        tipo: instrumentoInvestimento || instrumento.tipo === "cartao" && original.direcao === "entrada" ? "pendente" : original.direcao,
        categoria: "Sem categoria", selecionado: !duplicado, duplicado,
      };
    }));
    setLendo(false);
  }
  function erroDaPrevia(): string | undefined {
    if (!instrumento || !extrato) return "Analise o arquivo primeiro.";
    if (extrato.erros.length) return "Corrija o arquivo ou o mapeamento antes de continuar. Nenhum movimento foi importado.";
    if (extrato.origem && extrato.origem.tipo !== instrumento.tipo) return "O tipo do instrumento no OFX não corresponde ao destino escolhido.";
    if (!selecionados.length) return "Selecione pelo menos um movimento.";
    for (const i of selecionados) {
      const prefixo = `Registro ${i.original.linha}: `;
      if (i.tipo === "pendente") return instrumentoInvestimento
        ? prefixo + "escolha transferência ou ignorar para um movimento de conta de investimento."
        : prefixo + "escolha se o crédito do cartão é estorno ou pagamento de fatura.";
      if (instrumentoInvestimento && i.tipo !== "transferencia" && i.tipo !== "ignorar") {
        return prefixo + "em conta de investimento, escolha transferência ou ignorar. Receita, despesa e estorno exigem uma conta corrente.";
      }
      if (!dataDoExtrato(i.data) || i.data > hojeISO()) return prefixo + "use uma data válida até hoje. O extrato registra fatos realizados.";
      const mi = mesIndexDaData(estado, i.data);
      if (mi === null || mi < 0 || mi >= estado.config.totalMeses) return prefixo + "data fora do horizonte do plano.";
      if (!i.descricao.trim() || !Number.isFinite(i.valor) || i.valor <= 0) return prefixo + "informe descrição e valor maior que zero.";
      if (i.tipo === "transferencia" && (!i.contaDestino || i.contaDestino === instrumento.id)) return prefixo + "escolha a outra conta da transferência.";
      if (i.tipo === "transferencia" && instrumento.tipo === "conta") {
        const pendencias = pendenciasDeConfirmacao(estado, instrumento, i);
        if (pendencias.some(p => typeof i.confirmacoes?.[p.chave] !== "boolean")) {
          return prefixo + "confirme se cada transferência já estava incluída nos saldos informados exibidos abaixo.";
        }
      }
      if (i.tipo === "pagamento-fatura" && (!i.cartaoFatura || i.mesFatura === undefined)) return prefixo + "escolha a fatura existente que recebeu o pagamento.";
    }
  }
  function aplicar(confirmar = false) {
    if (aplicando.current) return;
    const problema = erroDaPrevia();
    if (problema) { setErro(problema); setRevisao(false); setAfetadas([]); return; }
    aplicando.current = true;
    try {
      const lote: LoteImportacaoExtrato = { instrumento: instrumento!, itens: selecionados.map(i => ({
        referencia: i.referencia, data: i.data, descricao: i.descricao.trim(), valor: i.valor,
        direcao: i.direcao, tipo: i.tipo as ItemImportacaoExtrato["tipo"],
        ...(i.outraOcorrencia ? { outraOcorrencia: true } : {}),
        ...(["entrada", "saida", "estorno"].includes(i.tipo) ? { categoria: i.categoria || "Sem categoria", ...(i.budgetId ? { budgetId: i.budgetId } : {}) } : {}),
        ...(i.tipo === "transferencia" ? { contaDestino: i.contaDestino,
          ...(i.confirmacoes ? { confirmacoes: i.confirmacoes } : {}) } : {}),
        ...(i.tipo === "pagamento-fatura" ? { cartaoFatura: i.cartaoFatura, mesFatura: i.mesFatura } : {}),
        ...(i.vinculoExistente ? { vinculoExistente: i.vinculoExistente } : {}),
      })) };
      const resultado = aoAplicar(lote, confirmar);
      setRevisao(false);
      if (!resultado.ok) {
        setAfetadas(resultado.faturasAfetadas ?? []);
        setErro(resultado.erro || "A importação não foi aplicada. Confira a prévia.");
        return;
      }
      setAfetadas([]); setErro(undefined);
      setSucesso(resultado.resumo || `${selecionados.length} movimentos tratados. As referências foram salvas com o plano.`);
      setItens(antes => antes.map(i => i.selecionado ? { ...i, selecionado: false, duplicado: true } : i));
    } finally { aplicando.current = false; }
  }
  function outraOcorrencia(indice: number) {
    const item = itens[indice];
    const usadas = [...(estado.importacoesExtrato ?? []).filter(r => r.instrumento.tipo === instrumento?.tipo && r.instrumento.id === instrumento.id).map(r => r.chave), ...itens.map(i => i.referencia.chave)];
    const chave = chaveDeOutraOcorrencia(item.referencia.chave, usadas);
    if (chave) atualizar(indice, { referencia: { chave }, duplicado: false, selecionado: true, outraOcorrencia: true });
  }

  return <section data-testid="importar-extrato" className="grid min-w-0 gap-5">
    <div><h2 className="font-display text-xl font-semibold">Importar extrato</h2>
      <p className="mt-1 text-sm text-muted-foreground">Abra um OFX ou CSV local em reais. Confira cada movimento antes de gravar. O arquivo bruto fica apenas nesta tela e não entra no backup.</p></div>
    <div className="grid min-w-0 gap-3 sm:grid-cols-2">
      <Campo nome="Arquivo OFX ou CSV"><Input id={`${id}-arquivo`} type="file" accept=".ofx,.qfx,.csv" onChange={e => void abrirArquivo(e.target.files?.[0])} className="h-auto min-w-0 py-2" /></Campo>
      <Campo nome="Conta ou cartão do extrato"><select className={selectClass} value={instrumento ? `${instrumento.tipo}:${instrumento.id}` : ""} onChange={e => {
        const [tipo, ...partes] = e.target.value.split(":");
        setInstrumento(tipo ? { tipo: tipo as InstrumentoExtrato["tipo"], id: partes.join(":") } : null); limparPrevia();
      }}><option value="">Escolha o destino</option><optgroup label="Contas em reais">{contas.map(c => <option key={c.id} value={`conta:${c.id}`}>{c.nome} ({c.tipo === "investimento" ? "investimento" : "corrente"})</option>)}</optgroup><optgroup label="Cartões">{estado.cartoes.map(c => <option key={c.nome} value={`cartao:${c.nome}`}>{c.nome}</option>)}</optgroup></select></Campo>
    </div>
    {arquivo && <>
      <div className="grid gap-3 sm:grid-cols-2"><Campo nome="Formato"><select className={selectClass} value={formato} onChange={e => { setFormato(e.target.value as "ofx" | "csv"); limparPrevia(); }}><option value="ofx">OFX</option><option value="csv">CSV</option></select></Campo>
        <Campo nome="Codificação do texto"><select className={selectClass} value={encoding} onChange={e => { setEncoding(e.target.value); limparPrevia(); }}><option value="utf-8">UTF-8</option><option value="windows-1252">Windows-1252 / Latin-1</option></select></Campo></div>
      {formato === "csv" && <fieldset className="grid min-w-0 gap-3 rounded-xl border border-border p-3"><legend className="px-1 font-medium">Colunas e direção do CSV</legend>
        <div className="grid gap-3 sm:grid-cols-2"><Campo nome="Separador"><select className={selectClass} value={mapa.separador} onChange={e => { setMapa({ ...mapa, separador: e.target.value as ";" | "," }); limparPrevia(); }}><option value=";">Ponto e vírgula (;)</option><option value=",">Vírgula (,)</option></select></Campo>
          <Campo nome="Formato dos valores"><select className={selectClass} value={mapa.decimal} onChange={e => { setMapa({ ...mapa, decimal: e.target.value as MapeamentoCSV["decimal"] }); limparPrevia(); }}><option value="virgula">1.234,56 (vírgula decimal)</option><option value="ponto">1,234.56 (ponto decimal)</option></select></Campo></div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={mapa.cabecalho} onChange={e => { setMapa({ ...mapa, cabecalho: e.target.checked }); limparPrevia(); }} />A primeira linha contém os nomes das colunas</label>
        {amostra.length > 0 && <div tabIndex={0} aria-label="Amostra do CSV com rolagem horizontal" className="max-w-full overflow-x-auto rounded-lg border border-border"><table className="w-full text-left text-xs"><tbody>{amostra.map((l, i) => <tr key={i}>{l.map((c, j) => <td key={j} className="max-w-60 whitespace-pre-wrap break-words border-b border-border p-2">{c}</td>)}</tr>)}</tbody></table></div>}
        <div className="grid gap-3 sm:grid-cols-3">{([['data', 'Coluna da data'], ['descricao', 'Coluna da descrição'], ['valor', 'Coluna do valor'], ['id', 'Identificador externo (opcional)'], ['direcao', 'Coluna da direção (opcional)']] as const).map(([campo, nome]) => <Campo key={campo} nome={nome}><select className={selectClass} value={mapa[campo] ?? ""} onChange={e => { setMapa({ ...mapa, [campo]: e.target.value === "" ? undefined : Number(e.target.value) }); limparPrevia(); }}><option value="">Escolha a coluna</option>{colunas.map((c, j) => <option key={j} value={j}>{j + 1}: {mapa.cabecalho ? c || "Sem nome" : `Coluna ${j + 1}`}</option>)}</select></Campo>)}</div>
        <Campo nome="Como identificar entradas e saídas"><select className={selectClass} value={mapa.convencao} onChange={e => { setMapa({ ...mapa, convencao: e.target.value as MapeamentoCSV["convencao"] }); limparPrevia(); }}><option value="negativo-saida">Valor negativo é saída; positivo é entrada ou crédito</option><option value="positivo-saida">Valor positivo é saída; negativo é entrada ou crédito</option><option value="coluna">A coluna de direção determina débito ou crédito</option></select></Campo>
        {mapa.convencao === "coluna" && <div className="grid gap-3 sm:grid-cols-2"><Campo nome="Texto de débito / saída"><Input value={mapa.debito ?? ""} onChange={e => { setMapa({ ...mapa, debito: e.target.value }); limparPrevia(); }} placeholder="Ex.: D" /></Campo><Campo nome="Texto de crédito / entrada"><Input value={mapa.credito ?? ""} onChange={e => { setMapa({ ...mapa, credito: e.target.value }); limparPrevia(); }} placeholder="Ex.: C" /></Campo></div>}
      </fieldset>}
      <Button type="button" disabled={!instrumento || lendo} onClick={() => void analisar()} className="justify-self-start">{lendo ? "Lendo arquivo…" : "Analisar extrato"}</Button>
    </>}
    {erro && <p role="alert" className="rounded-lg border border-destructive/40 p-3 text-sm text-destructive">{erro}</p>}
    {sucesso && <p role="status" className="rounded-lg border border-border p-3 text-sm">{sucesso}</p>}
    {extrato && <div className="grid min-w-0 gap-4">
      <div className="rounded-xl border border-border p-3 text-sm">
        <p className="break-words font-medium">Destino escolhido: {nomeInstrumento}</p>
        {extrato.origem && <p className="mt-1 break-words">Origem OFX: {extrato.origem.tipo === "cartao" ? "cartão" : "conta"} {extrato.origem.identificacao}{extrato.origem.banco ? ` · banco ${extrato.origem.banco}` : ""} · {extrato.origem.moeda || "moeda não informada"}</p>}
        {extrato.avisos.map(a => <p key={a} className="mt-2 text-muted-foreground">{a}</p>)}
        {extrato.erros.map((e, i) => <p role="alert" key={i} className="mt-2 text-destructive">{e}</p>)}
      </div>
      {itens.length > 0 && <>
        <div className="flex flex-wrap items-center justify-between gap-3"><p className="text-sm">{selecionados.length} selecionados de {itens.length} · {itens.filter(i => i.duplicado).length} já reconhecidos</p><Button type="button" variant="outline" onClick={() => setItens(antes => antes.map(i => ({ ...i, selecionado: selecionados.length > 0 ? false : !i.duplicado })))}>{selecionados.length > 0 ? "Desmarcar todos" : "Selecionar novos"}</Button></div>
        {atuais.map((item, pos) => {
          const indice = pagina * TAMANHO_PAGINA + pos;
          const sugestao = sugestaoCategoriaExtrato(estado, item.descricao);
          const vinculos = instrumento ? candidatosDeVinculo(estado, instrumento, item) : [];
          return <article key={`${item.original.linha}:${item.original.chaveOrigem}`} data-testid="extrato-movimento" className="grid min-w-0 gap-3 rounded-xl border border-border p-3 sm:p-4">
            <div className="flex flex-wrap items-center justify-between gap-2"><label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" checked={item.selecionado} disabled={item.duplicado} onChange={e => atualizar(indice, { selecionado: e.target.checked })} />Registro {item.original.linha}</label><span className="text-xs text-muted-foreground">{item.original.idExterno ? "Identificador bancário" : "Comparação por conteúdo"} · {item.original.tipoOriginal}</span></div>
            {item.duplicado && <div className="grid gap-2 text-sm"><p>Já reconhecido. Este movimento não será repetido.</p>{!item.original.idExterno && <Button type="button" variant="outline" className="h-auto justify-self-start whitespace-normal text-left" onClick={() => outraOcorrencia(indice)}>Confirmar que é outra transação idêntica</Button>}</div>}
            {item.outraOcorrencia && <p role="status" className="text-sm">Você confirmou uma ocorrência adicional com os mesmos dados. Ela será importada como outro movimento.</p>}
            <div className="grid gap-3 sm:grid-cols-2"><Campo nome={`Data do registro ${item.original.linha}`}><Input type="date" max={hojeISO()} value={item.data} onChange={e => atualizar(indice, { data: e.target.value, vinculoExistente: undefined, confirmacoes: undefined, outraOcorrencia: false })} /></Campo><Campo nome={`Valor do registro ${item.original.linha} (R$)`}><InputMoeda valor={item.valor} aoMudar={v => atualizar(indice, { valor: v ?? 0, vinculoExistente: undefined, confirmacoes: undefined, outraOcorrencia: false })} /></Campo></div>
            <Campo nome={`Descrição do registro ${item.original.linha}`}><Input value={item.descricao} onChange={e => atualizar(indice, { descricao: e.target.value })} /></Campo>
            <Campo nome={`Tipo do registro ${item.original.linha}`}><select className={selectClass} value={item.tipo} onChange={e => atualizar(indice, { tipo: e.target.value as Previa["tipo"], vinculoExistente: undefined, budgetId: undefined, confirmacoes: undefined, outraOcorrencia: false, ...(e.target.value === "pagamento-fatura" && instrumento?.tipo === "cartao" ? { cartaoFatura: instrumento.id } : {}) })}>
              <option value="pendente">Escolha o significado do movimento</option>
              {instrumento?.tipo === "conta" && !instrumentoInvestimento && item.direcao === "entrada" && <option value="entrada">Entrada na conta</option>}
              {item.direcao === "saida" && !instrumentoInvestimento && <option value="saida">{instrumento?.tipo === "cartao" ? "Despesa no cartão" : "Saída da conta"}</option>}
              {item.direcao === "entrada" && !instrumentoInvestimento && <option value="estorno">{instrumento?.tipo === "cartao" ? "Estorno / crédito na fatura" : "Estorno de uma despesa"}</option>}
              {instrumento?.tipo === "conta" && <option value="transferencia">Transferência entre minhas contas</option>}
              {!instrumentoInvestimento && (instrumento?.tipo === "cartao" && item.direcao === "entrada" || instrumento?.tipo === "conta" && item.direcao === "saida") && <option value="pagamento-fatura">Pagamento de fatura existente</option>}
              <option value="ignorar">Ignorar sem alterar valores ou confirmações</option>
            </select></Campo>
            <p className="text-xs text-muted-foreground">Direção original: {item.direcao === "entrada" ? "entrada / crédito" : "saída / débito"}. {item.tipo === "ignorar" ? "A referência ficará registrada como tratada, sem criar ou confirmar lançamento." : "A chave do extrato permanece a mesma ao editar esta prévia."}</p>
            {["entrada", "saida", "estorno"].includes(item.tipo) && <>
              <div className="grid gap-3 sm:grid-cols-2"><Campo nome={`Categoria do registro ${item.original.linha}`}><select className={selectClass} value={item.categoria} onChange={e => atualizar(indice, { categoria: e.target.value })}><option value="Sem categoria">Sem categoria</option>{categorias.filter(c => c !== "Sem categoria").map(c => <option key={c}>{c}</option>)}</select></Campo>
                {item.tipo !== "entrada" && <Campo nome={`Budget do registro ${item.original.linha}`}><select className={selectClass} value={item.budgetId ?? ""} onChange={e => atualizar(indice, { budgetId: e.target.value || undefined })}><option value="">Sem budget</option>{estado.budgets.map(b => <option key={b.id} value={b.id}>{b.nome}</option>)}</select></Campo>}</div>
              {sugestao && <div className="grid gap-1.5 text-xs text-muted-foreground"><p>{sugestao.origem}</p><Button type="button" variant="outline" className="h-auto justify-self-start whitespace-normal" onClick={() => atualizar(indice, { categoria: sugestao.categoria })}>Usar categoria: {sugestao.categoria}</Button></div>}
            </>}
            {item.tipo === "transferencia" && <Campo nome={`Outra conta do registro ${item.original.linha}`}><select className={selectClass} value={item.contaDestino ?? ""} onChange={e => atualizar(indice, { contaDestino: e.target.value, vinculoExistente: undefined, confirmacoes: undefined, outraOcorrencia: false })}><option value="">Escolha a {item.direcao === "entrada" ? "origem" : "destino"}</option>{transferiveis.filter(c => c.id !== instrumento?.id).map(c => <option key={c.id} value={c.id}>{c.nome} ({c.tipo === "investimento" ? "investimento" : "corrente"})</option>)}</select></Campo>}
            {instrumento && pendenciasDeConfirmacao(estado, instrumento, item).map(p => <Campo key={p.chave} nome={`Saldo informado de ${p.nome} em ${p.data ?? mesLabel(estado, p.mi)}: a transferência já estava incluída?`}><select className={selectClass} value={item.confirmacoes?.[p.chave] === undefined ? "" : String(item.confirmacoes[p.chave])} onChange={e => {
              const confirmacoes = { ...item.confirmacoes };
              if (e.target.value === "") delete confirmacoes[p.chave];
              else confirmacoes[p.chave] = e.target.value === "true";
              atualizar(indice, { confirmacoes });
            }}><option value="">Escolha sim ou não</option><option value="true">Sim, já estava incluída</option><option value="false">Não, ainda não estava incluída</option></select></Campo>)}
            {item.tipo === "pagamento-fatura" && <div className="grid gap-3 sm:grid-cols-2"><Campo nome={`Cartão pago no registro ${item.original.linha}`}><select className={selectClass} value={item.cartaoFatura ?? ""} onChange={e => atualizar(indice, { cartaoFatura: e.target.value })}><option value="">Escolha o cartão</option>{estado.cartoes.filter(c => instrumento?.tipo !== "cartao" || c.nome === instrumento.id).map(c => <option key={c.nome} value={c.nome}>{c.nome}</option>)}</select></Campo><Campo nome={`Mês da fatura do registro ${item.original.linha}`}><select className={selectClass} value={item.mesFatura ?? ""} onChange={e => atualizar(indice, { mesFatura: e.target.value === "" ? undefined : Number(e.target.value) })}><option value="">Escolha a fatura</option>{Array.from({ length: estado.config.totalMeses }, (_, mi) => <option key={mi} value={mi}>{mesLabel(estado, mi)}</option>)}</select></Campo></div>}
            {vinculos.length > 0 && <div className="grid gap-2"><p className="text-sm">Há {vinculos.length} registro(s) compatível(is) por data, valor e instrumento. Confira para evitar duplicação{item.tipo === "transferencia" ? " da segunda ponta" : ""}.</p><Campo nome={`Vincular e confirmar existente no registro ${item.original.linha}`}><select className={selectClass} value={item.vinculoExistente ? chaveDoVinculo(item.vinculoExistente) : ""} onChange={e => atualizar(indice, { vinculoExistente: vinculos.find(v => v.chave === e.target.value)?.vinculo, confirmacoes: undefined })}><option value="">Criar um novo movimento</option>{vinculos.map(v => <option key={v.chave} value={v.chave}>{v.nome}</option>)}</select></Campo></div>}
          </article>;
        })}
        {itens.length > TAMANHO_PAGINA && <nav aria-label="Páginas da prévia" className="flex flex-wrap items-center justify-between gap-2"><Button type="button" variant="outline" disabled={pagina === 0} onClick={() => setPagina(p => p - 1)}>Anterior</Button><span className="text-sm">Página {pagina + 1} de {Math.ceil(itens.length / TAMANHO_PAGINA)}</span><Button type="button" variant="outline" disabled={(pagina + 1) * TAMANHO_PAGINA >= itens.length} onClick={() => setPagina(p => p + 1)}>Próxima</Button></nav>}
        <Button type="button" disabled={!selecionados.length || extrato.erros.length > 0} onClick={() => { const problema = erroDaPrevia(); if (problema) setErro(problema); else { setErro(undefined); setRevisao(true); } }} className="h-auto justify-self-start whitespace-normal">Revisar {selecionados.length} movimento(s) selecionado(s)</Button>
      </>}
    </div>}
    <Dialog open={revisao} onOpenChange={setRevisao}><DialogoDaCasa marca="extrato"><DialogHeader><DialogTitle>Confirmar importação do extrato?</DialogTitle><DialogDescription>Confira o destino e os tipos. O lote será gravado inteiro ou nenhuma alteração será aplicada.</DialogDescription></DialogHeader>
      <div className="grid gap-2 text-sm"><p className="break-words font-medium">{nomeInstrumento} · {selecionados.length} movimento(s)</p>{[...new Set(selecionados.map(i => i.tipo))].map(tipo => <p key={tipo}>{({ entrada: "Entradas", saida: "Despesas", estorno: "Estornos / créditos", transferencia: "Transferências", "pagamento-fatura": "Pagamentos de fatura", ignorar: "Ignorados", pendente: "Pendentes" })[tipo]}: {selecionados.filter(i => i.tipo === tipo).length} · {fmtBRLcent(selecionados.filter(i => i.tipo === tipo).reduce((s, i) => s + i.valor, 0))}</p>)}
        <p className="text-muted-foreground">Vínculos confirmam registros existentes. Ignorados apenas guardam a referência. Pagamentos de fatura preservam a compra e registram o pagamento na fatura escolhida.</p></div>
      <DialogFooter><Button type="button" variant="ghost" onClick={() => setRevisao(false)}>Voltar à prévia</Button><Button type="button" onClick={() => aplicar()}>Confirmar importação</Button></DialogFooter>
    </DialogoDaCasa></Dialog>
    <ConfirmacaoFaturaPaga estado={estado} alteracoes={afetadas} aoCancelar={() => setAfetadas([])} aoConfirmar={() => aplicar(true)} />
  </section>;
}
