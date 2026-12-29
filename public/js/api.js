export async function chamar(metodo, caminho, corpo) {
  let resposta;
  try {
    resposta = await fetch(`/api/${caminho}`, {
      method: metodo,
      headers: corpo ? { 'Content-Type': 'application/json' } : {},
      body: corpo && JSON.stringify(corpo),
      keepalive: metodo !== 'GET',
    });
  } catch {
    throw new Error('Sem conexão. Confira sua internet e tente de novo.');
  }
  const dados = await resposta.json().catch(() => null);
  if (!resposta.ok || dados === null) throw new Error(dados?.erro ?? 'O servidor não respondeu como esperado. Tente de novo.');
  return dados;
}

/** Guarda de onde a pessoa veio. Se falhar, a página continua funcionando. */
export function registrarVisita(pagina) {
  const busca = new URLSearchParams(location.search);
  const utm = {};
  for (const [nome, valor] of busca) if (nome.startsWith('utm_')) utm[nome] = valor;
  return chamar('POST', 'visitas', { pagina, referencia: document.referrer, ...utm }).catch(() => null);
}
