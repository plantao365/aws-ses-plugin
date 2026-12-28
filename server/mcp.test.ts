import { readFileSync } from "node:fs";
import type { PluginContext } from "@plantao365/plugin-sdk";
import { describe, expect, it, vi } from "vitest";
import { NO_AUTH } from "./auth.js";
import { maskAddresses } from "./delivery.js";
import plugin from "./index.js";

const { clients } = vi.hoisted(() => ({ clients: [] as unknown[] }));
vi.mock("@aws-sdk/client-sesv2", async (original) => ({
  ...(await original<object>()),
  SESv2Client: class {
    constructor(options: unknown) {
      clients.push(options);
    }
    send = async () => ({ SendingEnabled: true, ProductionAccessEnabled: false });
    destroy() {}
  },
}));
vi.mock("@aws-sdk/client-sts", async (original) => ({
  ...(await original<object>()),
  STSClient: class {
    send = async () => ({ Arn: "arn:aws:iam::123456789012:role/envio" });
    destroy() {}
  },
}));

interface Tool {
  path: string;
  method?: string;
  permission: { resource: string; action: string };
  input?: { name: string }[];
}
const manifest = JSON.parse(readFileSync(new URL("../plantao365.plugin.json", import.meta.url), "utf8")) as {
  id: string;
  mcpTools: Tool[];
  mcpWriteTools: Tool[];
};
const tools = [...manifest.mcpTools, ...manifest.mcpWriteTools];

type Handler = (c: unknown) => Promise<{ body: Record<string, unknown>; status: number }>;

/** Contexto falso: toda consulta devolve `row`; `sql` guarda o texto e os valores de cada comando. */
function routes(row: object) {
  const handlers = new Map<string, Handler>();
  const guards = new Map<string, string[]>();
  const route = (method: string) => (path: string, guard: string[], handler: Handler) => {
    handlers.set(`${method} ${path}`, handler);
    guards.set(`${method} ${path}`, guard);
  };
  const sql: string[] = [];
  const tx = (strings: TemplateStringsArray, ...values: unknown[]) => {
    sql.push(strings.join("?") + JSON.stringify(values));
    return Promise.resolve([row]);
  };
  plugin.setup({
    core: { granted: [], email: { registerTransport: vi.fn() } },
    crypto: { available: false },
    withSchema: async (fn: (sql: unknown) => unknown) => fn(tx),
    audit: vi.fn(),
    auth: { requirePermission: (...keys: string[]) => keys },
    router: { get: route("GET"), put: route("PUT"), post: route("POST") },
    logger: { error: vi.fn() },
  } as unknown as PluginContext);
  const call = (key: string, body: unknown = {}) =>
    handlers.get(key)!({
      req: { json: async () => body, param: () => "id" },
      get: () => ({ id: "u1" }),
      json: (value: Record<string, unknown>, status = 200) => ({ body: value, status }),
    });
  return { call, guards, sql };
}

describe("ferramentas MCP", () => {
  it("cada uma aponta para uma rota do mesmo método que aceita a mesma permissão", () => {
    const { guards } = routes({});
    for (const { method = "GET", path, permission } of tools) {
      expect(guards.get(`${method} ${path}`), `${method} ${path}`).toContain(
        `${manifest.id}.${permission.resource}:${permission.action}`,
      );
    }
  });

  it("nenhuma expõe destinatário, corpo de e-mail ou credencial", () => {
    const paths = manifest.mcpTools.map((tool) => tool.path);
    for (const path of ["/config", "/emails", "/emails/:id", "/emails/:id/content"]) expect(paths).not.toContain(path);
    expect(manifest.mcpWriteTools.map((tool) => tool.path)).not.toContain("/config");
    const inputs = manifest.mcpWriteTools.flatMap((tool) => tool.input ?? []).map((input) => input.name);
    expect(inputs.sort()).toEqual(["configurationSet", "from", "region", "to"]);
  });

  it("a lista de falhas não leva endereços", async () => {
    const lastError = "MessageRejected: Email address is not verified: ana@example.com, <bia@example.org>";
    const { call } = routes({ id: "1", subject: "Convite para ana@example.com", attempts: 2, lastError });
    const { body } = await call("GET /failures");
    expect(JSON.stringify(body)).not.toContain("@");
    expect(JSON.stringify(body)).toContain("Email address is not verified: [e-mail], <[e-mail]>");
    expect(maskAddresses("on `arn:aws:ses:us-east-1:1:identity/a@b.co'")).toBe("on `arn:aws:ses:us-east-1:1:[e-mail]'");
  });

  it("trocar o remetente não toca na credencial", async () => {
    const { call, sql } = routes({});
    const sender = { from: "novo@example.com", region: "us-east-1", configurationSet: "" };
    expect(await call("PUT /sender", { ...sender, authMode: "environment" })).toEqual({
      status: 200,
      body: { config: { ...sender, configurationSet: null } },
    });
    expect(sql).toHaveLength(1);
    expect(sql[0]).not.toMatch(/auth_mode|_enc|access_key|role_arn|certificate/);
    expect(await call("PUT /sender", { from: "x" })).toMatchObject({ status: 400 });
  });

  it("testar a conexão sem argumentos usa a configuração salva", async () => {
    const { call } = routes({ from: null, region: "sa-east-1", configurationSet: null, ...NO_AUTH });
    expect(await call("POST /test-connection", {})).toMatchObject({ status: 200, body: { sendingEnabled: true } });
    expect(clients.at(-1)).toEqual({ region: "sa-east-1" });
  });
});
