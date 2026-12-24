import type { CoreEmailMessage, PluginLogger } from "@plantao365/plugin-sdk";
import { describe, expect, it, vi } from "vitest";
import { NO_AUTH } from "./auth.js";
import { contentHash, createDelivery, type DeliveryDeps } from "./delivery.js";
import plugin, { parseConfig } from "./index.js";
import type { PluginContext } from "@plantao365/plugin-sdk";

const message: CoreEmailMessage = {
  to: "ana@example.com",
  from: "plantao@example.com",
  subject: "Convite",
  html: '<img src="cid:logo">',
  text: "Convite",
  attachments: [
    { filename: "logo.png", content: Buffer.from("png"), contentType: "image/png", cid: "logo" },
  ],
};

function setup(overrides: Partial<DeliveryDeps["store"]> = {}, config = {}) {
  const calls: string[] = [];
  const store: DeliveryDeps["store"] = {
    begin: vi.fn(async () => {
      calls.push("begin");
      return "id-1";
    }),
    markSent: vi.fn(async () => [] as never),
    markFailed: vi.fn(async () => [] as never),
    getConfig: vi.fn(async () => ({
      from: null,
      region: null,
      configurationSet: null,
      ...NO_AUTH,
      ...config,
    })),
    ...overrides,
  };
  const send = vi.fn<DeliveryDeps["send"]>(async () => {
    calls.push("send");
  });
  const logger = { error: vi.fn() } as unknown as PluginLogger;
  return { calls, store, send, delivery: createDelivery({ store, send, logger }) };
}

describe("entrega pelo SES", () => {
  it("grava antes de enviar, com o remetente da instalação e o logo inline", async () => {
    const { calls, store, send, delivery } = setup();
    await delivery.deliver(message);
    expect(calls).toEqual(["begin", "send"]);
    expect(store.markSent).toHaveBeenCalledWith("id-1", false);
    const input = send.mock.calls[0]![1];
    expect(input.FromEmailAddress).toBe("plantao@example.com");
    expect(input.Content?.Simple?.Attachments?.[0]).toMatchObject({
      ContentId: "logo",
      ContentDisposition: "INLINE",
      ContentTransferEncoding: "BASE64",
    });
  });

  it("o remetente e a região salvos no plugin prevalecem", async () => {
    const { send, delivery } = setup({}, { from: "noreply@example.org", region: "sa-east-1" });
    await delivery.deliver(message);
    expect(send.mock.calls[0]![0].region).toBe("sa-east-1");
    expect(send.mock.calls[0]![1].FromEmailAddress).toBe("noreply@example.org");
  });

  it("sem conseguir gravar, não envia", async () => {
    const { send, delivery } = setup({
      begin: async () => {
        throw new Error("sem banco");
      },
    });
    await expect(delivery.deliver(message)).rejects.toThrow("sem banco");
    expect(send).not.toHaveBeenCalled();
  });

  it("falha do SES é registrada e devolvida ao core", async () => {
    const { store, send, delivery } = setup();
    send.mockRejectedValue(new Error("AccessDenied"));
    await expect(delivery.deliver(message)).rejects.toThrow("AccessDenied");
    expect(store.markFailed).toHaveBeenCalledWith("id-1", "Error: AccessDenied");
  });

  it("falha ao marcar como enviado não faz o core reenviar", async () => {
    const { delivery } = setup({
      markSent: async () => {
        throw new Error("sem banco");
      },
    });
    await expect(delivery.deliver(message)).resolves.toBeUndefined();
  });

  it("mensagem já reenviada à mão não sai de novo", async () => {
    const { send, delivery } = setup({ begin: async () => null });
    await delivery.deliver(message);
    expect(send).not.toHaveBeenCalled();
  });

  it("a mesma mensagem tem o mesmo identificador", () => {
    expect(contentHash(message)).toBe(contentHash({ ...message, attachments: [] }));
    expect(contentHash(message)).not.toBe(contentHash({ ...message, to: "bia@example.com" }));
  });
});

describe("configuração", () => {
  it("normaliza vazios e valida os campos", () => {
    expect(parseConfig({ from: " ", region: "us-east-1" })).toEqual({
      from: null,
      region: "us-east-1",
      configurationSet: null,
    });
    expect(parseConfig({ from: "x" })).toMatch(/remetente/);
    expect(parseConfig({ region: "http://x" })).toMatch(/região/);
  });

  it("sem o acesso ao core, o plugin não ativa", () => {
    expect(() => plugin.setup({ core: {} } as unknown as PluginContext)).toThrow(/Autorize/);
  });
});

describe("rotas de configuração", () => {
  type Handler = (c: unknown) => Promise<{ body: Record<string, unknown>; status: number }>;

  function routes(granted: string[]) {
    const handlers = new Map<string, Handler>();
    const route =
      (method: string) =>
      (path: string, _guard: unknown, handler: Handler) =>
        handlers.set(`${method} ${path}`, handler);
    const audit = vi.fn();
    const writes: unknown[][] = [];
    const tx = (_strings: TemplateStringsArray, ...values: unknown[]) => {
      writes.push(values);
      return Promise.resolve([]);
    };
    plugin.setup({
      core: { granted, email: { registerTransport: vi.fn() } },
      crypto: { available: true, encrypt: () => "cifrado", decrypt: () => "" },
      withSchema: async (fn: (sql: unknown) => unknown) => fn(tx),
      audit,
      auth: { requirePermission: () => null },
      router: { get: route("GET"), put: route("PUT"), post: route("POST") },
      logger: { error: vi.fn() },
    } as unknown as PluginContext);
    const put = (body: unknown) =>
      handlers.get("PUT /config")!({
        req: { json: async () => body },
        get: () => ({ id: "u1" }),
        json: (value: Record<string, unknown>, status = 200) => ({ body: value, status }),
      });
    return { put, audit, writes };
  }

  const body = { authMode: "keys", accessKeyId: "AKIAABCDEFGHIJKL7Q2X", secretAccessKey: "s".repeat(40) };

  it("sem os acessos de criptografia, recusa guardar chaves", async () => {
    const { put, audit } = routes(["email:transport"]);
    expect(await put(body)).toMatchObject({ status: 422, body: { error: "encryption_unavailable" } });
    expect(audit).not.toHaveBeenCalled();
    expect(await put({ authMode: "environment" })).toMatchObject({ status: 200 });
  });

  it("grava cifrado e não leva o segredo à resposta nem à auditoria", async () => {
    const { put, audit, writes } = routes(["email:transport", "crypto:encrypt", "crypto:decrypt"]);
    const response = await put(body);
    expect(response.status).toBe(200);
    const leaked = JSON.stringify([response.body, audit.mock.calls[0]![1], writes]);
    expect(leaked).not.toContain(body.secretAccessKey);
    expect(leaked).toContain("cifrado");
    expect(JSON.stringify([response.body, audit.mock.calls[0]![1]])).not.toContain("cifrado");
  });
});
