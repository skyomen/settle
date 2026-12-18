import { useEffect } from "react";

/**
 * O CÉU DO APP (index.css) nas telas de fora do app, a entrada e a página do link: vale onde a
 * tela fica empilhada, abaixo de lg. Sem ele, o tablet em pé era três quartos de fundo liso.
 */
export function useCeuQuandoEmpilhada() {
  useEffect(() => {
    const empilhada = window.matchMedia("(max-width: 1023px)");
    const ceu = () => document.body.classList.toggle("ceu-do-app", empilhada.matches);
    ceu();
    empilhada.addEventListener("change", ceu);
    return () => {
      empilhada.removeEventListener("change", ceu);
      document.body.classList.remove("ceu-do-app");
    };
  }, []);
}
