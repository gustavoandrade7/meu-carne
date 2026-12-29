import { depositoMensal, hojeEmSaoPaulo, mesesCompletos, somarDias, somarMeses } from './calculo.js';
import { data, lerReais, mes, meses, reais, valorDeCampo } from './formato.js';
import { registrarVisita } from './api.js';
import { achar, el } from './dom.js';

const hoje = hojeEmSaoPaulo();
const visita = registrarVisita('/');
const campoValor = achar('valor');
const campoLimite = achar('limite');
const FOLHAS_NA_PREVIA = 12;

campoLimite.min = somarDias(hoje, 1);
campoLimite.max = somarMeses(hoje, 600);
campoLimite.value = somarMeses(hoje, 12);

function lerSimulacao() {
  const alvo = lerReais(campoValor.value);
  const limite = campoLimite.value;
  if (!alvo) return { erro: 'Digite um valor, como 10.000,00' };
  if (!limite || limite < campoLimite.min || limite > campoLimite.max) return { erro: 'Escolha uma data depois de hoje, em até 50 anos' };
  return { alvo, limite };
}

function atualizar() {
  const { alvo, limite, erro } = lerSimulacao();
  if (erro) {
    achar('res-rotulo').textContent = 'Falta um detalhe';
    achar('res-valor').textContent = '–';
    achar('res-detalhe').textContent = erro;
    achar('previa').replaceChildren();
    return;
  }
  const total = Math.max(1, mesesCompletos(hoje, limite));
  const mensal = depositoMensal(0, alvo, total);
  achar('res-rotulo').textContent = 'Guarde por mês';
  achar('res-valor').textContent = reais(mensal);
  achar('res-detalhe').textContent = `durante ${meses(total)}, até ${data(limite)}`;

  const visiveis = total > FOLHAS_NA_PREVIA ? FOLHAS_NA_PREVIA - 1 : total;
  const folhas = Array.from({ length: visiveis }, (_, i) =>
    el('li', { class: 'folha-previa' },
      el('b', {}, String(i + 1)),
      el('span', {}, mes(somarMeses(hoje, i + 1))),
      el('strong', {}, reais(i === total - 1 ? alvo - mensal * (total - 1) : mensal))));
  if (total > visiveis) folhas.push(el('li', { class: 'folha-previa resto' }, `e mais ${total - visiveis} folhas`));
  achar('previa').replaceChildren(...folhas);
}

// Espera a visita ser gravada (no máximo 1,5 s) para não perder a origem na troca de página.
async function irParaApp(destino) {
  await Promise.race([visita, new Promise((ok) => setTimeout(ok, 1500))]);
  location.href = destino;
}

campoValor.addEventListener('input', atualizar);
campoValor.addEventListener('blur', () => {
  const lido = lerReais(campoValor.value);
  if (lido) campoValor.value = valorDeCampo(lido);
});
campoLimite.addEventListener('input', atualizar);

achar('simulador').addEventListener('submit', (evento) => {
  evento.preventDefault();
  const simulacao = lerSimulacao();
  if (simulacao.erro) return (simulacao.erro.startsWith('Digite') ? campoValor : campoLimite).focus();
  sessionStorage.setItem('simulacao', JSON.stringify(simulacao));
  irParaApp('/app#/nova');
});
document.querySelector('[data-ir-app]').addEventListener('click', (evento) => {
  if (evento.ctrlKey || evento.metaKey || evento.shiftKey) return;
  evento.preventDefault();
  irParaApp('/app');
});

atualizar();
