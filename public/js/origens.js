import { chamar } from './api.js';
import { achar, el } from './dom.js';

const plural = (n, um, varios) => `${n.toLocaleString('pt-BR')} ${n === 1 ? um : varios}`;
const taxa = (l) => (l.visitas ? l.convertidas / l.visitas : 0);
const porcento = (n) => n.toLocaleString('pt-BR', { style: 'percent', maximumFractionDigits: 1 });

try {
  const { visitas, convertidas, origens } = await chamar('GET', 'origens');
  achar('frase').textContent = visitas
    ? `De ${plural(visitas, 'visita', 'visitas')}, ${plural(convertidas, 'virou', 'viraram')} meta cadastrada: ${porcento(taxa({ visitas, convertidas }))} de conversão.`
    : 'Nenhuma visita ainda. Abra o link de teste abaixo para registrar a primeira.';
  achar('quadro').hidden = !visitas;
  achar('linhas').replaceChildren(...origens.map((o) => el('tr', {},
    el('th', { scope: 'row' }, o.origem), el('td', {}, o.midia ?? '–'), el('td', {}, o.campanha ?? '–'),
    el('td', { class: 'num' }, o.visitas.toLocaleString('pt-BR')), el('td', { class: 'num' }, o.convertidas.toLocaleString('pt-BR')),
    el('td', {}, el('div', { class: 'conversao' }, el('span', { class: 'barra', vars: { '--parte': `${taxa(o) * 100}%` } }), porcento(taxa(o)))))));
} catch (e) {
  achar('frase').textContent = e.message;
}

function montarLink() {
  const url = new URL('/', location.origin);
  for (const campo of ['source', 'medium', 'campaign']) {
    const valor = achar(`m-${campo}`).value.trim();
    if (valor) url.searchParams.set(`utm_${campo}`, valor);
  }
  achar('link').href = url;
  achar('link').textContent = url;
}
achar('montar').addEventListener('input', montarLink);
achar('montar').addEventListener('submit', (e) => e.preventDefault());
montarLink();
