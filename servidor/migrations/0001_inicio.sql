-- Um bolão por instalação. Só totais: nenhum registro individual sai do aparelho.
CREATE TABLE participantes (
  id TEXT PRIMARY KEY,
  chave TEXT NOT NULL, -- SHA-256 da chave que fica no aparelho
  apelido TEXT NOT NULL,
  apelido_unico TEXT NOT NULL UNIQUE,
  dono INTEGER NOT NULL DEFAULT 0,
  palpite INTEGER,
  latas INTEGER NOT NULL DEFAULT 0,
  copos INTEGER NOT NULL DEFAULT 0,
  ml INTEGER NOT NULL DEFAULT 0,
  entrou_em TEXT NOT NULL,
  enviado_em TEXT
);
