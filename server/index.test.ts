import { SESv2Client } from "@aws-sdk/client-sesv2";
import type {
  CoreEmailMessage,
  CoreEmailTransport,
  PluginContext,
} from "@plantao365/plugin-sdk";
import { afterEach, describe, expect, it, vi } from "vitest";
import plugin from "./index.js";

const message: CoreEmailMessage = {
  to: "ana@example.com",
  from: "plantao@example.com",
  subject: "Convite",
  html: '<img src="cid:logo">',
  text: "Convite",
  attachments: [
    {
      filename: "logo.png",
      content: Buffer.from("png"),
      contentType: "image/png",
      cid: "logo",
    },
  ],
};

async function activate(settings: Record<string, unknown>) {
  let transport: CoreEmailTransport | undefined;
  await plugin.setup({
    settings,
    core: {
      email: {
        registerTransport: (t: CoreEmailTransport) => (transport = t),
      },
    },
  } as unknown as PluginContext);
  return transport!;
}

const spySend = () =>
  vi.spyOn(SESv2Client.prototype, "send").mockResolvedValue({} as never);
const inputOf = (send: ReturnType<typeof spySend>) =>
  (send.mock.calls[0]![0] as unknown as { input: Record<string, any> }).input;

afterEach(async () => {
  await plugin.teardown?.();
  vi.restoreAllMocks();
});

describe("transporte SES", () => {
  it("envia pelo SES com o remetente da instalação e o logo inline", async () => {
    const send = spySend();
    await (await activate({})).send(message);
    const input = inputOf(send);
    expect(input.FromEmailAddress).toBe("plantao@example.com");
    expect(input.Destination.ToAddresses).toEqual(["ana@example.com"]);
    expect(input.Content.Simple.Attachments[0]).toMatchObject({
      ContentId: "logo",
      ContentDisposition: "INLINE",
    });
    expect(input.ConfigurationSetName).toBeUndefined();
  });

  it("o remetente e o configuration set do plugin prevalecem", async () => {
    const send = spySend();
    const transport = await activate({
      from: "noreply@example.org",
      configurationSet: "plantao",
    });
    await transport.send(message);
    expect(inputOf(send)).toMatchObject({
      FromEmailAddress: "noreply@example.org",
      ConfigurationSetName: "plantao",
    });
  });

  it("sem remetente, falha para o core tentar de novo", async () => {
    const send = spySend();
    const transport = await activate({});
    const { from: _, ...anonymous } = message;
    await expect(transport.send(anonymous)).rejects.toThrow(/Remetente/);
    expect(send).not.toHaveBeenCalled();
  });

  it("sem o acesso ao core, o plugin não ativa", () => {
    expect(() =>
      plugin.setup({ settings: {}, core: {} } as unknown as PluginContext),
    ).toThrow(/Autorize/);
  });
});
