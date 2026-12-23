import "./require-shim.js";
import {
  GetAccountCommand,
  SendEmailCommand,
  SESv2Client,
} from "@aws-sdk/client-sesv2";
import { definePlugin } from "@plantao365/plugin-sdk";
import { createDelivery, errorText } from "./delivery.js";
import { createStore, type SesConfig } from "./store.js";

/** Permissões declaradas em plantao365.plugin.json (o kernel prefixa com o id do plugin). */
export const PERMISSION = {
  manageConfig: "aws-ses.config:manage",
  viewEmails: "aws-ses.email:view",
  viewContent: "aws-ses.email-content:view",
  resend: "aws-ses.email:resend",
} as const;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ADDRESS = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

const clients = new Map<string, SESv2Client>();

function sesClient(region: string | null): SESv2Client {
  const key = region ?? "";
  let client = clients.get(key);
  if (!client) {
    client = new SESv2Client(region ? { region } : {});
    clients.set(key, client);
  }
  return client;
}

const text = (value: unknown) =>
  typeof value === "string" && value.trim() ? value.trim() : null;

export function parseConfig(body: unknown): SesConfig | string {
  const b = (body ?? {}) as Record<string, unknown>;
  const config = {
    from: text(b.from),
    region: text(b.region),
    configurationSet: text(b.configurationSet),
  };
  if (config.from && !ADDRESS.test(config.from)) return "Informe um e-mail de remetente válido.";
  if (config.region && !/^[a-z]{2,4}(-[a-z]+)+-\d$/.test(config.region))
    return "Informe uma região válida, como us-east-1.";
  if (config.configurationSet && !/^[A-Za-z0-9_-]{1,64}$/.test(config.configurationSet))
    return "O configuration set aceita letras, números, hífen e sublinhado (até 64).";
  return config;
}

/**
 * Registra o SES como transporte de e-mail do app e expõe as telas. As credenciais vêm da cadeia
 * padrão do AWS SDK (role da task ou da instância, ou `AWS_*`): nenhum segredo é guardado.
 */
export default definePlugin({
  setup(ctx) {
    if (!ctx.core.email) {
      throw new Error("Autorize o acesso “Entregar os e-mails do app” na instalação do plugin");
    }
    const store = createStore(ctx.withSchema);
    const delivery = createDelivery({
      store,
      logger: ctx.logger,
      send: async (region, input) => {
        await sesClient(region).send(new SendEmailCommand(input));
      },
    });
    ctx.core.email.registerTransport({ send: delivery.deliver });

    const { router, auth } = ctx;
    const notFound = { error: "not_found", message: "E-mail não encontrado." };

    router.get("/overview", auth.requirePermission(PERMISSION.viewEmails, PERMISSION.manageConfig), async (c) => {
      const [config, stats] = await Promise.all([store.getConfig(), store.stats()]);
      return c.json({ config, stats });
    });

    router.get("/config", auth.requirePermission(PERMISSION.manageConfig), async (c) =>
      c.json({ config: await store.getConfig() }),
    );

    router.put("/config", auth.requirePermission(PERMISSION.manageConfig), async (c) => {
      const config = parseConfig(await c.req.json().catch(() => null));
      if (typeof config === "string") return c.json({ error: "invalid_config", message: config }, 400);
      await ctx.withSchema(async (tx) => {
        await store.saveConfig(tx, config);
        await ctx.audit(tx, {
          actorId: c.get("user")!.id,
          action: "config.updated",
          entityType: "ses_config",
          after: config,
        });
      });
      return c.json({ config });
    });

    router.post("/test-connection", auth.requirePermission(PERMISSION.manageConfig), async (c) => {
      const { region } = await store.getConfig();
      try {
        const account = await sesClient(region).send(new GetAccountCommand({}));
        return c.json({
          sendingEnabled: account.SendingEnabled ?? false,
          productionAccess: account.ProductionAccessEnabled ?? false,
        });
      } catch (err) {
        return c.json({ error: "ses_unreachable", message: errorText(err).slice(0, 300) }, 502);
      }
    });

    router.post("/test-email", auth.requirePermission(PERMISSION.manageConfig), async (c) => {
      const to = text(((await c.req.json().catch(() => null)) as { to?: unknown } | null)?.to);
      if (!to || !ADDRESS.test(to))
        return c.json({ error: "invalid_to", message: "Informe um e-mail válido." }, 400);
      if (!(await store.getConfig()).from)
        return c.json({ error: "from_required", message: "Salve o remetente antes de enviar o teste." }, 422);
      const body = `Envio de teste do Plantão365 em ${new Date().toISOString()}.`;
      try {
        await delivery.deliver({
          to,
          subject: "Teste de envio pelo Amazon SES",
          html: `<p>${body}</p>`,
          text: body,
          attachments: [],
        });
      } catch (err) {
        return c.json({ error: "send_failed", message: errorText(err).slice(0, 300) }, 502);
      }
      return c.json({ ok: true });
    });

    router.get("/emails", auth.requirePermission(PERMISSION.viewEmails), async (c) =>
      c.json(await store.list()),
    );

    router.get("/emails/:id", auth.requirePermission(PERMISSION.viewEmails), async (c) => {
      const id = c.req.param("id");
      const email = UUID.test(id) ? await store.get(id) : null;
      return email ? c.json({ email }) : c.json(notFound, 404);
    });

    router.get("/emails/:id/content", auth.requirePermission(PERMISSION.viewContent), async (c) => {
      const id = c.req.param("id");
      const content = UUID.test(id) ? await store.content(id) : null;
      return content ? c.json(content) : c.json(notFound, 404);
    });

    router.post("/emails/:id/resend", auth.requirePermission(PERMISSION.resend), async (c) => {
      const id = c.req.param("id");
      const message = UUID.test(id) ? await store.claimFailed(id) : null;
      if (!message)
        return c.json({ error: "not_failed", message: "Só é possível reenviar um e-mail com falha." }, 409);
      await ctx.withSchema((tx) =>
        ctx.audit(tx, {
          actorId: c.get("user")!.id,
          action: "email.resent",
          entityType: "ses_email",
          entityId: id,
        }),
      );
      try {
        await delivery.resend(id, message);
      } catch (err) {
        return c.json({ error: "send_failed", message: errorText(err).slice(0, 300) }, 502);
      }
      return c.json({ ok: true });
    });
  },
  teardown() {
    for (const client of clients.values()) client.destroy();
    clients.clear();
  },
});
