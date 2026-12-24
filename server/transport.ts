import type { SendEmailCommandInput } from "@aws-sdk/client-sesv2";
import type { CoreEmailMessage } from "@plantao365/plugin-sdk";

export interface SesSettings {
  from?: string;
  configurationSet?: string;
}

/** Converte a mensagem do core na chamada `SendEmail` do SES (conteúdo simples, com anexos). */
export function toSendEmailInput(
  message: CoreEmailMessage,
  settings: SesSettings,
): SendEmailCommandInput {
  const from = settings.from || message.from;
  if (!from) {
    throw new Error(
      "Remetente não configurado: preencha o campo no plugin ou defina SMTP_FROM",
    );
  }
  const utf8 = (data: string) => ({ Data: data, Charset: "UTF-8" });
  return {
    FromEmailAddress: from,
    Destination: { ToAddresses: [message.to] },
    ...(settings.configurationSet && {
      ConfigurationSetName: settings.configurationSet,
    }),
    Content: {
      Simple: {
        Subject: utf8(message.subject),
        Body: { Html: utf8(message.html), Text: utf8(message.text) },
        ...(message.attachments.length > 0 && {
          Attachments: message.attachments.map((a) => ({
            FileName: a.filename,
            RawContent: a.content,
            ContentType: a.contentType,
            // O padrão do SES é SEVEN_BIT, que corrompe binário (PNG do logo).
            ContentTransferEncoding: "BASE64" as const,
            ContentId: a.cid,
            ContentDisposition: "INLINE" as const,
          })),
        }),
      },
    },
  };
}
