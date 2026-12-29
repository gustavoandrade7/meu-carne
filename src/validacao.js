import { dataValida, somarMeses } from '../public/js/calculo.js';

const VALOR_MAXIMO = 100_000_000_000; // R$ 1 bilhão, em centavos
const TIPOS = ['aporte', 'retirada', 'rendimento'];

export class ErroDeValidacao extends Error {}

const exigir = (condicao, mensagem) => {
  if (!condicao) throw new ErroDeValidacao(mensagem);
};
const inteiroEntre = (n, min, max) => Number.isSafeInteger(n) && n >= min && n <= max;
const texto = (valor, max) => (typeof valor === 'string' ? valor.trim().slice(0, max) : '');

/** limiteAtual: ao editar, uma data já vencida pode ser mantida como está. */
export function validarMeta(corpo, hoje, limiteAtual = null) {
  const nome = texto(corpo.nome, 60);
  const { alvo, inicial = 0, taxaAnual = 0, limite } = corpo;
  exigir(nome, 'Dê um nome para a meta.');
  exigir(inteiroEntre(alvo, 1, VALOR_MAXIMO), 'Informe um valor objetivo entre R$ 0,01 e R$ 1 bilhão.');
  exigir(inteiroEntre(inicial, 0, VALOR_MAXIMO), 'O valor que você já tem não pode ser negativo.');
  exigir(inicial < alvo, 'O valor que você já tem precisa ser menor que o objetivo.');
  exigir(inteiroEntre(taxaAnual, 0, 10_000), 'O rendimento precisa ficar entre 0% e 100% ao ano.');
  exigir(dataValida(limite), 'Informe a data limite.');
  exigir(limite > hoje || limite === limiteAtual, 'A data limite precisa ser depois de hoje.');
  exigir(limite <= somarMeses(hoje, 600), 'A data limite pode ser no máximo daqui a 50 anos.');
  return { nome, alvo, inicial, taxaAnual, limite };
}

export function validarMovimentacao(corpo, inicio, hoje) {
  const { tipo, valor, data } = corpo;
  exigir(TIPOS.includes(tipo), 'Escolha aporte, retirada ou rendimento.');
  exigir(inteiroEntre(valor, 1, VALOR_MAXIMO), 'Informe um valor maior que zero.');
  exigir(dataValida(data), 'Informe a data da movimentação.');
  exigir(data >= inicio, 'A data é anterior à criação da meta. Some esse valor em "Quanto você já tem", na edição da meta.');
  exigir(data <= hoje, 'A data não pode ser no futuro.');
  return { tipo, valor, data, nota: texto(corpo.nota, 80) };
}

/** UTM chega do link, então qualquer pessoa pode escrever ali. Fica só letra, número e separador simples. */
export function limparUtm(valor) {
  return texto(valor, 200).toLowerCase().replace(/[^\p{L}\p{N} _.+-]/gu, '').trim().slice(0, 60) || null;
}

export function validarVisita(corpo, hostDoSite) {
  const utm = {};
  for (const campo of ['source', 'medium', 'campaign', 'content', 'term']) {
    utm[campo] = limparUtm(corpo[`utm_${campo}`]);
  }
  let site = null;
  try {
    const { protocol, hostname } = new URL(corpo.referencia);
    if (protocol.startsWith('http') && hostname !== hostDoSite) site = limparUtm(hostname.replace(/^www\./, ''));
  } catch { /* sem referência ou referência inválida: conta como direto */ }
  return {
    pagina: corpo.pagina === '/app' ? '/app' : '/',
    utm,
    temUtm: Object.values(utm).some(Boolean),
    origem: utm.source ?? site ?? 'direto',
  };
}
