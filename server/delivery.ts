import { createHash } from "node:crypto";
import type { CoreEmailMessage, PluginLogger } from "@plantao365/plugin-sdk";
import type { Store, StoredConfig } from "./store.js";
import { toSendEmailInput } from "./transport.js";
import type { SendEmailCommandInput } from "@aws-sdk/client-sesv2";

export interface DeliveryDeps {
  store: Pick<Store, "begin" | "markSent" | "markFailed" | "getConfig">;
  send(config: StoredConfig, input: SendEmailCommandInput): Promise<void>;
  logger: PluginLogger;
}

export const contentHash = (m: CoreEmailMessage) =>
  createHash("sha256")
    .update(JSON.stringify([m.to, m.subject, m.html]))
    .digest("hex");

export const errorText = (err: unknown) =>
  err instanceof Error ? `${err.name}: ${err.message}` : String(err);

/** O erro do SES cita endereços; assistentes de IA não devem recebê-los. */
export const maskAddresses = (value: string) =>
  value.replace(/[^\s@<>()"'`,;:]+@[^\s@<>()"'`,;:]+/g, "[e-mail]");

export function createDelivery({ store, send, logger }: DeliveryDeps) {
  async function attempt(id: string, message: CoreEmailMessage, resend: boolean) {
    try {
      const config = await store.getConfig();
      await send(
        config,
        toSendEmailInput(message, {
          from: config.from ?? undefined,
          configurationSet: config.configurationSet ?? undefined,
        }),
      );
    } catch (err) {
      await store.markFailed(id, errorText(err)).catch((e: unknown) => {
        logger.error({ err: errorText(e) }, "Falha ao registrar o erro do envio");
      });
      throw err;
    }
    // Já saiu: falhar aqui faria o core enviar de novo.
    await store.markSent(id, resend).catch((e: unknown) => {
      logger.error({ err: errorText(e) }, "E-mail enviado, mas o registro não foi atualizado");
    });
  }

  return {
    /** Entrega pedida pelo core: grava primeiro, envia depois. Falha ao gravar impede o envio. */
    async deliver(message: CoreEmailMessage): Promise<void> {
      const id = await store.begin(contentHash(message), message);
      if (id !== null) await attempt(id, message, false);
    },
    /** Reenvio manual de um registro já reservado. */
    resend: (id: string, message: CoreEmailMessage) => attempt(id, message, true),
  };
}
