import { hojeEmSaoPaulo, mesesAteAlvo, mesesCompletos, resumoDaMeta, somarDias, somarMeses, taxaMensal } from './calculo.js';
import { data, dia, lerReais, mes, meses, reais, valorDeCampo } from './formato.js';
import { chamar, registrarVisita } from './api.js';
import { achar, el } from './dom.js';
import { graficoDeEvolucao } from './grafico.js';

const MAX_FOLHAS = 60;
const TIPOS = { aporte: 'Aporte', retirada: 'Retirada', rendimento: 'Rendimento' };
const SITUACOES = { em_dia: 'Em dia', atrasada: 'Atrasada', concluida: 'Meta batida', encerrada: 'Prazo encerrado' };

const tela = achar('tela');
let metas = [];
let hoje = hojeEmSaoPaulo();
const saldoVisto = new Map(); // último saldo mostrado de cada meta, para animar só as folhas novas

// ---------- Navegação ----------

async function carregar() {
  hoje = hojeEmSaoPaulo();
  metas = await chamar('GET', 'metas');
}

function mostrar() {
  const [, rota, id, acao] = location.hash.split('/');
  const meta = metas.find((m) => m.id === id);
  let titulo = 'Minhas metas';
  let conteudo;
  if (rota === 'nova') [titulo, conteudo] = ['Nova meta', telaDeFormulario()];
  else if (rota === 'meta' && meta && acao === 'editar') [titulo, conteudo] = [`Editar ${meta.nome}`, telaDeFormulario(meta)];
  else if (rota === 'meta' && meta) [titulo, conteudo] = [meta.nome, telaDaMeta(meta)];
  else if (rota === 'meta') conteudo = telaNaoEncontrada();
  else conteudo = telaDeLista();
  document.title = `${titulo} | Meu Carnê`;
  tela.replaceChildren(...conteudo);
}

window.addEventListener('hashchange', () => {
  mostrar();
  scrollTo(0, 0);
  tela.focus({ preventScroll: true });
});

let relogioDoAviso;
function avisar(texto) {
  achar('aviso').textContent = texto;
  clearTimeout(relogioDoAviso);
  relogioDoAviso = setTimeout(() => { achar('aviso').textContent = ''; }, 5000);
}

function confirmar(titulo, texto, acao) {
  const janela = achar('confirmar');
  achar('confirmar-titulo').textContent = titulo;
  achar('confirmar-texto').textContent = texto;
  achar('confirmar-sim').textContent = acao;
  janela.returnValue = 'nao';
  janela.showModal();
  return new Promise((ok) => janela.addEventListener('close', () => ok(janela.returnValue === 'sim'), { once: true }));
}

// ---------- Peças ----------

function campo(id, rotulo, entrada, ajuda) {
  entrada.id = id;
  if (ajuda) entrada.setAttribute('aria-describedby', `${id}-ajuda`);
  return el('div', { class: 'campo' }, el('label', { for: id }, rotulo), entrada.dataset.dinheiro ? el('div', { class: 'com-prefixo' }, el('span', { 'aria-hidden': 'true' }, 'R$'), entrada) : entrada,
    ajuda && el('small', { id: `${id}-ajuda` }, ajuda));
}

function campoDinheiro(centavos) {
  const entrada = el('input', { inputmode: 'decimal', autocomplete: 'off', placeholder: '0,00', 'data-dinheiro': '1', value: centavos ? valorDeCampo(centavos) : '' });
  entrada.addEventListener('blur', () => {
    const lido = lerReais(entrada.value);
    if (lido !== null) entrada.value = valorDeCampo(lido);
  });
  return entrada;
}

const erroNoCampo = (campo, mensagem) => Object.assign(new Error(mensagem), { campo });

/** Envia um formulário: trava o botão, mostra o erro no lugar e devolve o controle à pessoa. */
function aoEnviar(formulario, acao) {
  const erro = el('p', { class: 'erro', role: 'alert' });
  formulario.append(erro);
  formulario.addEventListener('input', (e) => e.target.removeAttribute('aria-invalid'));
  formulario.addEventListener('submit', async (evento) => {
    evento.preventDefault();
    const botao = formulario.querySelector('[type=submit]');
    erro.textContent = '';
    botao.disabled = true;
    try {
      await acao();
    } catch (e) {
      erro.textContent = e.message;
      e.campo?.setAttribute('aria-invalid', 'true');
      e.campo?.focus();
    } finally {
      botao.disabled = false;
    }
  });
}

/** O indicador de progresso: cada folha é uma parte igual da meta e se preenche com o saldo. */
function carne(meta, r) {
  const total = Math.min(MAX_FOLHAS, r.totalCiclos);
  const antes = saldoVisto.get(meta.id) ?? r.saldo;
  const preenchida = (saldo, i) => Math.max(0, Math.min(1, (saldo / meta.alvo) * total - i));
  return el('div', {
    class: 'carne', role: 'progressbar', 'aria-label': `Progresso de ${meta.nome}`,
    'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': r.percentual, 'aria-valuetext': `${r.percentual}%, ${reais(r.saldo)} de ${reais(meta.alvo)}`,
  }, Array.from({ length: total }, (_, i) => {
    const parte = preenchida(r.saldo, i);
    const mudou = parte > preenchida(antes, i);
    return el('span', { class: `folha${parte === 1 ? ' cheia' : ''}${mudou ? ' mudou' : ''}`, vars: { '--parte': `${parte * 100}%`, '--antes': `${preenchida(antes, i) * 100}%` } }, el('b', {}, String(i + 1)));
  }));
}

const etiqueta = (r) => el('span', { class: `etiqueta ${r.situacao}` }, SITUACOES[r.situacao]);

// ---------- Lista ----------

function telaDeLista() {
  if (!metas.length) {
    return [el('section', { class: 'vazio' },
      el('h1', {}, 'Qual é a sua primeira meta?'),
      el('p', { class: 'destaque' }, 'Uma viagem, a reserva de emergência, a entrada do apartamento. Comece com o valor e a data.'),
      el('a', { class: 'botao', href: '#/nova' }, 'Criar meta'))];
  }
  return [
    el('div', { class: 'cabeca' }, el('h1', {}, 'Minhas metas'), el('a', { class: 'botao', href: '#/nova' }, 'Criar meta')),
    el('ul', { class: 'lista' }, metas.map((meta) => {
      const r = resumoDaMeta(meta, hoje);
      const proximo = { concluida: 'Você chegou lá', encerrada: `Faltaram ${reais(r.falta)}` }[r.situacao]
        ?? (r.faltaNoCiclo ? `Falta guardar ${reais(r.faltaNoCiclo)} até ${dia(r.cicloFim)}` : `Mês garantido até ${dia(r.cicloFim)}`);
      return el('li', { class: 'papel' },
        el('div', { class: 'cabeca' }, el('h2', {}, el('a', { href: `#/meta/${meta.id}` }, meta.nome)), etiqueta(r)),
        carne(meta, r),
        el('p', { class: 'entre' }, el('span', {}, el('strong', {}, `${r.percentual}%`), ` de ${reais(meta.alvo)}`), el('span', {}, proximo)));
    })),
  ];
}

const telaNaoEncontrada = () => [el('section', { class: 'vazio' },
  el('h1', {}, 'Essa meta não está neste navegador'),
  el('p', { class: 'destaque' }, 'Ela pode ter sido excluída ou criada em outro aparelho.'),
  el('a', { class: 'botao', href: '#/' }, 'Ver minhas metas'))];

// ---------- Criar e editar ----------

function telaDeFormulario(meta) {
  let simulacao = null;
  if (!meta) {
    try { simulacao = JSON.parse(sessionStorage.getItem('simulacao')); } catch { /* ignora rascunho quebrado */ }
  }
  const nome = el('input', { maxlength: 60, required: true, autocomplete: 'off', placeholder: 'Viagem para o Chile', value: meta?.nome ?? '' });
  const alvo = campoDinheiro(meta?.alvo ?? simulacao?.alvo);
  const limite = el('input', { type: 'date', required: true, max: somarMeses(hoje, 600), value: meta?.limite ?? simulacao?.limite ?? somarMeses(hoje, 12) });
  const inicial = campoDinheiro(meta?.inicial);
  const taxa = el('input', { inputmode: 'decimal', autocomplete: 'off', placeholder: '0', value: meta?.taxaAnual ? String(meta.taxaAnual / 100).replace('.', ',') : '' });
  const previa = el('p', { class: 'previa-mensal', 'aria-live': 'polite' });

  const ler = () => ({
    nome: nome.value,
    alvo: lerReais(alvo.value),
    limite: limite.value,
    inicial: inicial.value.trim() ? lerReais(inicial.value) : 0,
    taxaAnual: taxa.value.trim() ? lerReais(taxa.value.replace('%', '')) : 0,
  });
  const conferir = (d) => {
    if (!d.alvo) return erroNoCampo(alvo, 'Digite o valor objetivo, como 10.000,00.');
    if (!d.limite) return erroNoCampo(limite, 'Escolha a data limite.');
    if (d.limite <= hoje && d.limite !== meta?.limite) return erroNoCampo(limite, 'A data limite precisa ser depois de hoje.');
    if (d.inicial === null) return erroNoCampo(inicial, 'Confira o valor que você já tem. Exemplo: 500,00.');
    if (d.inicial >= d.alvo) return erroNoCampo(inicial, 'O valor que você já tem precisa ser menor que o objetivo.');
    if (d.taxaAnual === null || d.taxaAnual > 10_000) return erroNoCampo(taxa, 'Confira o rendimento, de 0 a 100% ao ano. Exemplo: 10,5.');
    return null;
  };
  const atualizarPrevia = () => {
    const d = ler();
    const problema = conferir(d);
    if (problema) return previa.replaceChildren(problema.message);
    // Ao editar, a conta considera o que já foi movimentado.
    const { mensal } = resumoDaMeta({ inicio: hoje, movimentacoes: [], ...meta, ...d }, hoje);
    previa.replaceChildren('Você vai guardar ', el('strong', {}, reais(mensal)), ' por mês.');
  };

  const formulario = el('form', { class: 'papel picotado formulario', novalidate: true, oninput: atualizarPrevia },
    campo('nome', 'Nome da meta', nome),
    campo('alvo', 'Valor objetivo', alvo),
    campo('limite', 'Data limite', limite),
    campo('inicial', 'Quanto você já tem (opcional)', inicial),
    campo('taxa', 'Rendimento esperado, em % ao ano (opcional)', taxa, 'Reduz o valor mensal. É uma estimativa: para a conta fechar, registre os rendimentos quando eles caírem.'),
    previa,
    el('div', { class: 'acoes' },
      el('button', { class: 'botao', type: 'submit' }, meta ? 'Salvar alterações' : 'Criar meta'),
      el('a', { class: 'botao claro', href: meta ? `#/meta/${meta.id}` : '#/' }, 'Cancelar')));

  aoEnviar(formulario, async () => {
    const d = ler();
    const problema = d.nome.trim() ? conferir(d) : erroNoCampo(nome, 'Dê um nome para a meta.');
    if (problema) throw problema;
    const { id } = await chamar(meta ? 'PUT' : 'POST', meta ? `metas/${meta.id}` : 'metas', d);
    sessionStorage.removeItem('simulacao');
    await carregar();
    location.hash = `#/meta/${id}`;
    avisar(meta ? 'Alterações salvas' : 'Meta criada');
  });
  atualizarPrevia();
  return [el('h1', {}, meta ? 'Editar meta' : 'Nova meta'), formulario];
}

// ---------- Detalhe ----------

function telaDaMeta(meta) {
  const r = resumoDaMeta(meta, hoje);
  const conteudo = [
    el('div', { class: 'cabeca' },
      el('div', { class: 'titulo' }, el('h1', {}, meta.nome), el('p', {}, `Até ${data(meta.limite)} `, etiqueta(r))),
      el('div', { class: 'acoes' },
        el('a', { class: 'botao claro', href: `#/meta/${meta.id}/editar` }, 'Editar'),
        el('button', { class: 'botao claro', type: 'button', onclick: () => excluirMeta(meta) }, 'Excluir'))),
    el('div', { class: 'detalhe' }, el('div', { class: 'coluna' },
      el('section', { class: 'papel q-progresso' },
        el('h2', {}, `${r.percentual}% guardado`),
        el('p', {}, el('strong', {}, reais(r.saldo)), ` de ${reais(meta.alvo)}. `, r.falta ? `Faltam ${reais(r.falta)}.` : 'Nada mais a guardar.'),
        carne(meta, r),
        el('p', { class: 'miudo' }, `Cada folha vale ${reais(Math.round(meta.alvo / Math.min(MAX_FOLHAS, r.totalCiclos)))}.`)),
      el('section', { class: 'papel q-evolucao' }, el('h2', {}, 'Evolução'), graficoDeEvolucao(meta, r, hoje), textoDaPrevisao(meta, r)),
      quadroDoHistorico(meta),
    ), el('div', { class: 'coluna' },
      quadroDoMes(meta, r),
      quadroDeRegistro(meta),
      r.falta > 0 && quadroDeSimulacao(meta, r))),
  ];
  saldoVisto.set(meta.id, r.saldo);
  return conteudo;
}

function quadroDoMes(meta, r) {
  const quadro = (titulo, valor, ...linhas) => el('section', { class: 'papel picotado q-mes' }, el('h2', {}, titulo), el('p', { class: 'grande' }, valor), ...linhas);
  if (r.situacao === 'concluida') return quadro('Meta batida', reais(r.saldo), el('p', {}, 'O carnê está quitado. O dinheiro é seu.'));
  if (r.situacao === 'encerrada') {
    return quadro('Faltaram', reais(r.falta), el('p', {}, `O prazo terminou em ${data(meta.limite)}. Escolha uma nova data para continuar.`),
      el('a', { class: 'botao', href: `#/meta/${meta.id}/editar` }, 'Mudar a data'));
  }
  return quadro('Guarde por mês', reais(r.mensal),
    el('p', {}, r.faltaNoCiclo
      ? [`De ${dia(r.cicloInicio)} a ${dia(r.cicloFim)} você ${r.guardadoNoCiclo < 0 ? `retirou ${reais(-r.guardadoNoCiclo)} a mais do que guardou` : `guardou ${reais(r.guardadoNoCiclo)}`}. `, el('strong', {}, `Faltam ${reais(r.faltaNoCiclo)}.`)]
      : [el('strong', {}, 'Mês garantido. '), `O próximo começa em ${dia(somarDias(r.cicloFim, 1))}.`]),
    el('p', { class: 'miudo' }, r.situacao === 'atrasada'
      ? `Você está ${reais(-r.diferencaDoPlano)} atrás do plano. ${r.ciclosRestantes === 1 ? 'Este é o último mês.' : 'O que faltar neste mês se divide pelos próximos.'}${meta.taxaAnual ? ' Se o dinheiro rendeu, registre o rendimento.' : ''}`
      : `${r.ciclosRestantes === 1 ? 'Este é o último mês' : `Restam ${meses(r.ciclosRestantes)}`}, contando com este.`));
}

function quadroDeRegistro(meta) {
  const valor = campoDinheiro();
  const quando = el('input', { type: 'date', required: true, min: meta.inicio, max: hoje, value: hoje });
  const nota = el('input', { maxlength: 80, autocomplete: 'off', placeholder: '13º salário' });
  const botao = el('button', { class: 'botao', type: 'submit' }, 'Registrar aporte');
  const escolhido = () => formulario.querySelector('input[name=tipo]:checked').value;
  const formulario = el('form', { novalidate: true },
    el('fieldset', { class: 'tipos', onchange: () => { botao.textContent = `Registrar ${escolhido()}`; } },
      el('legend', {}, 'Tipo'),
      Object.entries(TIPOS).map(([tipo, rotulo]) => el('label', {}, el('input', { type: 'radio', name: 'tipo', value: tipo, checked: tipo === 'aporte' }), rotulo))),
    campo('mov-valor', 'Valor', valor), campo('mov-data', 'Data', quando), campo('mov-nota', 'Observação (opcional)', nota), botao);
  aoEnviar(formulario, async () => {
    const lido = lerReais(valor.value);
    if (!lido) throw erroNoCampo(valor, 'Digite um valor maior que zero, como 250,00.');
    const tipo = escolhido();
    await chamar('POST', `metas/${meta.id}/movimentacoes`, { tipo, valor: lido, data: quando.value, nota: nota.value });
    await carregar();
    mostrar();
    // A tela foi refeita: devolve o foco para quem usa teclado ou leitor de tela.
    tela.querySelector('.q-registro [type=submit]').focus({ preventScroll: true });
    avisar(`${TIPOS[tipo]} de ${reais(lido)} registrad${tipo === 'retirada' ? 'a' : 'o'}`);
  });
  return el('section', { class: 'papel q-registro' }, el('h2', {}, 'Registrar movimentação'), formulario);
}

function textoDaPrevisao(meta, { previsao }) {
  if (!previsao) return null;
  if (!previsao.data) return el('p', {}, 'No ritmo atual, a meta não avança. Um aporte já muda essa previsão.');
  const antes = previsao.data <= meta.limite;
  return el('p', {}, `Sua média é de ${reais(previsao.mediaMensal)} por mês. Nesse ritmo você chega lá em `, el('strong', {}, mes(previsao.data)), antes ? ', dentro do prazo.' : ', depois do prazo.');
}

function quadroDeSimulacao(meta, r) {
  const valor = campoDinheiro(r.mensal || 10_000);
  const saida = el('p', { 'aria-live': 'polite' });
  const calcular = () => {
    const deposito = lerReais(valor.value);
    if (!deposito) return saida.replaceChildren('Digite um valor por mês.');
    // O primeiro depósito é hoje, por isso ele já entra no saldo.
    const n = mesesAteAlvo(r.saldo + deposito, meta.alvo, deposito, taxaMensal(meta.taxaAnual));
    if (n === null) return saida.replaceChildren('Com esse valor, levaria mais de 100 anos.');
    const chegada = somarMeses(hoje, n);
    const folga = chegada <= meta.limite ? mesesCompletos(chegada, meta.limite) : -Math.max(1, mesesCompletos(meta.limite, chegada));
    const comparacao = folga > 0 ? `${meses(folga)} antes do prazo` : folga < 0 ? `${meses(-folga)} depois do prazo` : 'dentro do prazo';
    saida.replaceChildren('Você chega lá em ', el('strong', {}, mes(chegada)), `, ${comparacao}.`);
  };
  valor.addEventListener('input', calcular);
  calcular();
  return el('section', { class: 'papel q-simulacao' }, el('h2', {}, 'E se eu guardar outro valor?'), campo('sim-valor', 'Por mês, a partir de hoje', valor), saida);
}

function quadroDoHistorico(meta) {
  const { movimentacoes } = meta;
  return el('section', { class: 'papel q-historico' },
    el('div', { class: 'cabeca' }, el('h2', { id: 'titulo-historico', tabindex: '-1' }, 'Movimentações'),
      movimentacoes.length > 0 && el('button', { class: 'botao claro', type: 'button', onclick: () => baixarCsv(meta) }, 'Baixar planilha')),
    movimentacoes.length === 0 && el('p', {}, 'Nada por aqui ainda. Registre seu primeiro aporte e veja o carnê se preencher.'),
    el('ul', { class: 'movimentos' }, movimentacoes.map((m) => el('li', {},
      el('span', { class: 'mov-texto' }, el('span', {}, m.nota || TIPOS[m.tipo]), el('small', {}, m.nota ? `${TIPOS[m.tipo]} em ${data(m.data)}` : data(m.data))),
      el('strong', { class: m.tipo }, `${m.tipo === 'retirada' ? '−' : '+'} ${reais(m.valor)}`),
      el('button', { class: 'apagar', type: 'button', 'aria-label': `Excluir ${TIPOS[m.tipo].toLowerCase()} de ${reais(m.valor)} em ${data(m.data)}`, onclick: () => excluirMovimentacao(meta, m) }, 'Excluir')))),
    meta.inicial > 0 && el('p', { class: 'miudo' }, `Você começou com ${reais(meta.inicial)} em ${data(meta.inicio)}.`));
}

async function excluirMeta(meta) {
  if (!await confirmar(`Excluir ${meta.nome}?`, 'A meta e todas as movimentações serão apagadas. Não dá para desfazer.', 'Excluir meta')) return;
  try {
    await chamar('DELETE', `metas/${meta.id}`);
    await carregar();
    location.hash = '#/';
    avisar('Meta excluída');
  } catch (e) { avisar(e.message); }
}

async function excluirMovimentacao(meta, m) {
  if (!await confirmar(`Excluir ${TIPOS[m.tipo].toLowerCase()} de ${reais(m.valor)}?`, 'O saldo da meta será recalculado.', 'Excluir')) return;
  try {
    await chamar('DELETE', `metas/${meta.id}/movimentacoes/${m.id}`);
    await carregar();
    mostrar();
    achar('titulo-historico').focus({ preventScroll: true });
    avisar('Movimentação excluída');
  } catch (e) { avisar(e.message); }
}

function baixarCsv(meta) {
  // Aspas dobradas e apóstrofo: impede que uma observação como "=SOMA(...)" vire fórmula na planilha.
  const celula = (texto) => `"${String(texto).replace(/^[=+\-@\t]/, "'$&").replace(/"/g, '""')}"`;
  const linhas = meta.movimentacoes.map((m) => [data(m.data), TIPOS[m.tipo], `${m.tipo === 'retirada' ? '-' : ''}${(m.valor / 100).toFixed(2).replace('.', ',')}`, celula(m.nota)].join(';'));
  const arquivo = new Blob([`\uFEFFData;Tipo;Valor;Observação\r\n${linhas.join('\r\n')}`], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(arquivo);
  el('a', { href: url, download: `${meta.nome.replace(/[^\p{L}\p{N} -]/gu, '') || 'meta'}.csv` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ---------- Início ----------

async function iniciar() {
  try {
    await registrarVisita('/app');
    await carregar();
    mostrar();
  } catch (e) {
    tela.replaceChildren(el('section', { class: 'vazio' }, el('h1', {}, 'Não conseguimos abrir suas metas'), el('p', { class: 'destaque' }, e.message),
      el('button', { class: 'botao', type: 'button', onclick: iniciar }, 'Tentar de novo')));
  }
}
iniciar();
