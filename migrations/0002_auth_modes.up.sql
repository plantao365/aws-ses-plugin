-- Modo de autenticação na AWS. Instalações existentes seguem com a credencial do ambiente.
-- Colunas *_enc guardam o blob cifrado por ctx.crypto; nunca o valor em claro.
ALTER TABLE config
  ADD COLUMN auth_mode text NOT NULL DEFAULT 'environment'
    CHECK (auth_mode IN ('environment', 'keys', 'anywhere')),
  ADD COLUMN access_key_id text,
  ADD COLUMN secret_access_key_enc text,
  ADD COLUMN trust_anchor_arn text,
  ADD COLUMN profile_arn text,
  ADD COLUMN role_arn text,
  ADD COLUMN certificate text,
  ADD COLUMN private_key_enc text;
