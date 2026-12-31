import "./require-shim.js";
import {
  GetAccountCommand,
  SendEmailCommand,
  SESv2Client,
} from "@aws-sdk/client-sesv2";
import { GetCallerIdentityCommand, STSClient } from "@aws-sdk/client-sts";
import { definePlugin } from "@plantao365/plugin-sdk";
import { clientCredentials, publicAuth, resolveAuth, type SecretCrypto } from "./auth.js";
import { createDelivery, errorText, maskAddresses } from "./delivery.js";
import { createStore, type SesConfig, type StoredConfig } from "./store.js";

/** Permissões declaradas em plantao365.plugin.json (o kernel prefixa com o id do plugin). */
export const PERMISSION = {
  manageConfig: "aws-ses.config:manage",
  viewEmails: "aws-ses.email:view",
  viewContent: "aws-ses.email-content:view",
  resend: "aws-ses.email:resend",
} as const;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ADDRESS = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

let cached: { key: string; client: SESv2Client } | null = null;

const options = (config: StoredConfig, crypto: SecretCrypto) => ({
  ...(config.region && { region: config.region }),
  ...clientCredentials(config, crypto),
});

/** Um cliente por configuração: mudou credencial ou região, nasce outro. */
function sesClient(config: StoredConfig, crypto: SecretCrypto): SESv2Client {
  const { from: _from, configurationSet: _set, ...connection } = config;
  const key = JSON.stringify(connection);
  if (cached?.key !== key) cached = { key, client: new SESv2Client(options(config, crypto)) };
  return cached.client;
}

/** Quem a AWS enxerga. Falhar aqui não reprova o teste: o envio pode estar liberado sem o STS. */
async function callerArn(config: StoredConfig, crypto: SecretCrypto): Promise<string | null> {
  const sts = new STSClient(options(config, crypto));
  try {
    return (await sts.send(new GetCallerIdentityCommand({}))).Arn ?? null;
  } catch {
    return null;
  } finally {
    sts.destroy();
  }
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
 * Registra o SES como transporte de e-mail do app e expõe as telas. Por padrão a credencial vem da
 * cadeia do AWS SDK; nos modos de chave de acesso e Roles Anywhere, os segredos ficam cifrados.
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
      send: async (config, input) => {
        await sesClient(config, ctx.crypto).send(new SendEmailCommand(input));
      },
    });
    ctx.core.email.registerTransport({ send: delivery.deliver });

    const { router, auth } = ctx;
    // Sem a chave do servidor ou sem os acessos autorizados, só o modo do ambiente funciona.
    const encryptionReady = () =>
      ctx.crypto.available &&
      (["crypto:encrypt", "crypto:decrypt"] as const).every((scope) => ctx.core.granted.includes(scope));

    const view = (config: StoredConfig) => ({
      from: config.from,
      region: config.region,
      configurationSet: config.configurationSet,
      ...publicAuth(config),
    });

    /** Formulário sobre o que está salvo, sem gravar; sem corpo, devolve o salvo. */
    async function candidate(
      body: unknown,
    ): Promise<{ config: StoredConfig } | { status: 400 | 422; error: string; message: string }> {
      const current = await store.getConfig();
      if (!body) return { config: current };
      const base = parseConfig(body);
      if (typeof base === "string") return { status: 400, error: "invalid_config", message: base };
      const mode = (body as { authMode?: unknown }).authMode ?? current.authMode;
      if (mode !== "environment" && !encryptionReady())
        return {
          status: 422,
          error: "encryption_unavailable",
          message: "Configure ENCRYPTION_KEY no servidor e autorize o plugin a cifrar e decifrar segredos.",
        };
      const auth = resolveAuth(body, current, ctx.crypto);
      if (typeof auth === "string") return { status: 400, error: "invalid_config", message: auth };
      return { config: { ...base, ...auth } };
    }

    const notFound = { error: "not_found", message: "E-mail não encontrado." };

    router.get("/overview", auth.requirePermission(PERMISSION.viewEmails, PERMISSION.manageConfig), async (c) => {
      const [config, stats] = await Promise.all([store.getConfig(), store.stats()]);
      const { authMode, certificate } = publicAuth(config);
      return c.json({
        config: {
          from: config.from,
          region: config.region,
          configurationSet: config.configurationSet,
          authMode,
          certificateExpiresAt: certificate?.notAfter ?? null,
        },
        stats,
      });
    });

    router.get("/config", auth.requirePermission(PERMISSION.manageConfig), async (c) =>
      c.json({ config: view(await store.getConfig()), encryptionReady: encryptionReady() }),
    );

    router.put("/config", auth.requirePermission(PERMISSION.manageConfig), async (c) => {
      const result = await candidate((await c.req.json().catch(() => null)) ?? {});
      if (!("config" in result))
        return c.json({ error: result.error, message: result.message }, result.status);
      const { config } = result;
      await ctx.withSchema(async (tx) => {
        await store.saveConfig(tx, config);
        await ctx.audit(tx, {
          actorId: c.get("user")!.id,
          action: "config.updated",
          entityType: "ses_config",
          after: view(config),
        });
      });
      return c.json({ config: view(config), encryptionReady: encryptionReady() });
    });

    // Para assistentes de IA (MCP): não recebe, altera nem devolve nada da credencial.
    router.put("/sender", auth.requirePermission(PERMISSION.manageConfig), async (c) => {
      const config = parseConfig(await c.req.json().catch(() => null));
      if (typeof config === "string") return c.json({ error: "invalid_config", message: config }, 400);
      await ctx.withSchema(async (tx) => {
        await store.saveSender(tx, config);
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
      // O servidor MCP manda `{}` em ferramenta sem argumentos: vale o que está salvo.
      const body = (await c.req.json().catch(() => null)) as object | null;
      const result = await candidate(body && Object.keys(body).length > 0 ? body : null);
      if (!("config" in result))
        return c.json({ error: result.error, message: result.message }, result.status);
      const { config } = result;
      let client: SESv2Client | undefined;
      try {
        client = new SESv2Client(options(config, ctx.crypto));
        const account = await client.send(new GetAccountCommand({}));
        return c.json({
          sendingEnabled: account.SendingEnabled ?? false,
          productionAccess: account.ProductionAccessEnabled ?? false,
          identity: await callerArn(config, ctx.crypto),
        });
      } catch (err) {
        return c.json({ error: "ses_unreachable", message: maskAddresses(errorText(err)).slice(0, 300) }, 502);
      } finally {
        client?.destroy();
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
        return c.json({ error: "send_failed", message: maskAddresses(errorText(err)).slice(0, 300) }, 502);
      }
      return c.json({ ok: true });
    });

    router.get("/emails", auth.requirePermission(PERMISSION.viewEmails), async (c) =>
      c.json(await store.list()),
    );

    // Para assistentes de IA (MCP): sem destinatário, nem os endereços citados no erro.
    router.get("/failures", auth.requirePermission(PERMISSION.viewEmails), async (c) => {
      const emails = await store.failures();
      return c.json({
        emails: emails.map((e) => ({
          ...e,
          subject: maskAddresses(e.subject),
          lastError: e.lastError && maskAddresses(e.lastError),
        })),
      });
    });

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
        return c.json({ error: "send_failed", message: maskAddresses(errorText(err)).slice(0, 300) }, 502);
      }
      return c.json({ ok: true });
    });
  },
  teardown() {
    cached?.client.destroy();
    cached = null;
  },
});
