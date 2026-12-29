import { diasEntre, historicoDeSaldo, somarDias, somarMeses } from './calculo.js';
import { data, reais } from './formato.js';
import { el } from './dom.js';

const ALTURA = 260;
const MARGEM = { topo: 16, direita: 12, base: 28, esquerda: 62 };
const compacto = new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 });

function svg(tag, props = {}, texto) {
  const no = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [nome, valor] of Object.entries(props)) no.setAttribute(nome, valor);
  if (texto !== undefined) no.textContent = texto;
  return no;
}

/** Saldo real (linha cheia) contra o plano (tracejado). Redesenha quando a largura muda. */
export function graficoDeEvolucao(meta, resumo, hoje) {
  const leitura = el('p', { class: 'leitura' });
  const area = el('div', { class: 'grafico' });
  const historico = historicoDeSaldo(meta, hoje);
  const plano = Array.from({ length: resumo.totalCiclos + 1 }, (_, i) => ({
    data: i === resumo.totalCiclos ? meta.limite : somarMeses(meta.inicio, i),
    saldo: resumo.planoEm(i),
  }));
  const inicio = historico[0].data;
  const fim = hoje > meta.limite ? hoje : meta.limite;
  const dias = Math.max(1, diasEntre(inicio, fim));
  const teto = Math.max(meta.alvo, ...historico.map((p) => p.saldo));

  const saldoEm = (dia) => historico.findLast((p) => p.data <= dia)?.saldo ?? meta.inicial;
  const planoNoDia = (dia) => plano.findLast((p) => p.data <= dia)?.saldo ?? meta.inicial;
  const descrever = (dia) => {
    const planejado = `plano ${reais(planoNoDia(dia))}`;
    leitura.textContent = dia > hoje ? `${data(dia)}: ${planejado}` : `${data(dia)}: guardado ${reais(saldoEm(dia))}, ${planejado}`;
  };

  function desenhar(largura) {
    const util = largura - MARGEM.esquerda - MARGEM.direita;
    const x = (dia) => MARGEM.esquerda + (diasEntre(inicio, dia) / dias) * util;
    const y = (valor) => ALTURA - MARGEM.base - (Math.max(0, valor) / teto) * (ALTURA - MARGEM.topo - MARGEM.base);
    // Em degraus: o saldo só muda no dia da movimentação.
    const degraus = (pontos) => pontos.map((p, i) => (i ? `H${x(p.data).toFixed(1)}V${y(p.saldo).toFixed(1)}` : `M${x(p.data).toFixed(1)} ${y(p.saldo).toFixed(1)}`)).join('');

    const desenho = svg('svg', {
      width: largura, height: ALTURA, viewBox: `0 0 ${largura} ${ALTURA}`, role: 'img',
      'aria-label': `Evolução do saldo: ${reais(resumo.saldo)} guardados de ${reais(meta.alvo)}. O plano previa ${reais(planoNoDia(hoje))} até hoje.`,
    });
    for (const parte of [0, 0.5, 1]) {
      const valor = meta.alvo * parte;
      desenho.append(
        svg('line', { x1: MARGEM.esquerda, x2: largura - MARGEM.direita, y1: y(valor), y2: y(valor), class: 'grade' }),
        svg('text', { x: MARGEM.esquerda - 8, y: y(valor) + 4, 'text-anchor': 'end' }, `R$ ${compacto.format(valor / 100)}`),
      );
    }
    desenho.append(
      svg('text', { x: MARGEM.esquerda, y: ALTURA - 6 }, data(inicio)),
      svg('text', { x: largura - MARGEM.direita, y: ALTURA - 6, 'text-anchor': 'end' }, data(fim)),
      svg('path', { d: degraus(plano), class: 'linha-plano' }),
      svg('path', { d: degraus(historico), class: 'linha-saldo' }),
      svg('circle', { cx: x(hoje), cy: y(resumo.saldo), r: 5, class: 'ponto' }),
    );
    const guia = svg('line', { y1: MARGEM.topo, y2: ALTURA - MARGEM.base, class: 'guia', visibility: 'hidden' });
    desenho.append(guia);
    desenho.addEventListener('pointermove', (e) => {
      const fracao = (e.clientX - desenho.getBoundingClientRect().left - MARGEM.esquerda) / util;
      const dia = somarDias(inicio, Math.round(Math.min(1, Math.max(0, fracao)) * dias));
      guia.setAttribute('x1', x(dia));
      guia.setAttribute('x2', x(dia));
      guia.setAttribute('visibility', 'visible');
      descrever(dia);
    });
    desenho.addEventListener('pointerleave', () => {
      guia.setAttribute('visibility', 'hidden');
      descrever(hoje);
    });
    area.replaceChildren(desenho);
  }

  let ultimaLargura = 0;
  new ResizeObserver(([{ contentRect }]) => {
    const largura = Math.floor(contentRect.width);
    if (largura < 100 || largura === ultimaLargura) return;
    ultimaLargura = largura;
    desenhar(largura);
  }).observe(area);
  descrever(hoje);

  return el('div', {},
    el('p', { class: 'legenda' }, el('span', { class: 'chave-saldo' }, 'Guardado'), el('span', { class: 'chave-plano' }, 'Plano')),
    area, leitura);
}
