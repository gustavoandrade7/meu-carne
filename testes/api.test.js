// Testa a API rodando de verdade. Uso: npm run dev (em outro terminal) e npm run test:api
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hojeEmSaoPaulo, somarDias, somarMeses } from '../public/js/calculo.js';

const BASE = process.env.BASE_URL ?? 'http://localhost:8787';
const hoje = hojeEmSaoPaulo();
const metaValida = { nome: 'Viagem', alvo: 600_000, inicial: 10_000, taxaAnual: 0, limite: somarMeses(hoje, 6) };

function navegador() {
  let cookie = '';
  return async (metodo, caminho, corpo) => {
    const r = await fetch(`${BASE}/api/${caminho}`, {
      method: metodo,
      headers: { ...(cookie && { Cookie: cookie }), ...(corpo && { 'Content-Type': 'application/json' }) },
      body: corpo && JSON.stringify(corpo),
    });
    cookie = r.headers.get('set-cookie')?.split(';')[0] ?? cookie;
    return { status: r.status, corpo: await r.json(), renovou: r.headers.has('set-cookie') };
  };
}

test('meta: cria, lista, edita e exclui', async () => {
  const api = navegador();
  const { status, corpo: { id } } = await api('POST', 'metas', metaValida);
  assert.equal(status, 201);
  assert.equal((await api('PUT', `metas/${id}`, { ...metaValida, nome: 'Viagem longa' })).status, 200);
  const { corpo: [meta] } = await api('GET', 'metas');
  assert.equal(meta.nome, 'Viagem longa');
  assert.equal(meta.inicio, hoje);
  assert.equal((await api('DELETE', `metas/${id}`)).status, 200);
  assert.deepEqual((await api('GET', 'metas')).corpo, []);
});

test('meta: recusa dados inválidos com mensagem', async () => {
  const api = navegador();
  for (const ruim of [{ nome: ' ' }, { alvo: 0 }, { alvo: 10.5 }, { inicial: 600_000 }, { limite: hoje }, { limite: '2030-02-31' }, { taxaAnual: -1 }]) {
    const { status, corpo } = await api('POST', 'metas', { ...metaValida, ...ruim });
    assert.equal(status, 400, JSON.stringify(ruim));
    assert.ok(corpo.erro);
  }
});

test('movimentações: o saldo nunca fica negativo', async () => {
  const api = navegador();
  const { corpo: { id } } = await api('POST', 'metas', metaValida);
  const mover = (tipo, valor, data = hoje) => api('POST', `metas/${id}/movimentacoes`, { tipo, valor, data });
  const aporte = await mover('aporte', 20_000);
  assert.equal(aporte.status, 201);
  assert.equal((await mover('retirada', 30_001)).status, 409);
  const retiradas = await Promise.all([mover('retirada', 30_000), mover('retirada', 30_000)]);
  assert.deepEqual(retiradas.map((r) => r.status).sort(), [201, 409]);
  assert.equal((await api('DELETE', `metas/${id}/movimentacoes/${aporte.corpo.id}`)).status, 409);
  assert.equal((await mover('aporte', 100, somarDias(hoje, 1))).status, 400);
  assert.equal((await mover('aporte', 100, somarDias(hoje, -1))).status, 400, 'antes da criação da meta');
  await api('DELETE', `metas/${id}`);
});

test('uma pessoa não vê nem altera a meta de outra', async () => {
  const ana = navegador();
  const bia = navegador();
  const { corpo: { id } } = await ana('POST', 'metas', metaValida);
  await bia('POST', 'visitas', { pagina: '/' });
  assert.deepEqual((await bia('GET', 'metas')).corpo, []);
  assert.equal((await bia('PUT', `metas/${id}`, metaValida)).status, 404);
  assert.equal((await bia('DELETE', `metas/${id}`)).status, 404);
  assert.equal((await bia('POST', `metas/${id}/movimentacoes`, { tipo: 'aporte', valor: 1, data: hoje })).status, 404);
  await ana('DELETE', `metas/${id}`);
});

test('origens: visita com UTM vira conversão uma única vez', async () => {
  const api = navegador();
  const campanha = `teste-${crypto.randomUUID().slice(0, 8)}`;
  const visita = { pagina: '/', utm_source: 'Instagram', utm_medium: 'bio', utm_campaign: campanha };
  const linha = async () => (await api('GET', 'origens')).corpo.origens.find((o) => o.campanha === campanha);

  assert.equal((await api('POST', 'visitas', visita)).corpo.nova, true);
  assert.equal((await api('POST', 'visitas', visita)).corpo.nova, false, 'recarregar não conta de novo');
  assert.equal((await api('POST', 'visitas', { pagina: '/app' })).corpo.nova, false, 'abrir o app não conta de novo');
  assert.deepEqual(await linha(), { origem: 'instagram', midia: 'bio', campanha, visitas: 1, convertidas: 0 });

  const ids = [];
  for (let i = 0; i < 2; i++) ids.push((await api('POST', 'metas', metaValida)).corpo.id);
  assert.equal((await linha()).convertidas, 1);
  for (const id of ids) await api('DELETE', `metas/${id}`);
});

test('visitas: site de origem não se perde e o cookie é renovado', async () => {
  const api = navegador();
  await api('POST', 'visitas', { pagina: '/' });
  const recarga = await api('POST', 'visitas', { pagina: '/' });
  assert.equal(recarga.corpo.nova, false);
  assert.equal(recarga.renovou, true);
  const google = { pagina: '/', referencia: 'https://www.google.com/' };
  assert.equal((await api('POST', 'visitas', google)).corpo.nova, true);
  assert.equal((await api('POST', 'visitas', google)).corpo.nova, false);
});
