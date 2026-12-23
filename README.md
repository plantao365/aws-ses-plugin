<p align="center"><img src="docs/aws-ses-icon.svg" width="96" alt="Plantão365 + Amazon SES" /></p>

# E-mail pelo Amazon SES: plugin do Plantão365

[![ci](https://github.com/plantao365/aws-ses-plugin/actions/workflows/ci.yml/badge.svg)](https://github.com/plantao365/aws-ses-plugin/actions/workflows/ci.yml)

Entrega os e-mails do [Plantão365](https://github.com/plantao365/app) pela API do Amazon SES, no lugar do SMTP. Útil para quem não quer (ou não pode) criar um usuário IAM com senha SMTP: a autenticação usa a role da task ou da instância.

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
    }
  ]
}
```

No ECS, anexe a política à **task role** (não à execution role). Fora da AWS, use as variáveis `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` e `AWS_REGION`.

## Instalação

1. Baixe o `.p365` do [último release](https://github.com/plantao365/aws-ses-plugin/releases/latest).
2. Em **Configuração › Plugins › Instalados › Instalar de arquivo**, envie o pacote e autorize o acesso **Entregar os e-mails do app**. O plugin passa a ver destinatários e conteúdo de todos os e-mails.
3. Habilite o plugin e, se precisar, preencha as configurações.

## Configuração

| Campo             | Uso                                                        |
| ----------------- | ---------------------------------------------------------- |
| Remetente         | Identidade verificada no SES. Vazio: `SMTP_FROM`           |
| Região do SES     | Ex.: `us-east-1`. Vazio: `AWS_REGION`                      |
| Configuration set | Opcional                                                   |

## Comportamento

- Com o plugin ativo, o SMTP não é usado.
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
