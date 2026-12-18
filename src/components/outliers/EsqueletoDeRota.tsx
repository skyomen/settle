// O ESQUELETO DA ROTA QUE ESTÁ CHEGANDO (spec 08/08, Fase 6 do relatório de auditoria).
//
// ELE SÓ EXISTE PORQUE AGORA HÁ ESPERA DE VERDADE. Enquanto o app inteiro vinha num
// pacote só, esqueleto seria teatro: a tela já estava pronta antes de a pessoa piscar, e
// fingir carregamento é o app mentindo sobre o próprio trabalho. Com o carregamento por
// rota, o pedaço da tela nova chega da rede ou do cache, e aí o esqueleto conta a verdade.
//
// A FORMA IMITA O QUE VEM DEPOIS, e não é enfeite: um título, um bloco alto e dois mais
// baixos é o desenho que quase toda tela do app tem. Esqueleto com forma diferente da tela
// real faz o conteúdo "pular" quando chega, e o pulo incomoda mais do que a espera.
//
// Some sozinho: quem pede menos movimento recebe os blocos parados, sem o brilho correndo.

import { LogoOutliers } from "@/components/outliers/LogoOutliers";

export function EsqueletoDeRota() {
  return (
    <div className="mt-4 space-y-4" aria-hidden>
      {/* no celular a marca respira enquanto a tela chega (index.css, "A CENA DE CADA TELA") */}
      <div className="carregando-marca justify-center py-2"><LogoOutliers curta alturaClasse="h-[16px]" /></div>
      {/* o cabeçalho da página: sobrancelha curta e título largo */}
      <div className="space-y-2">
        <div className="osso h-3 w-24" />
        <div className="osso h-8 w-64" />
      </div>
      <div className="osso h-40 w-full" />
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="osso h-28 w-full" />
        <div className="osso h-28 w-full" />
      </div>
    </div>
  );
}

/**
 * O MESMO ESQUELETO PARA QUEM USA LEITOR DE TELA: o visual é `aria-hidden`, porque osso
 * de carregamento não é conteúdo, e a mensagem vai por um `status` que só o leitor anuncia.
 */
export function CarregandoRota() {
  return (
    <>
      <span className="sr-only" role="status">Carregando a página</span>
      <EsqueletoDeRota />
    </>
  );
}
