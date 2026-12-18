// O RELATÓRIO DO MÊS exportável como imagem: a visão mensal de um familiar, bonita o
// bastante para ir direto ao WhatsApp do familiar. O preview é 100% estilos inline
// (nenhuma classe), de propósito: na exportação o nó é serializado para dentro de um
// SVG com foreignObject e desenhado num canvas, onde nenhum stylesheet do app
// existe. Tudo offline, sem dependência: XMLSerializer + Image + canvas.toDataURL.
//
// RV-F3B: a pele agora é a da identidade nova (petróleo + menta), fixa e
// independente do tema: a imagem que chega no WhatsApp é a mesma para quem usa light
// ou dark. Fontes do sistema de propósito: webfont não carrega dentro do SVG
// serializado, então o wordmark vai em peso e cor, não em Sora.

import { CSSProperties, useMemo, useRef, useState } from "react";
import { Copy, Download } from "lucide-react";
import qrcode from "qrcode-generator";
import { DadosDeCobranca, payloadPix } from "@/lib/pix";
import {
  Dialog, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { DialogoDaCasa } from "@/components/outliers/DialogoDaCasa";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/sonner";
// centavos como no resto da Família (14/08): este relatório é o que ele MANDA para o
// familiar cobrar, e um valor arredondado aqui vira Pix errado do outro lado
import { fmtBRLcent } from "@/lib/outliers";
import { DadosRelatorio, fmtDataCurta, fraseDoStatus, nomeArquivoRelatorio } from "@/lib/relatorio";

// paleta própria do relatório: os hex da identidade nova (o SVG serializado não
// enxerga os tokens do app, então os valores vivem aqui, congelados)
const TXT = "#F4F1EA";
const MUT = "#A8BBC0";
const MENTA = "#3EE0AE";
const MINT = "#3EE0AE";
const FIO = "1px solid rgba(244, 241, 234, 0.10)";
const FONTE = "'Segoe UI', 'Helvetica Neue', Arial, sans-serif";

const ESCALA_PNG = 2;

/**
 * O QR do código Pix, como data URI.
 *
 * A biblioteca (`qrcode-generator`, sem dependências) entra aqui e em nenhum outro lugar:
 * o que o app conhece é uma string em, uma imagem out. Versão 0 é "escolha a menor que
 * couber", e a correção de erro M é a do meio, que é o que o manual do Pix recomenda: L
 * quebra com o dedo em cima do celular, H infla o desenho e come a área útil.
 *
 * `createDataURL` devolve um GIF embutido, e é justamente por ser uma IMAGEM que ele serve:
 * o relatório é serializado para dentro de um `foreignObject` na hora de virar PNG, e ali
 * um `<img>` com data URI atravessa inteiro, enquanto um `<svg>` aninhado ou uma grade de
 * divs viraria loteria de navegador.
 */
function qrDataUri(texto: string): string {
  const qr = qrcode(0, "M");
  qr.addData(texto);
  qr.make();
  // 4 px por módulo e margem de 2: legível pela câmera nos 96 px do relatório
  return qr.createDataURL(4, 2);
}

/**
 * Serializa o nó do preview num SVG com foreignObject e rasteriza em canvas na
 * escala 2x. Nenhuma requisição de rede acontece: o SVG entra no <img> como data
 * URI e o canvas sai como data URI ou Blob. É o MESMO pipeline para o Baixar PNG
 * e para o Copiar imagem (RF-C, item 4): só a saída muda.
 */
async function rasterizarNo(no: HTMLElement): Promise<HTMLCanvasElement> {
  const caixa = no.getBoundingClientRect();
  const w = Math.ceil(caixa.width);
  const h = Math.ceil(caixa.height);

  const clone = no.cloneNode(true) as HTMLElement;
  clone.setAttribute("xmlns", "http://www.w3.org/1999/xhtml");
  clone.style.width = `${w}px`;
  const xml = new XMLSerializer().serializeToString(clone);

  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w * ESCALA_PNG}" height="${h * ESCALA_PNG}" ` +
    `viewBox="0 0 ${w} ${h}"><foreignObject width="${w}" height="${h}">${xml}</foreignObject></svg>`;

  const img = new Image();
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error("o navegador não conseguiu rasterizar o preview"));
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  });

  const canvas = document.createElement("canvas");
  canvas.width = w * ESCALA_PNG;
  canvas.height = h * ESCALA_PNG;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas 2d indisponível neste navegador");
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas;
}

/** O contrato mínimo de canvas que a esteira usa: é o que o teste unitário aperta. */
export interface CanvasComImagem {
  toDataURL(tipo: string): string;
  toBlob(cb: (blob: Blob | null) => void, tipo?: string): void;
}

function baixarCanvas(canvas: CanvasComImagem, nomeArquivo: string): void {
  const a = document.createElement("a");
  a.href = canvas.toDataURL("image/png");
  a.download = nomeArquivo;
  a.click();
}

export async function exportarNoComoPNG(no: HTMLElement, nomeArquivo: string): Promise<void> {
  baixarCanvas(await rasterizarNo(no), nomeArquivo);
}

export type ResultadoCopia = "copiado" | "baixado";

/**
 * canvas.toBlob -> navigator.clipboard.write com ClipboardItem image/png. Sem a
 * API ou com a permissão negada, o FALLBACK baixa o mesmo PNG em silêncio e o
 * chamador avisa no toast: ninguém fica sem a imagem.
 */
export async function copiarCanvasComoImagem(
  canvas: CanvasComImagem, nomeArquivo: string,
): Promise<ResultadoCopia> {
  try {
    if (typeof ClipboardItem === "undefined" || !navigator.clipboard?.write) {
      throw new Error("clipboard de imagem indisponível neste navegador");
    }
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(b => (b ? resolve(b) : reject(new Error("toBlob veio vazio"))), "image/png");
    });
    await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
    return "copiado";
  } catch {
    baixarCanvas(canvas, nomeArquivo);
    return "baixado";
  }
}

export async function copiarNoComoImagem(
  no: HTMLElement, nomeArquivo: string,
): Promise<ResultadoCopia> {
  return copiarCanvasComoImagem(await rasterizarNo(no), nomeArquivo);
}

function Pill({ children, cor = MENTA }: { children: string; cor?: string }) {
  return (
    <span style={{
      display: "inline-block", padding: "2px 9px", borderRadius: 999,
      background: "rgba(62, 224, 174, 0.14)", color: cor,
      fontSize: 10.5, fontWeight: 700, whiteSpace: "nowrap",
    }}>
      {children}
    </span>
  );
}

function LinhaTotal({ rotulo, valor, cor = TXT }: {
  rotulo: string; valor: string; cor?: string;
}) {
  return (
    <div style={{
      display: "flex", alignItems: "baseline", justifyContent: "space-between",
      gap: 12, padding: "4px 0",
    }}>
      <span style={{ fontSize: 12, color: MUT }}>{rotulo}</span>
      <span style={{
        fontSize: 13, fontWeight: 700, color: cor,
        fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap",
      }}>
        {valor}
      </span>
    </div>
  );
}

/** O QR e o valor que ele cobra; ausente quando não há chave ou não há o que cobrar. */
interface PixDaCobranca {
  /** o BR Code, o mesmo texto do copia e cola */
  codigo: string;
  /** o QR já desenhado, como data URI */
  qr: string;
  valor: number;
}

/** O corpo do relatório: só estilos inline, pronto para a serialização do export. */
function CorpoRelatorio({ dados, geradoEm, pix }: {
  dados: DadosRelatorio;
  geradoEm: string;
  pix?: PixDaCobranca;
}) {
  const estiloContainer: CSSProperties = {
    boxSizing: "border-box", width: "100%", maxWidth: 420, overflow: "hidden",
    background: "linear-gradient(160deg, #0B3C4D 0%, #091C24 80%)",
    border: "1px solid rgba(244, 241, 234, 0.12)",
    borderRadius: 24, color: TXT, fontFamily: FONTE, lineHeight: 1.35,
  };
  return (
    <div style={estiloContainer} data-relatorio-cobranca>
      {/* faixa da marca: wordmark Settle sobre um banho de menta que se esvai */}
      <div style={{
        display: "flex", alignItems: "flex-start", justifyContent: "space-between",
        gap: 10, padding: "24px 26px 14px",
        background: "linear-gradient(180deg, rgba(62, 224, 174, 0.12), rgba(62, 224, 174, 0))",
      }}>
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
            <span style={{
              width: 10, height: 10, borderRadius: 3, flex: "none",
              background: "linear-gradient(135deg, #105369, #3EE0AE)",
            }} />
            <span style={{ fontSize: 19, fontWeight: 600, letterSpacing: "-0.02em", color: TXT }}>
              settle<span style={{ color: MENTA }}>.</span>
            </span>
          </div>
          <div style={{
            fontSize: 9.5, color: MUT, letterSpacing: "0.16em",
            textTransform: "uppercase", marginTop: 4,
          }}>
            Resumo do mês
          </div>
        </div>
        <Pill>{dados.mesReferencia}</Pill>
      </div>

      <div style={{ padding: "2px 26px 20px" }}>
        <div style={{ fontSize: 11, color: MUT }}>Para</div>
        <div style={{ fontSize: 26, fontWeight: 800, letterSpacing: "-0.02em", marginTop: 2 }}>
          {dados.familiarNome}
        </div>

        {/* os itens do mês, com a parcela atual quando existe */}
        <div style={{ marginTop: 14 }}>
          {dados.linhas.map((l, i) => (
            <div key={`${l.descricao}-${i}`} style={{
              display: "flex", alignItems: "center", justifyContent: "space-between",
              gap: 14, padding: "10px 0", borderTop: i === 0 ? "none" : FIO,
            }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 13, fontWeight: 600, letterSpacing: "-0.01em" }}>{l.descricao}</div>
                <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 3 }}>
                  {l.parcela && <Pill>{`parcela ${l.parcela}`}</Pill>}
                  <span style={{ fontSize: 11, color: MUT }}>
                    {l.onde === "Conta Corrente" ? "na conta" : `no cartão ${l.onde}`}
                  </span>
                </div>
              </div>
              <span style={{
                fontSize: 13.5, fontWeight: 700, whiteSpace: "nowrap",
                fontVariantNumeric: "tabular-nums",
              }}>
                {fmtBRLcent(l.valor)}
              </span>
            </div>
          ))}
        </div>

        {/* o total em destaque num cartão banhado de menta: o número manda, sem palavra dura */}
        <div style={{
          marginTop: 14, borderRadius: 16, padding: "12px 16px",
          background: "rgba(62, 224, 174, 0.08)", border: "1px solid rgba(62, 224, 174, 0.25)",
        }}>
          <div style={{
            fontSize: 10, color: MUT, letterSpacing: "0.14em", textTransform: "uppercase",
          }}>
            Total do mês
          </div>
          <div style={{
            fontSize: 30, fontWeight: 800, letterSpacing: "-0.02em", marginTop: 2,
            fontVariantNumeric: "tabular-nums",
          }}>
            {fmtBRLcent(dados.totalDevido)}
          </div>
        </div>

        {dados.totalRecebido > 0 && (
          <div style={{ marginTop: 10 }}>
            <LinhaTotal rotulo="Já recebido" valor={fmtBRLcent(dados.totalRecebido)} cor={MINT} />
            {dados.saldoAberto > 0 && (
              <LinhaTotal rotulo="Restante do mês" valor={fmtBRLcent(dados.saldoAberto)} cor={MENTA} />
            )}
          </div>
        )}

        {/* histórico de quitação do mês */}
        {dados.recebimentos.length > 0 && (
          <div style={{ marginTop: 10 }}>
            {dados.recebimentos.map((r, i) => (
              <div key={`${r.data}-${i}`} style={{ fontSize: 11, color: MUT, padding: "1px 0" }}>
                Pix de {fmtBRLcent(r.valor)} recebido em {fmtDataCurta(r.data)}
              </div>
            ))}
          </div>
        )}

        {/* O PIX DENTRO DA IMAGEM (pedido dele, 14/08). Ele mora no preview, e não só no
            diálogo, de propósito: o que sai daqui para o WhatsApp é o PNG, e um QR que
            existisse apenas na tela do dono não ajudaria ninguém a pagar. O `<img>` com
            data URI atravessa a rasterização inteiro, porque é o único jeito de uma
            imagem sobreviver ao `foreignObject` sem buscar nada na rede. */}
        {pix && (
          <div style={{
            marginTop: 14, paddingTop: 12, borderTop: FIO,
            display: "flex", gap: 12, alignItems: "center",
          }}>
            <img
              src={pix.qr}
              alt={`QR Code do Pix de ${fmtBRLcent(pix.valor)}`}
              width={96}
              height={96}
              style={{ width: 96, height: 96, borderRadius: 8, background: "#FFFFFF", padding: 4 }}
            />
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 11, color: MENTA, fontWeight: 700, letterSpacing: "0.04em" }}>
                PIX PARA PAGAR
              </div>
              <div style={{
                fontSize: 20, fontWeight: 800, marginTop: 2, letterSpacing: "-0.02em",
                fontVariantNumeric: "tabular-nums",
              }}>
                {fmtBRLcent(pix.valor)}
              </div>
              <div style={{ fontSize: 10, color: MUT, marginTop: 3, lineHeight: 1.4 }}>
                aponte a câmera do banco, ou use o código copia e cola
              </div>
            </div>
          </div>
        )}

        <div style={{ marginTop: 16, paddingTop: 12, borderTop: FIO }}>
          <div style={{ fontSize: 12, color: dados.status === "quitado" ? MINT : TXT }}>
            {fraseDoStatus(dados.status)}
          </div>
          <div style={{ fontSize: 9.5, color: MUT, marginTop: 6 }}>
            Gerado com carinho pelo Settle em {geradoEm}
          </div>
        </div>
      </div>
    </div>
  );
}

/** Dialog com o preview do relatório e o botão que baixa o PNG. */
export function RelatorioCobranca({ aberto, dados, aoFechar, cobranca }: {
  aberto: boolean;
  dados: DadosRelatorio;
  aoFechar: () => void;
  /**
   * Os dados de quem recebe, para montar o Pix. Vem por PROP e não do contexto, e isso é
   * decisão: este componente sempre foi burro (recebe `dados`, desenha, exporta PNG), e é
   * essa ignorância que o deixa montável sozinho num teste, sem o app inteiro em volta.
   * Quem tem o estado é a tela da Família; puxar o contexto aqui dentro custaria isso por
   * nada. Ausente, o relatório sai sem Pix, como sempre saiu.
   */
  cobranca?: DadosDeCobranca;
}) {
  const refPreview = useRef<HTMLDivElement>(null);
  const [erro, setErro] = useState<string | null>(null);
  const geradoEm = new Date().toLocaleDateString("pt-BR");

  /**
   * O PIX DA COBRANÇA, quando há chave cadastrada E há o que cobrar.
   *
   * O VALOR É O SALDO ABERTO, e não o devido do mês: se o familiar já mandou metade,
   * cobrar o cheio de novo é pedir para ele pagar duas vezes. Com o mês quitado não há
   * código nenhum, porque um Pix de R$ 0,00 o banco recusa e um Pix SEM valor abriria a
   * porta para ele pagar de novo o que já pagou.
   *
   * `useMemo` porque o QR é uma matriz de correção de erro e não uma string: recalculá-lo
   * a cada render do diálogo seria trabalho puro para o mesmo desenho.
   */
  const pix = useMemo<PixDaCobranca | undefined>(() => {
    if (!cobranca?.chave.trim() || dados.saldoAberto <= 0) return undefined;
    const codigo = payloadPix({ ...cobranca, valor: dados.saldoAberto });
    if (!codigo) return undefined;
    return { codigo, qr: qrDataUri(codigo), valor: dados.saldoAberto };
  }, [cobranca, dados.saldoAberto]);

  const copiarCodigo = async () => {
    if (!pix) return;
    try {
      await navigator.clipboard.writeText(pix.codigo);
      toast.success("Código Pix copiado", { description: fmtBRLcent(pix.valor) });
    } catch {
      // clipboard bloqueado (http, permissão negada): o campo continua na tela para ele
      // selecionar na mão, e é por isso que ele é um input de verdade e não um parágrafo
      toast("Não deu para copiar sozinho", { description: "Selecione o código e copie na mão." });
    }
  };

  // o corpo é o primeiro filho do wrapper com ref: exporta só o cartão, sem a moldura
  const noDoPreview = () => refPreview.current?.firstElementChild as HTMLElement | null;
  const MSG_ERRO = "Não deu para gerar a imagem aqui. Tenta de novo ou tira um print do preview.";

  const baixar = async () => {
    const no = noDoPreview();
    if (!no) return;
    try {
      setErro(null);
      await exportarNoComoPNG(no, nomeArquivoRelatorio(dados));
    } catch {
      setErro(MSG_ERRO);
    }
  };

  const copiar = async () => {
    const no = noDoPreview();
    if (!no) return;
    try {
      setErro(null);
      const como = await copiarNoComoImagem(no, nomeArquivoRelatorio(dados));
      if (como === "copiado") {
        toast.success("copiado, é só colar na conversa");
      } else {
        toast("o navegador não deixou copiar por aqui", {
          description: "baixamos o PNG no lugar: é só anexar o arquivo na conversa",
        });
      }
    } catch {
      setErro(MSG_ERRO);
    }
  };

  return (
    <Dialog open={aberto} onOpenChange={(o) => { if (!o) aoFechar(); }}>
      {/* a marca da faixa é deliberadamente neutra: este diálogo é lido pela família,
          e o tom da casa aqui não usa palavra de cobrança */}
      <DialogoDaCasa tamanho="padrao" marca="para a família" className="max-h-[88vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Relatório de {dados.familiarNome}</DialogTitle>
          <DialogDescription>
            o resumo de {dados.mesReferencia}: copie a imagem ou baixe o PNG e mande no WhatsApp
          </DialogDescription>
        </DialogHeader>

        <div ref={refPreview} className="flex justify-center">
          <CorpoRelatorio dados={dados} geradoEm={geradoEm} pix={pix} />
        </div>

        {/* O COPIA E COLA FICA FORA DA IMAGEM, e o QR fica dentro: são dois caminhos para
            a mesma string, e cada um serve num lugar. O QR só funciona na imagem, porque é
            a imagem que chega no WhatsApp; o código só funciona como TEXTO, porque texto
            dentro de um PNG ninguém copia. */}
        {pix ? (
          <div className="rounded-xl px-3 py-2.5 hairline" style={{ background: "hsl(var(--secondary) / .40)" }}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="eyebrow">Pix copia e cola</span>
              <span className="nums txt-corpo font-semibold">{fmtBRLcent(pix.valor)}</span>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <input
                readOnly
                value={pix.codigo}
                aria-label="Código Pix copia e cola"
                onFocus={e => e.currentTarget.select()}
                className="min-w-0 flex-1 rounded-lg border border-input bg-background px-2.5 py-2 txt-secundario"
              />
              <Button size="sm" variant="secondary" className="rounded-full" onClick={copiarCodigo}>
                <Copy size={14} aria-hidden /> Copiar código Pix
              </Button>
            </div>
          </div>
        ) : (
          /* sem Pix, a tela diz POR QUE não tem: quem nunca preencheu a chave não sabe
             que o campo existe, e um relatório calado não conta o que faltou fazer */
          <p className="txt-secundario leading-relaxed text-muted-foreground">
            {dados.saldoAberto <= 0
              ? "Mês quitado: não há valor a cobrar, então o relatório sai sem Pix."
              : "Cadastre sua chave Pix em Configurações e o relatório passa a sair com o código e o QR para o familiar pagar."}
          </p>
        )}

        {erro && <p className="txt-corpo text-destructive">{erro}</p>}

        <DialogFooter>
          <Button variant="ghost" className="rounded-full" onClick={aoFechar}>Fechar</Button>
          {/* copiar primeiro: colar na conversa é o caminho mais curto (item 4) */}
          <Button
            variant="secondary"
            className="rounded-full"
            onClick={copiar}
            aria-label={`copiar o relatório de ${dados.familiarNome} como imagem`}>
            <Copy aria-hidden /> Copiar imagem
          </Button>
          <Button
            onClick={baixar}
            className="rounded-full border-0 text-primary-foreground shadow-glow-brand"
            style={{ background: "var(--gradient-brand)" }}
            aria-label={`baixar o relatorio de ${dados.familiarNome} em PNG`}>
            <Download aria-hidden /> Baixar PNG
          </Button>
        </DialogFooter>
      </DialogoDaCasa>
    </Dialog>
  );
}
