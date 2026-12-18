// O PIX COPIA E COLA DA COBRANÇA (pedido dele, 14/08).
//
// O formato é o BR Code do Banco Central, que é o EMV QR Code com o arranjo do Pix. Ele é
// uma sequência de campos TLV: dois dígitos de ID, dois de COMPRIMENTO e o valor, um atrás
// do outro, terminando num CRC de quatro dígitos que cobre tudo o que veio antes.
//
// O MESMO TEXTO SERVE AOS DOIS CAMINHOS, e é por isso que ele mora no motor e não na tela:
// o que o familiar cola no banco e o que a câmera dele lê no QR são a MESMA string. O
// desenho do quadradinho é casca; a verdade é aqui.
//
// NENHUMA CHAVE MORA NESTE ARQUIVO. A chave é dado pessoal do dono e vive no plano dele,
// em `config.cobranca`, que não sobe para o git (§1 das regras). Aqui só passa por
// parâmetro, e os testes usam chave inventada.

/**
 * CRC-16/CCITT-FALSE: polinômio 0x1021, valor inicial 0xFFFF, sem reflexão e sem XOR
 * final. É o que o manual do Pix especifica, e não é o mesmo CRC16 de outros protocolos:
 * trocar o valor inicial por zero produz um código que o banco recusa sem dizer por quê.
 */
export function crc16ccitt(texto: string): number {
  let crc = 0xFFFF;
  for (let i = 0; i < texto.length; i++) {
    crc ^= texto.charCodeAt(i) << 8;
    for (let b = 0; b < 8; b++) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xFFFF : (crc << 1) & 0xFFFF;
    }
  }
  return crc;
}

/** Um campo TLV: id, comprimento em dois dígitos, valor. */
function campo(id: string, valor: string): string {
  return id + String(valor.length).padStart(2, "0") + valor;
}

/**
 * O valor como o manual pede: PONTO decimal, duas casas, sem separador de milhar.
 *
 * O `Math.round` antes do `toFixed` não é enfeite: `toFixed` sozinho arredonda o binário,
 * e é assim que 0,1 + 0,2 vira "0.30" aqui mas viraria outra coisa numa soma maior. Este
 * número é o que o familiar vai pagar; ele não pode ter resíduo.
 */
export function valorPix(v: number): string {
  return (Math.round(v * 100) / 100).toFixed(2);
}

/**
 * Nome e cidade como o manual aceita: sem acento e em caixa alta.
 *
 * Não é preciosismo de formatação. Banco que recebe "São Paulo" com til costuma recusar o
 * código INTEIRO, e o familiar vê "Pix inválido" sem nenhuma pista do porquê. O corte de
 * comprimento tem a mesma origem: 25 para o nome e 15 para a cidade são limites do
 * manual, e passar deles quebra a leitura do mesmo jeito.
 */
function limpo(texto: string, limite: number): string {
  return texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9 ]/g, "")
    .trim()
    .slice(0, limite)
    .trim();
}

/** Os dados de quem RECEBE, que moram no plano e não neste arquivo. */
export interface DadosDeCobranca {
  /** a chave Pix: e-mail, telefone, CPF/CNPJ ou aleatória */
  chave: string;
  nome: string;
  cidade: string;
}

/**
 * O BR Code estático com valor, pronto para colar no banco ou virar QR.
 *
 * SEM CHAVE NÃO HÁ CÓDIGO, e a resposta é string vazia em vez de um payload pela metade:
 * quem chama decide se mostra a área do Pix, e um código quebrado na tela é pior que
 * nenhum, porque o familiar tenta pagar e falha.
 *
 * SEM VALOR O CAMPO 54 SOME, e isso é intencional: um BR Code sem valor é o "pague quanto
 * quiser", que o banco aceita e deixa o pagador digitar. Zero seria uma cobrança de zero
 * real, que o banco recusa. É o caso do familiar que já quitou o mês.
 */
export function payloadPix(dados: DadosDeCobranca & { valor?: number }): string {
  const chave = dados.chave.trim();
  if (!chave) return "";

  const conta = campo("00", "br.gov.bcb.pix") + campo("01", chave);
  const semCrc =
    campo("00", "01")                       // formato do payload
    + campo("26", conta)                    // conta do recebedor, com a chave dentro
    + campo("52", "0000")                   // categoria do comerciante: não se aplica
    + campo("53", "986")                    // moeda: real
    + (dados.valor !== undefined && dados.valor > 0 ? campo("54", valorPix(dados.valor)) : "")
    + campo("58", "BR")                     // país
    + campo("59", limpo(dados.nome, 25))    // nome de quem recebe
    + campo("60", limpo(dados.cidade, 15))  // cidade de quem recebe
    + campo("62", campo("05", "***"))       // identificador da transação: livre
    + "6304";                               // o CRC se anuncia antes de ser calculado

  return semCrc + crc16ccitt(semCrc).toString(16).toUpperCase().padStart(4, "0");
}
