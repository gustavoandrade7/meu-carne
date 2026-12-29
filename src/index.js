import { hojeEmSaoPaulo } from '../public/js/calculo.js';
import { ErroDeValidacao, validarMeta, validarMovimentacao, validarVisita } from './validacao.js';

const COOKIE = 'carne_pessoa';
const UM_ANO = 31_536_000;
const MAX_METAS = 50;
const MAX_MOVIMENTACOES = 2000;

// Soma com sinal das movimentações da meta em `metas.id`.
const SOMA = `COALESCE((SELECT SUM(CASE tipo WHEN 'retirada' THEN -valor ELSE valor END)
  FROM movimentacoes WHERE meta_id = metas.id), 0)`;

const json = (dados, status = 200, headers = {}) =>
  Response.json(dados, { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers } });
const erro = (mensagem, status) => json({ erro: mensagem }, status);
const naoEncontrada = () => erro('Não encontramos essa meta neste navegador.', 404);
const minutosAtras = (min) => new Date(Date.now() - min * 60_000).toISOString();

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (!pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    try {
      return await rotear(request, env, pathname.split('/').slice(2));
    } catch (e) {
      if (e instanceof ErroDeValidacao) return erro(e.message, 400);
      console.error(e);
      return erro('Algo falhou do nosso lado. Tente de novo em instantes.', 500);
    }
  },
};

async function rotear(request, env, [recurso, id, sub, subId]) {
  const { method } = request;
  if (method !== 'GET') {
    const ip = request.headers.get('CF-Connecting-IP') ?? 'local';
    const { success } = await env.LIMITE.limit({ key: ip });
    if (!success) return erro('Muitas ações seguidas. Espere um minuto e tente de novo.', 429);
  }

  if (recurso === 'visitas' && method === 'POST' && !id) return registrarVisita(request, env);
  if (recurso === 'origens' && method === 'GET' && !id) return listarOrigens(env);
  if (recurso !== 'metas') return erro('Endereço não encontrado.', 404);

  const pessoa = await lerPessoa(request);
  if (!id) {
    if (method === 'GET') return listarMetas(env, pessoa);
    if (method === 'POST') return criarMeta(request, env, pessoa);
  } else if (!pessoa) {
    return naoEncontrada();
  } else if (!sub) {
    if (method === 'PUT') return editarMeta(request, env, pessoa, id);
    if (method === 'DELETE') return excluirMeta(env, pessoa, id);
  } else if (sub === 'movimentacoes') {
    if (method === 'POST' && !subId) return criarMovimentacao(request, env, pessoa, id);
    if (method === 'DELETE' && subId) return excluirMovimentacao(env, pessoa, id, subId);
  }
  return erro('Endereço não encontrado.', 404);
}

// ---------- Pessoa: um código aleatório no cookie, sem cadastro nem senha ----------

function lerCodigo(request) {
  return request.headers.get('Cookie')?.match(new RegExp(`(?:^|;\\s*)${COOKIE}=([\\w-]{36})(?:;|$)`))?.[1];
}

async function lerPessoa(request) {
  const codigo = lerCodigo(request);
  return codigo ? hash(codigo) : null;
}

const gravarCookie = (codigo) => ({ 'Set-Cookie': `${COOKIE}=${codigo}; Path=/; Max-Age=${UM_ANO}; HttpOnly; Secure; SameSite=Lax` });

async function novaPessoa() {
  const codigo = crypto.randomUUID();
  return { pessoa: await hash(codigo), cookie: gravarCookie(codigo) };
}

async function hash(texto) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texto));
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function lerCorpo(request) {
  // Exigir JSON impede que um formulário de outro site grave dados aqui.
  if (!request.headers.get('Content-Type')?.includes('application/json')) throw new ErroDeValidacao('Envie os dados em JSON.');
  const corpo = await request.json().catch(() => null);
  if (!corpo || typeof corpo !== 'object') throw new ErroDeValidacao('Os dados enviados não são um JSON válido.');
  return corpo;
}

// ---------- Metas ----------

async function listarMetas(env, pessoa) {
  if (!pessoa) return json([]);
  const [metas, movimentacoes] = await env.DB.batch([
    env.DB.prepare('SELECT * FROM metas WHERE pessoa_id = ? ORDER BY criada_em DESC').bind(pessoa),
    env.DB.prepare(`SELECT m.* FROM movimentacoes m JOIN metas ON metas.id = m.meta_id
      WHERE metas.pessoa_id = ? ORDER BY m.data DESC, m.criada_em DESC`).bind(pessoa),
  ]);
  const porMeta = Map.groupBy(movimentacoes.results, (m) => m.meta_id);
  return json(metas.results.map((m) => ({
    id: m.id, nome: m.nome, alvo: m.alvo, inicial: m.inicial, taxaAnual: m.taxa_anual, inicio: m.inicio, limite: m.limite,
    movimentacoes: (porMeta.get(m.id) ?? []).map(({ id, tipo, valor, data, nota }) => ({ id, tipo, valor, data, nota })),
  })));
}

async function criarMeta(request, env, pessoaAtual) {
  const hoje = hojeEmSaoPaulo();
  const meta = validarMeta(await lerCorpo(request), hoje);
  const { pessoa, cookie } = pessoaAtual ? { pessoa: pessoaAtual, cookie: {} } : await novaPessoa();
  const id = crypto.randomUUID();
  const agora = new Date().toISOString();

  // A meta e a conversão da visita entram juntas, ou não entra nenhuma.
  const [criada] = await env.DB.batch([
    env.DB.prepare(`INSERT INTO metas (id, pessoa_id, nome, alvo, inicial, taxa_anual, inicio, limite, criada_em)
      SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9 WHERE (SELECT COUNT(*) FROM metas WHERE pessoa_id = ?2) < ${MAX_METAS}`)
      .bind(id, pessoa, meta.nome, meta.alvo, meta.inicial, meta.taxaAnual, hoje, meta.limite, agora),
    // Crédito para a última visita com origem conhecida nos últimos 30 dias; sem ela, para a última visita direta.
    env.DB.prepare(`UPDATE visitas SET convertida_em = COALESCE(convertida_em, ?1)
      WHERE EXISTS (SELECT 1 FROM metas WHERE id = ?4) AND id = (
        SELECT id FROM visitas WHERE pessoa_id = ?2 AND criada_em >= ?3
        ORDER BY origem <> 'direto' DESC, criada_em DESC LIMIT 1)`)
      .bind(agora, pessoa, minutosAtras(30 * 24 * 60), id),
  ]);
  if (!criada.meta.changes) return erro(`Você já tem ${MAX_METAS} metas. Exclua uma para criar outra.`, 409);
  return json({ id }, 201, cookie);
}

async function editarMeta(request, env, pessoa, id) {
  const atual = await env.DB.prepare('SELECT limite FROM metas WHERE id = ? AND pessoa_id = ?').bind(id, pessoa).first();
  if (!atual) return naoEncontrada();
  const meta = validarMeta(await lerCorpo(request), hojeEmSaoPaulo(), atual.limite);
  const { meta: { changes } } = await env.DB.prepare(`UPDATE metas SET nome = ?1, alvo = ?2, inicial = ?3, taxa_anual = ?4, limite = ?5
    WHERE id = ?6 AND pessoa_id = ?7 AND ?3 + ${SOMA} >= 0`)
    .bind(meta.nome, meta.alvo, meta.inicial, meta.taxaAnual, meta.limite, id, pessoa).run();
  return changes ? json({ id }) : erro('Com esse valor inicial, as retiradas ficariam maiores que o saldo.', 409);
}

async function excluirMeta(env, pessoa, id) {
  const { results } = await env.DB.prepare('DELETE FROM metas WHERE id = ? AND pessoa_id = ? RETURNING id').bind(id, pessoa).all();
  return results.length ? json({ id }) : naoEncontrada();
}

// ---------- Movimentações ----------
// O saldo é conferido dentro do próprio comando SQL: dois cliques ao mesmo tempo não deixam saldo negativo.

async function criarMovimentacao(request, env, pessoa, metaId) {
  const corpo = await lerCorpo(request);
  const meta = await env.DB.prepare(`SELECT inicio, (SELECT COUNT(*) FROM movimentacoes WHERE meta_id = metas.id) AS total
    FROM metas WHERE id = ? AND pessoa_id = ?`).bind(metaId, pessoa).first();
  if (!meta) return naoEncontrada();
  const m = validarMovimentacao(corpo, meta.inicio, hojeEmSaoPaulo());
  if (meta.total >= MAX_MOVIMENTACOES) return erro('Esta meta chegou ao limite de movimentações.', 409);

  const id = crypto.randomUUID();
  const { meta: { changes } } = await env.DB.prepare(`INSERT INTO movimentacoes (id, meta_id, tipo, valor, data, nota, criada_em)
    SELECT ?1, id, ?2, ?3, ?4, ?5, ?6 FROM metas
    WHERE id = ?7 AND pessoa_id = ?8 AND (?2 <> 'retirada' OR inicial + ${SOMA} >= ?3)`)
    .bind(id, m.tipo, m.valor, m.data, m.nota, new Date().toISOString(), metaId, pessoa).run();
  return changes ? json({ id }, 201) : erro('A retirada é maior que o saldo da meta.', 409);
}

async function excluirMovimentacao(env, pessoa, metaId, id) {
  const existe = await env.DB.prepare(`SELECT 1 FROM movimentacoes m JOIN metas ON metas.id = m.meta_id
    WHERE m.id = ? AND metas.id = ? AND metas.pessoa_id = ?`).bind(id, metaId, pessoa).first();
  if (!existe) return erro('Essa movimentação não existe mais.', 404);
  const { meta: { changes } } = await env.DB.prepare(`DELETE FROM movimentacoes WHERE id = ?1 AND (tipo = 'retirada' OR
    (SELECT inicial + ${SOMA} FROM metas WHERE id = ?2) >= valor)`).bind(id, metaId).run();
  return changes ? json({ id }) : erro('Sem esse valor, as retiradas ficariam maiores que o saldo. Exclua a retirada antes.', 409);
}

// ---------- Visitas e origens ----------

async function registrarVisita(request, env) {
  const visita = validarVisita(await lerCorpo(request), new URL(request.url).hostname);
  let pessoa = await lerPessoa(request);
  let cookie;
  if (pessoa) {
    // Cada visita renova o prazo do cookie: quem continua usando não perde as metas depois de um ano.
    cookie = gravarCookie(lerCodigo(request));
    const ultima = await env.DB.prepare('SELECT * FROM visitas WHERE pessoa_id = ? ORDER BY criada_em DESC LIMIT 1').bind(pessoa).first();
    if (ultima && mesmaVisita(visita, ultima)) return json({ nova: false }, 200, cookie);
  } else {
    ({ pessoa, cookie } = await novaPessoa());
  }
  const { source, medium, campaign, content, term } = visita.utm;
  await env.DB.prepare(`INSERT INTO visitas
    (id, pessoa_id, pagina, origem, utm_source, utm_medium, utm_campaign, utm_content, utm_term, criada_em)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .bind(crypto.randomUUID(), pessoa, visita.pagina, visita.origem, source, medium, campaign, content, term, new Date().toISOString()).run();
  return json({ nova: true }, 201, cookie);
}

/** Recarregar a página ou voltar ao app para lançar um aporte não é uma visita nova. */
function mesmaVisita(visita, ultima) {
  if (visita.temUtm) {
    const mesmoLink = Object.entries(visita.utm).every(([campo, valor]) => ultima[`utm_${campo}`] === valor);
    return mesmoLink && ultima.criada_em >= minutosAtras(30);
  }
  if (visita.origem !== 'direto' && visita.origem !== ultima.origem) return false; // chegou por outro site
  return visita.pagina === '/app' || ultima.criada_em >= minutosAtras(30);
}

async function listarOrigens(env) {
  const [total, linhas] = await env.DB.batch([
    env.DB.prepare('SELECT COUNT(*) AS visitas, COUNT(convertida_em) AS convertidas FROM visitas'),
    env.DB.prepare(`SELECT origem, utm_medium AS midia, utm_campaign AS campanha, COUNT(*) AS visitas, COUNT(convertida_em) AS convertidas
      FROM visitas GROUP BY origem, utm_medium, utm_campaign ORDER BY visitas DESC, convertidas DESC LIMIT 50`),
  ]);
  return json({ ...total.results[0], origens: linhas.results });
}
