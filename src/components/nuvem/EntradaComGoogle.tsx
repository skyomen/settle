// A ENTRADA DO MODO NUVEM (Fase 2, DEC-O-0015): sem sessão, esta tela é o app inteiro.
//
// DIREÇÃO FOLHA (pedido de 14/12: "a proposta para tela inicial tem que ser nível Nubank"):
// o céu e a folha. Quem abre o app instalado vê o splash do PWA com o ícone no meio; a tela
// começa do meio da tela, onde o splash do Android deixa o ícone, e o ícone sobe para o céu
// enquanto a ação chega numa folha de baixo, a mesma pele da FolhaDoItem, subindo na curva de
// gaveta. A marca fica no céu, a ação na folha, no alcance do polegar.
//
// No celular ela mora no mundo da Fase 1b (DEC-O-0014): o céu do app respira atrás, e a cena
// é da chegada (`.imersao[data-cena]`, a mesma marca do MainLayout), com a coreografia em
// entrada.css. No PC a tela fica parada, como o resto do computador: a marca à esquerda e a
// folha vira um painel à direita. O lado a lado só entra em lg (1024 px): abaixo disso a
// coluna da marca ficava estreita e o logo achatava (tablet em pé, celular deitado), então
// até lá a tela fica empilhada, com o miolo da folha numa coluna de 440 px. No tablet em pé o
// céu de pontinhos vai junto, a marca e a frase ganham o tamanho do PC e a folha ocupa a parte
// de baixo como meia folha; no celular deitado o céu vira uma linha (entrada.css), para o
// botão caber na primeira tela.
//
// O BOTÃO VESTE A MARCA DO GOOGLE, e não o gradiente da casa: fundo, borda e o G nas cores
// que o Google pede para o "entrar com", no claro e no escuro. É o botão que a pessoa já
// conhece de outros apps, e a marca dele não pode ser repintada.

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { AlertTriangle, Info, Loader2 } from "lucide-react";
import { FIM_DA_CENA } from "@/components/outliers/cena";
import { LogoOutliers } from "@/components/outliers/LogoOutliers";
import { useIsMobile } from "@/hooks/use-mobile";
import { SeloVersaoDeTeste } from "@/pwa/SeloVersaoDeTeste";
import { cn } from "@/lib/utils";
import { useCeuQuandoEmpilhada } from "./ceu";
import "./entrada.css";

/** O G do Google nas quatro cores dele, o desenho oficial do botão "entrar com". */
function LogoDoGoogle() {
  return (
    <svg viewBox="0 0 48 48" className="h-5 w-5 shrink-0" aria-hidden>
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  );
}

/**
 * O que aconteceu, em português, e o que fazer. O texto da biblioteca é técnico e em
 * inglês ("invalid flow state..."), e nunca vai para a tela. Sem verbo de aparelho: no PC
 * não se toca. Cancelar no Google é escolha da pessoa, não falha: o recado é calmo, com a
 * borda de sempre, e o vermelho fica só para o que deu errado. A conta sem acesso fica no
 * vermelho: não foi escolha da pessoa, e ela só entra trocando de conta.
 *
 * SÓ É CANCELAMENTO O access_denied SEM CÓDIGO. O Google não manda error_code (a biblioteca
 * preenche o vazio com "unspecified_code"); o Supabase também volta com access_denied quando
 * ele mesmo recusa a entrada, mas sempre com o código dele (supabase/auth,
 * getErrorQueryString). Com o cadastro fechado depois do primeiro login do dono (DEC-O-0016),
 * ler "cancelou, é só entrar de novo" prendia quem entrou com outra conta num laço.
 */
function RecadoDaVolta({ erro }: { erro: unknown }) {
  const { error, code } = (erro as { details?: { error?: string; code?: string } } | null)?.details ?? {};
  const cancelou = error === "access_denied" && (!code || code === "unspecified_code");
  const semAcesso = code === "signup_disabled";
  const Icone = cancelou ? Info : AlertTriangle;
  return (
    <p role={cancelou ? "status" : "alert"}
      className={cn("flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-left txt-corpo leading-relaxed animate-in fade-in slide-in-from-bottom-1 duration-200 [animation-timing-function:var(--ease-saida)] motion-reduce:animate-none",
        cancelou && "text-muted-foreground")}
      style={cancelou ? undefined : { background: "hsl(var(--negative) / .10)", borderColor: "hsl(var(--negative) / .40)" }}>
      <Icone size={16} className={cn("mt-0.5 shrink-0", !cancelou && "text-negative")} aria-hidden />
      {cancelou
        ? "A entrada foi cancelada no Google. Quando quiser, é só entrar de novo."
        : semAcesso
          ? "Esta conta Google não tem acesso ao Settle. Entre com a conta que você já usa aqui."
          : "Não deu para entrar agora. Tente de novo."}
    </p>
  );
}

export function EntradaComGoogle({ ocupado, erro, aoEntrar }: {
  /** abrindo: saindo para o Google; entrando: voltou com o código e a sessão está chegando */
  ocupado?: "abrindo" | "entrando";
  erro?: unknown;
  aoEntrar?: () => void;
}) {
  const celular = useIsMobile();
  // a cena é da chegada: quem volta do Google (com o código, cancelado ou com erro) acabou de
  // ver esta tela, e ela não reencena. O erro da volta só chega depois do initialize, então
  // quem decide é o endereço, lido no primeiro quadro. E a cena acaba, como no MainLayout: com
  // a marca presa, estreitar a janela ou girar o tablet para menos de 768 px ligava a .imersao
  // com a cena ainda valendo, e as três zonas se revelavam de novo
  const [comCena, setComCena] = useState(() =>
    ocupado !== "entrando" && !erro && !/[?&#]error=/.test(window.location.search + window.location.hash));
  useEffect(() => {
    const fim = setTimeout(() => setComCena(false), FIM_DA_CENA);
    return () => clearTimeout(fim);
  }, []);

  // o céu do app onde a tela fica empilhada; a cena continua só do celular, como no MainLayout
  useCeuQuandoEmpilhada();

  // o splash do PWA deixa o ícone no meio da tela: a cena da chegada começa dali, e o ícone
  // vai para o lugar dele no céu (deitado, o céu em linha o tira do meio também na largura).
  // A distância é medida antes do primeiro quadro, na caixa do ícone (que não anda; quem anda
  // é a imagem dentro dela)
  const caixaDoIcone = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = caixaDoIcone.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const dx = Math.round(window.innerWidth / 2 - (r.left + r.width / 2));
    const dy = Math.round(window.innerHeight / 2 - (r.top + r.height / 2));
    el.style.setProperty("--do-splash", `${dx}px, ${dy}px`);
  }, []);

  return (
    <div data-cena={celular && comCena ? "" : undefined}
      className={cn("entrada-raiz flex min-h-dvh flex-col selection:bg-primary/25 lg:flex-row", celular && "imersao")}>
      {/* o céu: o ícone e o nome no meio do que sobra acima da folha; no PC, a metade da marca */}
      <div className="entrada-ceu flex flex-1 flex-col items-center justify-center gap-5 px-6 pb-8 pt-[max(3rem,calc(env(safe-area-inset-top)+2rem))] md:gap-7 lg:p-16">
        <div ref={caixaDoIcone}>
          {/* a 104 e 136 px, com tela de 2x e 3x, o de 192 sai esticado: o de 512 entra quando falta pixel */}
          <img src="/icone-settle.svg"
            sizes="(min-width: 768px) 136px, 104px" alt=""
            className="entrada-icone h-[104px] w-[104px] rounded-[26px] md:h-[136px] md:w-[136px] md:rounded-[34px]" />
        </div>
        <span className="entrada-nome flex flex-col items-center gap-2">
          <LogoOutliers alturaClasse="h-6 md:h-8" />
          <h1 className="font-display text-[15px] font-medium tracking-[-0.01em] text-muted-foreground md:text-base">
            Suas contas, resolvidas.
          </h1>
        </span>
      </div>

      {/* a folha de baixo, a mesma pele da FolhaDoItem (cantos de 28 px, a superfície da
          folha, o halo no alto, aqui na cor da casa, e a sombra que a solta do fundo no claro,
          onde a folha e o fundo quase têm a mesma cor), sem a alça: esta não se arrasta. No
          PC o painel fica liso (o halo lá em cima, longe do conteúdo, parecia mancha) e se
          solta só pela sombra: uma borda só do lado do canto redondo é a barra lateral que o
          piso de acabamento proíbe */}
      <div className="entrada-folha rounded-t-[28px] border-t border-border bg-popover px-6 pb-[max(1.5rem,calc(env(safe-area-inset-bottom)+1rem))] pt-8 md:flex md:min-h-[42dvh] md:flex-col md:justify-center md:px-[max(1.5rem,calc(50%-220px))] lg:w-[520px] lg:shrink-0 lg:rounded-none lg:rounded-l-[32px] lg:border-t-0 lg:px-14 lg:shadow-[-16px_0_48px_-24px_rgb(0_0_0/.22)] lg:py-16 max-lg:bg-[linear-gradient(180deg,hsl(var(--primary)/.05),transparent_180px)] max-lg:shadow-[0_-12px_40px_-16px_rgb(0_0_0/.22)]">
        <p className="entrada-peca txt-corpo leading-relaxed text-muted-foreground [text-wrap:pretty]">
          {/* só o que este build cumpre: o plano ainda mora no navegador de cada aparelho, e a
              promessa de abrir igual no celular e no PC volta com o nó que liga o plano à nuvem */}
          Entre com a sua conta Google para abrir o seu plano.
        </p>

        <div className="entrada-peca mt-8 grid gap-3">
          {erro ? <RecadoDaVolta erro={erro} /> : null}
          <button type="button" onClick={aoEntrar} disabled={!!ocupado} aria-busy={ocupado ? true : undefined}
            className="inline-flex h-[52px] w-full items-center justify-center rounded-full border border-[#747775] bg-white px-6 text-[15px] font-medium text-[#1F1F1F] transition-[transform,background-color] duration-150 [transition-timing-function:var(--ease-saida)] hover:bg-[#F2F2F2] active:scale-[0.97] disabled:cursor-default disabled:hover:bg-white disabled:active:scale-100 dark:border-[#8E918F] dark:bg-[#131314] dark:text-[#E3E3E3] dark:hover:bg-[#1F1F21] dark:disabled:hover:bg-[#131314]">
            {/* o rótulo troca desfocando (rótulo e ícone juntos), e não num salto seco */}
            <span key={ocupado ?? "repouso"} data-trocou={ocupado ? "" : undefined} className="entrada-rotulo inline-flex items-center gap-3">
              {ocupado ? <Loader2 className="h-5 w-5 shrink-0 animate-spin motion-reduce:animate-none" aria-hidden /> : <LogoDoGoogle />}
              {ocupado === "abrindo" ? "Abrindo o Google…" : ocupado === "entrando" ? "Entrando…" : "Entrar com Google"}
            </span>
          </button>
          {/* o único sinal de confiança da tela: no PC e no tablet ele sobe para o corpo, e não some no painel */}
          <p className="text-center txt-secundario text-muted-foreground md:txt-corpo">
            O Settle não vê a sua senha do Google.
          </p>
          {/* páginas públicas, sem login: o Google exige a de privacidade para publicar o OAuth */}
          <p className="text-center txt-secundario text-muted-foreground">
            <a href="/privacidade" className="underline underline-offset-4">Política de Privacidade</a>
            {" · "}
            <a href="/termos" className="underline underline-offset-4">Termos de Uso</a>
          </p>
        </div>
      </div>
      {/* no alto, e não no rodapé de sempre: lá embaixo ele cobriria o botão */}
      <SeloVersaoDeTeste className="bottom-auto top-[max(0.75rem,calc(env(safe-area-inset-top)+0.5rem))] lg:bottom-auto" />
    </div>
  );
}
