// Regras da meta. Funções puras, usadas no navegador, no servidor e nos testes.
// Dinheiro é sempre inteiro em centavos. Data é sempre texto "AAAA-MM-DD".

const DIA_MS = 86_400_000;
const DIAS_POR_MES = 365.25 / 12;
const MAX_MESES = 1200;

export function hojeEmSaoPaulo(agora = new Date()) {
  // en-CA formata como AAAA-MM-DD
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(agora);
}

export function dataValida(texto) {
  if (typeof texto !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(texto)) return false;
  const data = new Date(`${texto}T00:00:00Z`);
  return !Number.isNaN(data.getTime()) && data.toISOString().slice(0, 10) === texto;
}

export function somarDias(iso, dias) {
  return new Date(Date.parse(`${iso}T00:00:00Z`) + dias * DIA_MS).toISOString().slice(0, 10);
}

export function diasEntre(inicio, fim) {
  return Math.round((Date.parse(`${fim}T00:00:00Z`) - Date.parse(`${inicio}T00:00:00Z`)) / DIA_MS);
}

/** Soma meses e, se o dia não existir (31 de janeiro + 1), usa o último dia do mês. */
export function somarMeses(iso, meses) {
  const [ano, mes, dia] = iso.split('-').map(Number);
  const ultimoDia = new Date(Date.UTC(ano, mes + meses, 0)).getUTCDate();
  return new Date(Date.UTC(ano, mes - 1 + meses, Math.min(dia, ultimoDia))).toISOString().slice(0, 10);
}

/** Quantos meses inteiros cabem entre duas datas. */
export function mesesCompletos(inicio, fim) {
  if (fim <= inicio) return 0;
  const [a1, m1] = inicio.split('-').map(Number);
  const [a2, m2] = fim.split('-').map(Number);
  const meses = (a2 - a1) * 12 + (m2 - m1);
  return somarMeses(inicio, meses) <= fim ? meses : meses - 1;
}

/** Taxa anual em centésimos de % (1050 = 10,50% ao ano) para taxa mensal equivalente. */
export function taxaMensal(taxaAnual = 0) {
  return (1 + taxaAnual / 10_000) ** (1 / 12) - 1;
}

/** Saldo depois de n meses, com um depósito no fim de cada mês. */
export function saldoFuturo(saldo, deposito, meses, taxa) {
  if (taxa === 0) return saldo + deposito * meses;
  const fator = (1 + taxa) ** meses;
  return saldo * fator + (deposito * (fator - 1)) / taxa;
}

/** Depósito mensal para sair do saldo e chegar ao alvo em n meses. Arredonda para cima. */
export function depositoMensal(saldo, alvo, meses, taxa = 0) {
  const falta = alvo - saldoFuturo(saldo, 0, meses, taxa);
  if (falta <= 0) return 0;
  const valor = taxa === 0 ? falta / meses : (falta * taxa) / ((1 + taxa) ** meses - 1);
  // tira o ruído de ponto flutuante antes de arredondar para cima
  return Math.ceil(valor - 1e-6);
}

/** Em quantos meses um depósito fixo chega ao alvo. null = não chega em 100 anos. */
export function mesesAteAlvo(saldo, alvo, deposito, taxa = 0) {
  let atual = saldo;
  for (let mes = 0; mes <= MAX_MESES; mes++) {
    if (atual >= alvo) return mes;
    atual = atual * (1 + taxa) + deposito;
  }
  return null;
}

const comSinal = (m) => (m.tipo === 'retirada' ? -m.valor : m.valor);
const somar = (lista) => lista.reduce((total, m) => total + comSinal(m), 0);

export function saldoDaMeta(meta) {
  return meta.inicial + somar(meta.movimentacoes);
}

/**
 * Tudo que a tela precisa saber da meta no dia de hoje.
 *
 * O prazo é dividido em ciclos de um mês contados a partir do dia do cadastro.
 * O valor mensal é calculado com o saldo do COMEÇO do ciclo. Assim ele não muda
 * a cada aporte: o que muda é quanto falta guardar neste mês. Se a pessoa atrasa
 * ou adianta, a diferença é redistribuída no ciclo seguinte.
 */
export function resumoDaMeta(meta, hoje) {
  const taxa = taxaMensal(meta.taxaAnual);
  const saldo = saldoDaMeta(meta);
  const falta = Math.max(0, meta.alvo - saldo);

  const totalCiclos = Math.max(1, mesesCompletos(meta.inicio, meta.limite));
  const cicloAtual = Math.min(totalCiclos - 1, mesesCompletos(meta.inicio, hoje));
  const ciclosRestantes = totalCiclos - cicloAtual;
  const cicloInicio = somarMeses(meta.inicio, cicloAtual);
  const cicloFim = ciclosRestantes === 1 ? meta.limite : somarDias(somarMeses(meta.inicio, cicloAtual + 1), -1);

  const saldoNoInicioDoCiclo = meta.inicial + somar(meta.movimentacoes.filter((m) => m.data < cicloInicio));
  // No último mês não dá para contar com rendimento futuro: vale tudo o que falta.
  const mensal = depositoMensal(saldoNoInicioDoCiclo, meta.alvo, ciclosRestantes, ciclosRestantes === 1 ? 0 : taxa);
  // Rendimento aumenta o saldo, mas não conta como dinheiro que a pessoa guardou.
  const guardadoNoCiclo = somar(
    meta.movimentacoes.filter((m) => m.data >= cicloInicio && m.tipo !== 'rendimento'),
  );
  const faltaNoCiclo = Math.min(falta, Math.max(0, mensal - guardadoNoCiclo));

  const mensalDoPlano = depositoMensal(meta.inicial, meta.alvo, totalCiclos, taxa);
  const planoEm = (ciclo) => Math.min(meta.alvo, Math.round(saldoFuturo(meta.inicial, mensalDoPlano, ciclo, taxa)));
  const diferencaDoPlano = saldo - planoEm(cicloAtual);

  let situacao = diferencaDoPlano >= 0 ? 'em_dia' : 'atrasada';
  if (hoje > meta.limite) situacao = 'encerrada';
  if (falta === 0) situacao = 'concluida';

  return {
    saldo,
    falta,
    // Arredonda para baixo: 100% só aparece quando a meta foi mesmo batida.
    percentual: Math.max(0, Math.min(100, Math.floor((saldo * 100) / meta.alvo))),
    situacao,
    totalCiclos,
    cicloAtual,
    ciclosRestantes,
    cicloInicio,
    cicloFim,
    mensal,
    guardadoNoCiclo,
    faltaNoCiclo,
    diferencaDoPlano,
    planoEm,
    previsao: preverChegada(meta, saldo, falta, hoje),
  };
}

/** Data de chegada mantendo a média guardada até hoje. Só vale depois de um mês de uso. */
function preverChegada(meta, saldo, falta, hoje) {
  const dias = diasEntre(meta.inicio, hoje);
  if (dias < 30 || falta === 0) return null;
  const mediaMensal = Math.round((saldo - meta.inicial) / (dias / DIAS_POR_MES));
  if (mediaMensal <= 0) return { mediaMensal, data: null };
  const meses = falta / mediaMensal;
  return { mediaMensal, data: meses > MAX_MESES ? null : somarDias(hoje, Math.ceil(meses * DIAS_POR_MES)) };
}

/** Saldo ao fim de cada dia com movimentação, para o gráfico. */
export function historicoDeSaldo(meta, hoje) {
  const porDia = new Map([[meta.inicio, 0]]);
  for (const m of meta.movimentacoes) porDia.set(m.data, (porDia.get(m.data) ?? 0) + comSinal(m));
  let saldo = meta.inicial;
  const pontos = [...porDia].sort(([a], [b]) => (a < b ? -1 : 1)).map(([data, valor]) => {
    saldo += valor;
    return { data, saldo };
  });
  if (pontos.at(-1).data < hoje) pontos.push({ data: hoje, saldo });
  return pontos;
}
