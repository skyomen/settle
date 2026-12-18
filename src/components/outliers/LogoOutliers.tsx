// A logo do Settle, que troca de versão com o tema: petróleo no claro, creme no escuro,
// sempre com o ponto menta (arquivos oficiais em public/, vindos do manual da marca).
//
// AS DUAS VÃO JUNTAS NO HTML, e quem escolhe é o CSS, não o JavaScript. Poderia ser um
// `useTema()` decidindo o `src`, mas aí a logo só apareceria depois do primeiro render do
// React, e no tema claro ela ainda piscaria creme antes de trocar. Com as duas montadas
// e o Tailwind escondendo uma pela classe `dark` do <html> (que `aplicarTema` carimba
// antes do primeiro paint), a certa já nasce visível.

import { cn } from "@/lib/utils";

/**
 * A largura é `auto` de propósito: travar só a altura preserva a proporção do logotipo
 * (settle. em Sora SemiBold) e do símbolo.
 *
 * A VARIANTE CURTA é o símbolo "s.", para onde o logotipo inteiro não cabe: na sidebar
 * fechada há 64px de largura.
 */
export function LogoOutliers({ className, alturaClasse = "h-[18px]", curta = false }: {
  className?: string;
  /** classe de altura do Tailwind; a largura acompanha */
  alturaClasse?: string;
  /** usa o símbolo "s." no lugar do logotipo inteiro */
  curta?: boolean;
}) {
  const base = curta ? "/simbolo-settle" : "/logo-settle";
  return (
    <span className={cn("inline-flex shrink-0 items-center", className)}>
      <img
        src={`${base}-petroleo.svg`}
        alt="Settle"
        className={cn(alturaClasse, "w-auto dark:hidden")}
      />
      <img
        src={`${base}-creme.svg`}
        alt=""
        aria-hidden
        className={cn(alturaClasse, "hidden w-auto dark:block")}
      />
    </span>
  );
}
