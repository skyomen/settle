import { criarServicoDoLink } from "@/lib/nuvem/link";
import { lerModoNuvem } from "@/lib/nuvem/modo";
import { PaginaDoLink } from "./PaginaDoLink";

// Lidos uma vez, quando este pedaço carrega (o main.tsx só o pede no build da nuvem e com
// ?conectar=): a página troca o endereço para ?conectar=retorno depois do toque, e quem decide o
// começo é o link que a pessoa abriu.
const servico = criarServicoDoLink(lerModoNuvem(import.meta.env)!);
const link = new URLSearchParams(window.location.search).get("conectar") ?? "";

export default function RaizDoLink() {
  return <PaginaDoLink servico={servico} link={link} />;
}
