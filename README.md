<p align="center"><img src="docs/aws-ses-icon.png" width="96" alt="Plantão365 + Amazon SES" /></p>

# E-mail pelo Amazon SES: plugin do Plantão365

[![ci](https://github.com/plantao365/aws-ses-plugin/actions/workflows/ci.yml/badge.svg)](https://github.com/plantao365/aws-ses-plugin/actions/workflows/ci.yml)

Entrega os e-mails do [Plantão365](https://github.com/plantao365/app) pela API do Amazon SES, no lugar do SMTP. Útil para quem não quer (ou não pode) criar um usuário IAM com senha SMTP. Funciona na AWS e fora dela: o modo de autenticação é escolhido na tela.

A fila, o layout e as novas tentativas continuam no core. Quem usa outro provedor pode seguir com SMTP ou escrever o próprio plugin: veja [transporte de e-mail](https://github.com/plantao365/app/blob/main/docs/plugins.md).

## Requisitos

- Plantão365 com kernel de plugins 2.10.0 ou mais novo (`kernelApi` `^2.10.0`).
- Identidade (domínio ou endereço) verificada no SES. Em sandbox, o SES só entrega para destinatários verificados.
- Credenciais AWS disponíveis para o processo da API, com permissão de envio:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": ["ses:SendEmail", "ses:SendRawEmail"],
      "Resource": "*",
      "Condition": {
        "StringEquals": { "ses:FromAddress": "noreply@exemplo.com" }
      }
    },
    { "Effect": "Allow", "Action": "ses:GetAccount", "Resource": "*" }
  ]
}
```

`ses:GetAccount` só é usada pelo botão **Testar conexão**.

No ECS, anexe a política à **task role** (não à execution role).

## Autenticação

Escolha em **Integrações › E-mail › Configuração**:

| Modo                   | Quando usar                | O que informar                                                                      |
| ---------------------- | -------------------------- | ----------------------------------------------------------------------------------- |
| Role do ambiente (IAM) | Na AWS (padrão)            | Nada: vale a cadeia do AWS SDK (role da task, do pod ou da instância, ou `AWS_*`)   |
| Chaves de acesso AWS   | Qualquer ambiente          | Access key ID e secret access key de um usuário IAM com a política acima            |
| IAM Roles Anywhere     | Fora da AWS ou on-premise  | ARNs do trust anchor, do profile e da role, certificado e chave privada (PEM, sem senha) |

Fora da AWS, escolha também a região do SES na tela. No Roles Anywhere, a role precisa confiar em `rolesanywhere.amazonaws.com` (`sts:AssumeRole`, `sts:TagSession` e `sts:SetSourceIdentity`) e o profile precisa permiti-la.

Os dois últimos modos guardam segredo, cifrado pelo core: o servidor precisa de `ENCRYPTION_KEY` e o plugin, dos acessos **Criptografar segredos** e **Decifrar segredos**. Quem atualiza o plugin autoriza esses acessos na tela **Plugins**. Trocar de modo apaga a credencial do anterior.

O passo a passo para associar a role e entregar as credenciais (ECS, EC2 com Docker, EKS e fora da AWS) está na wiki, em [Configuração AWS](https://github.com/plantao365/aws-ses-plugin/wiki/Configuracao-AWS).

## Instalação

1. Baixe o `.p365` do [último release](https://github.com/plantao365/aws-ses-plugin/releases/latest).
2. Em **Configuração › Plugins › Instalados › Instalar de arquivo**, envie o pacote e autorize o acesso **Entregar os e-mails do app**. O plugin passa a ver destinatários e conteúdo de todos os e-mails.
3. Habilite o plugin e abra **Integrações › E-mail**.

## Telas

![Visão geral do plugin](docs/visao-geral.png)

| Aba          | O que faz                                                                  |
| ------------ | -------------------------------------------------------------------------- |
| Visão geral  | Situação da integração, preparação, falhas e últimos envios                |
| E-mails      | Lista, busca, filtros, detalhe do erro, conteúdo e reenvio das falhas      |
| Configuração | Autenticação, remetente, região, teste de conexão e envio de teste         |

A lista mostra só o que passou pelo plugin: e-mails anteriores à ativação não aparecem.

## Permissões

| Permissão                    | Libera                                     |
| ---------------------------- | ------------------------------------------ |
| `aws-ses.config:manage`      | Configuração e testes                      |
| `aws-ses.email:view`         | Destinatário, título e situação            |
| `aws-ses.email-content:view` | Corpo da mensagem (pode ter link de acesso) |
| `aws-ses.email:resend`       | Reenviar falhas                            |

Os e-mails são globais: quem tem a permissão em uma equipe vê os de todas.

## Assistentes de IA (MCP)

Consultas e alterações para ChatGPT, Claude Code e outros assistentes, pelo servidor MCP do Plantão365 com `MCP_ENABLED=true`. Consultas a partir da versão 2.19.0; alterações a partir da 2.23.0, com `MCP_WRITE_ENABLED=true`. Versões anteriores do app ignoram os campos.

| Ferramenta de consulta       | O que mostra                                                     | Permissão              |
| ---------------------------- | ---------------------------------------------------------------- | ---------------------- |
| `aws-ses_status`             | Remetente, região, autenticação, enviados em 7 dias e falhas     | `aws-ses.email:view`   |
| `aws-ses_list_failed_emails` | Até 50 falhas mais recentes: título, tentativas e erro           | `aws-ses.email:view`   |

| Ferramenta de alteração   | O que faz                                                  | Permissão               |
| ------------------------- | ---------------------------------------------------------- | ----------------------- |
| `aws-ses_set_sender`      | Define remetente, região e configuration set               | `aws-ses.config:manage` |
| `aws-ses_test_connection` | Testa o acesso ao SES com a configuração salva             | `aws-ses.config:manage` |
| `aws-ses_send_test_email` | Envia um e-mail de teste para o endereço informado         | `aws-ses.config:manage` |
| `aws-ses_resend_email`    | Reenvia um e-mail com falha                                | `aws-ses.email:resend`  |

As de alteração nascem desligadas, e o assistente é orientado a pedir confirmação à pessoa antes de cada uma. O administrador escolhe o que publicar na revisão do plugin ou em **Plugins → Editar**.

O assistente recebe o remetente da instalação e, no teste de conexão, o ARN da identidade AWS. Destinatários, corpo das mensagens e credenciais não são enviados: autenticação e consulta de um e-mail específico ficam só na tela. Como usar: [wiki do MCP](https://github.com/plantao365/app/wiki/MCP-Guia-de-Uso).

## Dados guardados

Cada mensagem (destinatário, título, corpo e anexos) é gravada no schema `plugin_aws_ses` antes do envio. Ainda não há expurgo automático.

## Comportamento

- Com o plugin ativo, o SMTP não é usado.
- Se não for possível gravar a mensagem, ela não é enviada e o core tenta de novo.
- Se o plugin habilitado falhar, os e-mails ficam pendentes; não saem por SMTP.
- Desabilitar o plugin devolve a entrega ao SMTP.

## Desenvolvimento

```sh
npm ci
npm run typecheck
npm test
npm run build
```

O `plugin-sdk` está em `vendor/` como `.tgz`, gerado a partir do core. Fluxo e release: [CONTRIBUTING](CONTRIBUTING.md).

## Licença

[GNU Affero General Public License v3.0](LICENSE) (`AGPL-3.0-only`).
