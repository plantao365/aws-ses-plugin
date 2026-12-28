# CLAUDE.md

Convenções do plugin E-mail pelo Amazon SES (Plantão365). O plugin entrega os e-mails do app pela API do SES e mostra o que foi enviado. Visão geral no [README](README.md); contribuição no [CONTRIBUTING](CONTRIBUTING.md).

## Estrutura

| Caminho | Papel |
| --- | --- |
| `plantao365.plugin.json` | manifesto: acesso ao core, seção de menu e permissões |
| `server/index.ts` | registra o transporte e expõe a API em `/api/extensions/aws-ses` |
| `server/auth.ts` | modos de autenticação: validação, cifra e o que a tela pode ver |
| `server/roles-anywhere.ts` | `CreateSession` do IAM Roles Anywhere (assinatura X.509) |
| `server/delivery.ts` | grava, envia e marca o resultado |
| `server/store.ts` | SQL de configuração e envios |
| `server/transport.ts` | converte a mensagem do core em `SendEmail` |
| `migrations/` | tabelas no schema `plugin_aws_ses` |
| `web/` | telas; caminhos e permissões em `web/types.ts` |
| `vendor/` | `plugin-sdk` e `web-sdk` empacotados |

## Idioma

- Código, rotas, chaves JSON e códigos de erro em inglês; texto para o usuário, comentários, testes e commits em pt-BR.

## Entrega de e-mail

- Grave a mensagem antes de enviar. Sem conseguir gravar, não envie: o core tenta de novo.
- Depois que o SES aceitou, nenhuma falha pode voltar ao core (duplicaria o e-mail).
- A falha do envio é registrada e relançada; nunca engula o erro no transporte.
- O core não informa um id da mensagem: a nova tentativa é reconhecida por `contentHash`. Mudou o que entra no hash? Revise o reaproveitamento do registro e o bloqueio de 24 horas após o reenvio manual.
- Um transporte ativo por vez, registrado no `setup`. Fila, layout e tentativas são do core: não crie fila própria.

## Segurança e dados

- Nunca registre destinatário, assunto ou corpo de e-mail em log.
- O padrão é a cadeia do AWS SDK, sem segredo guardado. Os modos de chave de acesso e Roles Anywhere são escolha do administrador.
- Secret access key e chave privada só vão ao banco cifradas por `ctx.crypto` e nunca voltam em resposta, log ou auditoria (`publicAuth`).
- Toda rota declara `auth.requirePermission` com permissão do manifesto. O corpo da mensagem tem permissão própria (`aws-ses.email-content:view`) e é exibido em `iframe` com `sandbox=""`.
- Os e-mails são globais: a permissão dada em uma equipe mostra os de todas.
- Configuração e reenvio gravam `ctx.audit`.
- Ferramenta MCP (`mcpTools`, `mcpWriteTools`) nunca leva destinatário, corpo ou credencial: o app só remove campos chamados `email` e `phone`, então use rota própria e `maskAddresses`.

## Telas

- Siga o padrão do app com o `@plantao365/web-sdk` (`PluginPage`, `FilterBar`, `Pagination`/`usePagination`, `EmptyState`, `FormSection`/`FormActions`, `ConfirmDialog`; tabela `ui-table-wrap`/`ui-table`). Referência: `web/EmailsTab.tsx`.
- Um único item de menu (Integrações); o resto são abas (`?tab=emails|config`). Detalhe (`emails/:id`) e envio de teste (`test`) têm rota própria.
- Feedback de mutação é o toast do host (`successMessage`); não repita o erro em `catch`. Mensagem inline só para erro de carregamento.
- Datas com `formatDateTime` do web-sdk.
- Tela com rota própria (detalhe, envio de teste) tem botão **Voltar** na barra inferior (`ui-actions`), além do breadcrumb.
- CSS só com tokens semânticos, escopado em `.plg-aws-ses`. O `npm run build` reprova cor fixa.

## Banco

- Nunca edite migração publicada: crie o par `NNNN_nome.up.sql` / `.down.sql` seguinte.
- O SQL não tem teste automatizado; confira contra um Postgres antes do PR.

## Testes e checks

- Vitest: `server/index.test.ts` (entrega e configuração) e `web/web.test.tsx` (lista de e-mails).
- Antes do PR: `npm run typecheck && npm test && npm run build`.
- `server/require-shim.ts` precisa ser o primeiro import de `server/index.ts` (o AWS SDK usa `require` no bundle ESM).

## Git e releases

- Commits Gitmoji + Conventional Commits, assunto até 100 caracteres. O gitmoji define a versão: `✨ feat` e `🐛 fix` publicam; `♻️ refactor` e `🔧 chore` não.
- Merge com merge commit, sem squash. Não edite `CHANGELOG.md` à mão. Nunca commite `.env`, chaves `.pem` ou pacotes `.p365`.
- Depois do merge, confirme que a tag e o `.p365` assinado foram publicados.

## Regras do core: fonte única no `app`

Não copie regra do core para cá: a cópia envelhece quando o core muda. Antes de mexer em contrato (`ctx`, `kernelApi`), permissões, telas ou migrações, leia a versão atual no [`plantao365/app`](https://github.com/plantao365/app):

- [`docs/plugins.md`](https://github.com/plantao365/app/blob/main/docs/plugins.md) e o [`CLAUDE.md`](https://github.com/plantao365/app/blob/main/CLAUDE.md) do app. Via CLI: `gh api repos/plantao365/app/contents/docs/plugins.md --jq .content | base64 -d`.
- Quebras de compatibilidade: Discussions › Announcements do `app`.
- O workflow `compat` roda toda semana e abre issue se o plugin deixar de servir ao app mais recente.
