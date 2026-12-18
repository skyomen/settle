// A TELA INICIAL PEDE A PLUGGY PRIMEIRO (Fase 4, desenho §3; nó T35; DEC-O-0015): depois de
// entrar, quem ainda não tem titular nenhum vê, uma vez, o pedido de conectar os bancos, com o que
// passa a ser automático, o link para a outra pessoa da casa e "Agora não", guardado por login
// fora do plano. Quem já tem titular nunca vê. E a volta do OAuth do celular mora aqui, porque
// este componente está sempre montado no app da nuvem.
//
// MESMO MUNDO DA ENTRADA E DA PÁGINA DO LINK: a marca no céu, a ação numa folha no alcance do
// polegar; no PC, a marca à esquerda e o painel à direita. Cobre o app por inteiro, por cima,
// até o dono escolher: ela é a continuação do entrar, e não um aviso dentro do Início.

import { useEffect, useId, useRef, useState } from "react";
import { Check, Loader2 } from "lucide-react";
import { useOutliers } from "@/contexts/OutliersContext";
import { LogoOutliers } from "@/components/outliers/LogoOutliers";
import { devePedirAPluggy, guardarAgoraNao, quandoVenceOLink } from "@/lib/nuvem/conexoes";
import { useConectarBanco, useVoltaDoOAuth } from "./conexoes";
import { useContaDaNuvem } from "./sessao";
import { WidgetDaPluggy } from "./WidgetDaPluggy";
import "./entrada.css";

const AUTOMATICO = [
  "Os lançamentos do mês aberto",
  "As parcelas das compras",
  "As faturas dos cartões",
  "Os saldos das contas",
  "As transferências entre as contas de vocês",
];

const BOTAO = "inline-flex h-[52px] w-full items-center justify-center gap-3 rounded-full bg-primary px-6 text-[15px] font-semibold text-primary-foreground shadow-glow-brand transition-transform duration-150 [transition-timing-function:var(--ease-saida)] active:scale-[0.97] disabled:cursor-default disabled:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-popover";
const DISCRETO = "inline-flex min-h-11 items-center justify-center rounded-full px-4 txt-corpo font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
const CAMPO = "mt-1.5 h-12 w-full rounded-xl border border-border bg-background px-4 text-[16px] outline-none transition-shadow placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring";

export function PluggyPrimeiro() {
  useVoltaDoOAuth();
  const { doBanco } = useOutliers();
  const conta = useContaDaNuvem();
  const bruto = doBanco?.bruto ?? null;
  // decidido uma vez, quando o bruto chega: reler o banco no meio (a volta ao primeiro plano, o
  // titular que o connect token criou) não pode tirar a tela, nem o widget, de baixo do dono
  const [mostrar, setMostrar] = useState<boolean | null>(null);
  useEffect(() => {
    if (mostrar === null && bruto && conta) setMostrar(devePedirAPluggy(bruto, conta.id));
  }, [mostrar, bruto, conta]);

  if (!mostrar || !conta) return null;
  return <Pedido aoFechar={(agoraNao) => { if (agoraNao) guardarAgoraNao(conta.id); setMostrar(false); }} />;
}

function Pedido({ aoFechar }: { aoFechar: (agoraNao: boolean) => void }) {
  const c = useConectarBanco();
  const [etapa, setEtapa] = useState<"inicio" | "link">("inicio");
  const [nome, setNome] = useState("");
  const [outra, setOutra] = useState("");
  const [falta, setFalta] = useState<string | null>(null);
  // algo foi feito (o widget abriu, o link saiu): o titular existe e a saída vira "Continuar"
  const [feito, setFeito] = useState(false);
  const [link, setLink] = useState<string | null>(null);
  const titulo = useId();
  const raiz = useRef<HTMLDivElement>(null);

  useEffect(() => { raiz.current?.focus(); }, []);

  const conectar = async () => {
    if (!nome.trim()) return setFalta("Escreva o seu nome: é como o app separa os seus bancos dos de outra pessoa da casa.");
    setFalta(null);
    if (await c.conectar(nome.trim())) setFeito(true);
  };
  const mandar = async () => {
    const para = outra.trim();
    if (!para) return setFalta("Escreva o nome de quem vai receber o link.");
    setFalta(null);
    const r = await c.mandarLink(para);
    if (!r) return;
    setFeito(true);
    setLink(`${r.como === "copiado" ? `Link de ${para} copiado. Vale` : `Link de ${para} vale`} até ${quandoVenceOLink(r.expiraEm)}, para um uso.`);
  };
  const recado = falta ?? c.erro?.texto;

  return (
    <div ref={raiz} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={titulo}
      className="fixed inset-0 z-[70] overflow-y-auto outline-none"
      style={{ background: "radial-gradient(120% 55% at 50% -12%, hsl(var(--primary) / .09), transparent 62%), hsl(var(--background))" }}>
      <div className="entrada-raiz flex min-h-dvh flex-col selection:bg-primary/25 lg:flex-row">
        <div className="entrada-ceu flex flex-1 flex-col items-center justify-center gap-5 px-6 pb-8 pt-[max(3rem,calc(env(safe-area-inset-top)+2rem))] md:gap-7 lg:p-16">
          <img src="/icone-settle.svg"
            sizes="(min-width: 768px) 136px, 104px" alt=""
            className="entrada-icone h-[104px] w-[104px] rounded-[26px] md:h-[136px] md:w-[136px] md:rounded-[34px]" />
          <span className="entrada-nome"><LogoOutliers alturaClasse="h-6 md:h-8" /></span>
        </div>

        <main className="entrada-folha rounded-t-[28px] border-t border-border bg-popover px-6 pb-[max(1.5rem,calc(env(safe-area-inset-bottom)+1rem))] pt-8 md:flex md:min-h-[42dvh] md:flex-col md:justify-center md:px-[max(1.5rem,calc(50%-220px))] lg:w-[520px] lg:shrink-0 lg:rounded-none lg:rounded-l-[32px] lg:border-t-0 lg:px-14 lg:shadow-[-16px_0_48px_-24px_rgb(0_0_0/.22)] lg:py-16 max-lg:bg-[linear-gradient(180deg,hsl(var(--primary)/.05),transparent_180px)] max-lg:shadow-[0_-12px_40px_-16px_rgb(0_0_0/.22)]">
          {etapa === "inicio" ? (
            <>
              <h1 id={titulo} className="font-display text-[32px] font-bold leading-[1.06] tracking-[-0.03em] [text-wrap:balance] md:text-[40px]">
                Conecte os seus bancos
              </h1>
              <p className="mt-3 txt-corpo leading-relaxed text-muted-foreground [text-wrap:pretty]">
                Pelo Meu Pluggy, o Settle lê os seus bancos todo dia e cuida sozinho de:
              </p>
              <ul className="mt-3 space-y-1.5">
                {AUTOMATICO.map(t => (
                  <li key={t} className="flex items-start gap-2.5 text-[14px] leading-snug">
                    <Check size={16} strokeWidth={2.5} className="mt-0.5 shrink-0 text-[hsl(var(--primary-ink))]" aria-hidden />
                    <span>{t}</span>
                  </li>
                ))}
              </ul>
              <label className="mt-6 block txt-corpo font-medium">
                Seu nome
                <input value={nome} onChange={e => setNome(e.target.value)} autoComplete="given-name"
                  placeholder="Como o app vai chamar você" className={CAMPO} />
              </label>
            </>
          ) : (
            <>
              <h1 id={titulo} className="font-display text-[32px] font-bold leading-[1.06] tracking-[-0.03em] [text-wrap:balance] md:text-[40px]">
                Mandar o link
              </h1>
              <p className="mt-3 txt-corpo leading-relaxed text-muted-foreground [text-wrap:pretty]">
                Quem recebe conecta os próprios bancos pelo Meu Pluggy, sem precisar entrar no Settle. O link vale por 24 horas, para um uso.
              </p>
              <label className="mt-6 block txt-corpo font-medium">
                Nome de quem vai receber
                {/* o foco vai ao campo: o dono tocou em "mandar link" para escrever este nome */}
                <input value={outra} onChange={e => setOutra(e.target.value)} autoFocus
                  placeholder="Como o app vai chamar a pessoa" className={CAMPO} />
              </label>
            </>
          )}

          {recado && (
            <p role="alert" className="mt-3 txt-corpo text-destructive">
              {recado}
              {/* o banco que não entrou no registro: sem a nova tentativa, ele se perde ao continuar */}
              {!falta && c.erro?.repetir && (
                <> <button type="button" onClick={c.erro.repetir} className="min-h-11 font-medium underline underline-offset-4">Tentar de novo</button></>
              )}
            </p>
          )}
          {link && etapa === "link" && <p role="status" className="mt-3 txt-corpo font-medium text-[hsl(var(--primary-ink))]">{link}</p>}

          <div className="mt-6 grid gap-2">
            {etapa === "inicio" ? (
              <>
                <button type="button" onClick={() => void conectar()} disabled={!!c.ocupado} aria-busy={c.ocupado ? true : undefined} className={BOTAO}>
                  {c.ocupado && <Loader2 className="h-5 w-5 shrink-0 animate-spin motion-reduce:animate-none" aria-hidden />}
                  {c.ocupado ? "Abrindo o Meu Pluggy…" : "Conectar meus bancos"}
                </button>
                <button type="button" onClick={() => { setFalta(null); setEtapa("link"); }} className={DISCRETO}>
                  Mandar link para outra pessoa
                </button>
              </>
            ) : (
              <>
                <button type="button" onClick={() => void mandar()} disabled={!!c.ocupado} className={BOTAO}
                  aria-label={outra.trim() ? `Mandar link para ${outra.trim()}` : undefined}>
                  {c.ocupado && <Loader2 className="h-5 w-5 shrink-0 animate-spin motion-reduce:animate-none" aria-hidden />}
                  Mandar link
                </button>
                <button type="button" onClick={() => { setFalta(null); setEtapa("inicio"); }} className={DISCRETO}>Voltar</button>
              </>
            )}
            <button type="button" onClick={() => aoFechar(!feito)}
              className="inline-flex h-[52px] w-full items-center justify-center rounded-full border border-border bg-background px-6 text-[15px] font-semibold text-foreground transition-transform duration-150 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              {feito ? "Continuar para o app" : "Ir direto para a home"}
            </button>
          </div>
          <p className="mt-2 text-center txt-secundario text-muted-foreground md:txt-corpo">
            O Settle não vê as suas senhas. Dá para conectar depois, nas Configurações.
          </p>
        </main>
      </div>

      {c.widget && c.eventos && <WidgetDaPluggy conexao={c.widget.conexao} atualizar={c.widget.atualizar} {...c.eventos} />}
    </div>
  );
}
