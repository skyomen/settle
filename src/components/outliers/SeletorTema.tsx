// Seletor de tema: as quatro paletas como amostras de cor, mais o "seguir o sistema".
//
// A AMOSTRA MOSTRA O TEMA, e não o nome dele. Cada botão pinta o próprio fundo e a
// própria faixa de gradiente com as cores daquela paleta, então dá para escolher
// olhando em vez de lendo. É o mesmo gesto do seletor de temas do Opera, que foi de
// onde a ideia veio.
//
// MORA SÓ EM CONFIGURAÇÕES. Existiu um modo compacto no rodapé da sidebar, de quando
// a escolha era entre escuro e claro e cabia em três pastilhas. Com quatro paletas a
// decisão passou a ser visual, e bolinha de 16px no rodapé não mostra tema nenhum:
// escolher virou coisa de ver do lado do outro, no tamanho certo.

import { Check, Laptop } from "lucide-react";
import { DEFINICOES, Tema, useTema } from "@/hooks/useTema";
import { cn } from "@/lib/utils";

/**
 * A PRÉVIA DO TEMA, em faixa larga em vez de quadradinho.
 *
 * Como miniatura de 34px os dois escuros ficavam quase iguais: o fundo carvão dominava e
 * a cor da casa aparecia só numa lasca. Na faixa o fundo continua sendo o do tema, mas a
 * cor ganha área e três formas que imitam a tela de verdade: a barra de destaque, o
 * bloco de número e a linha de texto. Dá para reconhecer o tema sem ler o nome.
 */
function Previa({ fundo, primaria, glow }: { fundo: string; primaria: string; glow: string }) {
  return (
    <span
      aria-hidden
      className="relative block h-[58px] w-full overflow-hidden rounded-lg ring-1 ring-inset ring-white/10"
      style={{ background: `hsl(${fundo})` }}
    >
      {/* a faixa da marca, como o trilho da régua */}
      <span
        className="absolute inset-x-0 top-0 h-1.5"
        style={{ background: `linear-gradient(90deg, hsl(${primaria}), hsl(${glow}))` }}
      />
      {/* o "número" em destaque e duas linhas de texto, como um card do app */}
      <span
        className="absolute left-2.5 top-4 block h-3.5 w-9 rounded"
        style={{ background: `hsl(${primaria})` }}
      />
      <span
        className="absolute left-2.5 top-[34px] block h-1.5 w-16 rounded-full"
        style={{ background: `hsl(${primaria} / .35)` }}
      />
      <span
        className="absolute left-2.5 top-[43px] block h-1.5 w-11 rounded-full"
        style={{ background: `hsl(${glow} / .30)` }}
      />
      {/* o ponto de acento, no canto */}
      <span
        className="absolute right-2.5 top-[26px] block h-4 w-4 rounded-full"
        style={{ background: `hsl(${glow})` }}
      />
    </span>
  );
}

export function SeletorTema({ className }: { className?: string }) {
  const { tema, setTema } = useTema();

  return (
    <div role="radiogroup" aria-label="Tema do aplicativo" className={cn("space-y-2.5", className)}>
      {/* DUAS COLUNAS, e não quatro: em faixa larga cada tema mostra a própria tela em
          miniatura, e os três escuros do Settle e o claro ficam um
          do lado do outro para comparar. */}
      <div className="grid grid-cols-2 gap-2">
        {DEFINICOES.map(({ id, nome, base, amostra }) => {
          const ativo = tema === id;
          return (
            <button
              key={id} type="button" role="radio" aria-checked={ativo}
              onClick={() => setTema(id)}
              className={cn(
                "group relative flex flex-col items-stretch gap-2 rounded-xl p-2 text-left transition-all",
                ativo
                  ? "bg-card ring-2 ring-primary"
                  : "hairline hover:bg-accent/60",
              )}
            >
              <Previa {...amostra} />
              <span className="flex min-w-0 items-baseline gap-1.5 px-0.5 pb-0.5">
                <span className="truncate txt-corpo font-semibold leading-tight">{nome}</span>
                <span className="txt-secundario leading-tight text-muted-foreground">
                  {base === "dark" ? "escuro" : "claro"}
                </span>
                {ativo && (
                  <span className="ml-auto grid h-4 w-4 shrink-0 place-items-center rounded-full bg-primary">
                    <Check size={11} strokeWidth={3} className="text-primary-foreground" aria-hidden />
                  </span>
                )}
              </span>
            </button>
          );
        })}
      </div>

      {/* rótulo explícito: sem ele, a dica ("Suave ou Claro…") entra no nome acessível
          e o botão passa a responder pelo nome das paletas, colidindo com elas */}
      <button
        type="button" role="radio" aria-checked={tema === "auto"}
        aria-label="Seguir o sistema"
        onClick={() => setTema("auto" as Tema)}
        className={cn(
          "flex w-full items-center gap-2 rounded-xl px-3 py-2 txt-corpo transition-colors",
          tema === "auto" ? "bg-card font-medium ring-2 ring-primary" : "hairline hover:bg-accent/60",
        )}
      >
        <Laptop size={15} className="shrink-0 text-muted-foreground" aria-hidden />
        Seguir o sistema
        <span className="ml-auto txt-secundario text-muted-foreground">Suave ou Claro, conforme o PC</span>
      </button>
    </div>
  );
}
