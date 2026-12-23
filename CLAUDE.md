# CLAUDE.md

Plugin do Plantão365 que entrega os e-mails do app pela API do Amazon SES. Visão geral no [README](README.md); contribuição no [CONTRIBUTING](CONTRIBUTING.md).

## Idioma

- Código, chaves JSON e códigos de erro em inglês; texto para o usuário, comentários, testes e commits em pt-BR.

## Regras do core: fonte única no `app`

Não copie regra do core para cá. Antes de mexer no contrato (`ctx`, `kernelApi`, acessos ao core), leia [`docs/plugins.md`](https://github.com/plantao365/app/blob/main/docs/plugins.md) no `app`. O workflow `compat` roda toda semana e abre issue se o plugin deixar de servir ao app mais recente.

## Cuidados

- Nunca registre destinatário, assunto ou corpo de e-mail em log.
- Credenciais vêm da cadeia padrão do AWS SDK; não crie campo de configuração para chave ou senha.
- `server/require-shim.ts` precisa ser o primeiro import de `server/index.ts`.
- Grave a mensagem antes de enviar; depois do envio aceito, nenhuma falha pode voltar ao core (duplicaria o e-mail).
- Nunca edite migração publicada: crie o par seguinte em `migrations/`.
- Telas em `web/`, no padrão das listagens do app; permissões no manifesto.
