-- Dinheiro em centavos (inteiro). Datas em texto ISO. pessoa_id é o hash do cookie, nunca o cookie.

CREATE TABLE metas (
  id          TEXT PRIMARY KEY,
  pessoa_id   TEXT NOT NULL,
  nome        TEXT NOT NULL,
  alvo        INTEGER NOT NULL CHECK (alvo > 0),
  inicial     INTEGER NOT NULL DEFAULT 0 CHECK (inicial >= 0),
  taxa_anual  INTEGER NOT NULL DEFAULT 0 CHECK (taxa_anual BETWEEN 0 AND 10000), -- 1050 = 10,50% ao ano
  inicio      TEXT NOT NULL,
  limite      TEXT NOT NULL,
  criada_em   TEXT NOT NULL
);
CREATE INDEX metas_por_pessoa ON metas (pessoa_id, criada_em);

CREATE TABLE movimentacoes (
  id         TEXT PRIMARY KEY,
  meta_id    TEXT NOT NULL REFERENCES metas (id) ON DELETE CASCADE,
  tipo       TEXT NOT NULL CHECK (tipo IN ('aporte', 'retirada', 'rendimento')),
  valor      INTEGER NOT NULL CHECK (valor > 0),
  data       TEXT NOT NULL,
  nota       TEXT NOT NULL DEFAULT '',
  criada_em  TEXT NOT NULL
);
CREATE INDEX movimentacoes_por_meta ON movimentacoes (meta_id, data);

CREATE TABLE visitas (
  id             TEXT PRIMARY KEY,
  pessoa_id      TEXT NOT NULL,
  pagina         TEXT NOT NULL,
  origem         TEXT NOT NULL, -- utm_source, ou o site de onde veio, ou 'direto'
  utm_source     TEXT,
  utm_medium     TEXT,
  utm_campaign   TEXT,
  utm_content    TEXT,
  utm_term       TEXT,
  criada_em      TEXT NOT NULL,
  convertida_em  TEXT          -- quando a visita virou meta cadastrada
);
CREATE INDEX visitas_por_pessoa ON visitas (pessoa_id, criada_em);
