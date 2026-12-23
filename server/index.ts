import "./require-shim.js";
import { SESv2Client } from "@aws-sdk/client-sesv2";
import { definePlugin } from "@plantao365/plugin-sdk";
import { createSendEmail, toSendEmailInput } from "./transport.js";

const text = (value: unknown) =>
  typeof value === "string" && value.trim() ? value.trim() : undefined;

let client: SESv2Client | undefined;

/**
 * Registra o SES como transporte de e-mail do app. As credenciais vêm da cadeia padrão do AWS SDK
 * (role da task ou da instância, ou variáveis `AWS_*`): nada de segredo nas configurações.
 */
export default definePlugin({
  setup(ctx) {
    if (!ctx.core.email) {
      throw new Error(
        "Autorize o acesso “Entregar os e-mails do app” na instalação do plugin",
      );
    }
    const region = text(ctx.settings.region);
    const settings = {
      from: text(ctx.settings.from),
      configurationSet: text(ctx.settings.configurationSet),
    };
    const ses = new SESv2Client(region ? { region } : {});
    client = ses;
    ctx.core.email.registerTransport({
      async send(message) {
        await ses.send(createSendEmail(toSendEmailInput(message, settings)));
      },
    });
  },
  teardown() {
    client?.destroy();
    client = undefined;
  },
});
