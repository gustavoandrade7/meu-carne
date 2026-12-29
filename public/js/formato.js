const moeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const numero = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const emUtc = (opcoes) => new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC', ...opcoes });
const dataCurta = emUtc({ day: '2-digit', month: '2-digit', year: 'numeric' });
const diaMes = emUtc({ day: 'numeric', month: 'short' });
const mesAno = emUtc({ month: 'long', year: 'numeric' });
const comoData = (iso) => new Date(`${iso}T00:00:00Z`);

export const reais = (centavos) => moeda.format(centavos / 100);
export const valorDeCampo = (centavos) => numero.format(centavos / 100);
export const data = (iso) => dataCurta.format(comoData(iso));
export const dia = (iso) => diaMes.format(comoData(iso)).replace('.', '');
export const mes = (iso) => mesAno.format(comoData(iso));
export const meses = (n) => (n === 1 ? '1 mês' : `${n} meses`);

/** "10.000,50", "10000.5" ou "R$ 10.000" para centavos. null quando não dá para entender. */
export function lerReais(texto) {
  let limpo = String(texto).replace(/[R$\s]/g, '');
  if (limpo.includes(',')) limpo = limpo.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(limpo)) limpo = limpo.replace(/\./g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(limpo)) return null;
  return Math.round(Number(limpo) * 100);
}
