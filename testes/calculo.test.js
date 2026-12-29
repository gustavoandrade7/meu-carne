import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  dataValida, depositoMensal, historicoDeSaldo, hojeEmSaoPaulo, mesesAteAlvo, mesesCompletos,
  resumoDaMeta, saldoFuturo, somarMeses, taxaMensal,
} from '../public/js/calculo.js';
import { lerReais } from '../public/js/formato.js';

const meta = (extra = {}) => ({
  alvo: 1_200_000, inicial: 0, taxaAnual: 0, inicio: '2026-01-10', limite: '2027-01-10', movimentacoes: [], ...extra,
});
const mov = (tipo, valor, data) => ({ tipo, valor, data });

test('datas: fim de mês, ano bissexto e datas que não existem', () => {
  assert.equal(somarMeses('2026-01-31', 1), '2026-02-28');
  assert.equal(somarMeses('2028-01-31', 1), '2028-02-29');
  assert.equal(somarMeses('2026-11-15', 3), '2027-02-15');
  assert.equal(mesesCompletos('2026-01-31', '2026-02-28'), 1);
  assert.equal(mesesCompletos('2026-01-10', '2026-02-09'), 0);
  assert.equal(mesesCompletos('2026-01-10', '2027-01-10'), 12);
  assert.equal(dataValida('2026-02-30'), false);
  assert.equal(dataValida('2026-02-28'), true);
});

test('hoje segue o horário de São Paulo, não o do servidor', () => {
  assert.equal(hojeEmSaoPaulo(new Date('2026-06-02T01:00:00Z')), '2026-06-01');
});

test('depósito mensal arredonda para cima e sempre alcança o alvo', () => {
  assert.equal(depositoMensal(0, 1_200_000, 12), 100_000);
  assert.equal(depositoMensal(0, 10_000, 3), 3_334);
  assert.equal(depositoMensal(500, 400, 3), 0);
});

test('com rendimento guarda-se menos, e o valor ainda chega no alvo', () => {
  const taxa = taxaMensal(1200);
  const valor = depositoMensal(100_000, 1_200_000, 12, taxa);
  assert.ok(valor < depositoMensal(100_000, 1_200_000, 12));
  assert.ok(saldoFuturo(100_000, valor, 12, taxa) >= 1_200_000);
  assert.ok(saldoFuturo(100_000, valor - 1, 12, taxa) < 1_200_000);
});

test('aporte no mês não muda o valor mensal, só o quanto falta no mês', () => {
  const r = resumoDaMeta(meta({ movimentacoes: [mov('aporte', 40_000, '2026-01-15')] }), '2026-01-20');
  assert.equal(r.mensal, 100_000);
  assert.equal(r.faltaNoCiclo, 60_000);
  assert.equal(r.cicloFim, '2026-02-09');
});

test('atraso é redistribuído nos meses que sobram', () => {
  const r = resumoDaMeta(meta(), '2026-02-10');
  assert.equal(r.ciclosRestantes, 11);
  assert.equal(r.mensal, 109_091);
  assert.equal(r.situacao, 'atrasada');
  assert.equal(r.diferencaDoPlano, -100_000);
});

test('quem guardou o combinado está em dia', () => {
  const r = resumoDaMeta(meta({ movimentacoes: [mov('aporte', 100_000, '2026-01-31')] }), '2026-02-10');
  assert.equal(r.situacao, 'em_dia');
  assert.equal(r.mensal, 100_000);
});

test('retirada reduz o saldo; rendimento não conta como dinheiro guardado', () => {
  const r = resumoDaMeta(meta({
    movimentacoes: [mov('aporte', 100_000, '2026-01-12'), mov('retirada', 30_000, '2026-01-13'), mov('rendimento', 500, '2026-01-14')],
  }), '2026-01-20');
  assert.equal(r.saldo, 70_500);
  assert.equal(r.guardadoNoCiclo, 70_000);
  assert.equal(r.faltaNoCiclo, 30_000);
});

test('100% só quando bate a meta; prazo vencido tem situação própria', () => {
  const quase = resumoDaMeta(meta({ inicial: 1_199_999 }), '2026-02-01');
  assert.equal(quase.percentual, 99);
  assert.equal(resumoDaMeta(meta({ inicial: 1_200_000 }), '2026-02-01').situacao, 'concluida');
  assert.equal(resumoDaMeta(meta(), '2027-01-11').situacao, 'encerrada');
  assert.equal(resumoDaMeta(meta(), '2027-01-10').situacao, 'atrasada');
});

test('percentual não perde um ponto por ponto flutuante', () => {
  for (const pct of [29, 57, 58]) {
    assert.equal(resumoDaMeta(meta({ alvo: 10_000, inicial: pct * 100 }), '2026-01-10').percentual, pct);
  }
});

test('no último mês cobra tudo o que falta, sem contar com rendimento futuro', () => {
  const base = { alvo: 100_000, inicial: 50_000, taxaAnual: 1000, limite: '2026-02-10' };
  assert.equal(resumoDaMeta(meta(base), '2026-01-10').faltaNoCiclo, 50_000);
  const quase = resumoDaMeta(meta({ ...base, movimentacoes: [mov('aporte', 49_602, '2026-01-10')] }), '2026-01-10');
  assert.equal(quase.faltaNoCiclo, 398);
});

test('prazo menor que um mês vira um ciclo só', () => {
  const r = resumoDaMeta(meta({ limite: '2026-01-25' }), '2026-01-10');
  assert.equal(r.mensal, 1_200_000);
  assert.equal(r.cicloFim, '2026-01-25');
});

test('previsão usa a média real e só aparece depois de 30 dias', () => {
  assert.equal(resumoDaMeta(meta(), '2026-01-20').previsao, null);
  assert.equal(resumoDaMeta(meta(), '2026-03-10').previsao.data, null);
  const r = resumoDaMeta(meta({ movimentacoes: [mov('aporte', 400_000, '2026-01-20')] }), '2026-03-12');
  assert.ok(r.previsao.data < '2027-01-10');
});

test('simulador: meses até o alvo', () => {
  assert.equal(mesesAteAlvo(0, 100_000, 25_000), 4);
  assert.equal(mesesAteAlvo(0, 100_000, 0), null);
});

test('histórico junta o mesmo dia e vai até hoje', () => {
  const pontos = historicoDeSaldo(meta({
    inicial: 100, movimentacoes: [mov('aporte', 50, '2026-02-01'), mov('retirada', 20, '2026-02-01')],
  }), '2026-02-05');
  assert.deepEqual(pontos, [
    { data: '2026-01-10', saldo: 100 }, { data: '2026-02-01', saldo: 130 }, { data: '2026-02-05', saldo: 130 },
  ]);
});

test('leitura de valores digitados', () => {
  for (const [texto, centavos] of [
    ['10.000,50', 1_000_050], ['R$ 10.000', 1_000_000], ['1500', 150_000], ['10.5', 1_050], ['0,07', 7],
    ['abc', null], ['', null], ['-5', null], ['1,234', null],
  ]) assert.equal(lerReais(texto), centavos, texto);
});
