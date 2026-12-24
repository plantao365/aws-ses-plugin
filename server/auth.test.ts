import { execFileSync } from "node:child_process";
import { createHash, verify, X509Certificate } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { clientCredentials, NO_AUTH, publicAuth, resolveAuth, type SecretCrypto } from "./auth.js";
import { createSession } from "./roles-anywhere.js";

const crypto: SecretCrypto = {
  encrypt: (plain, context) => `enc:${context.join("/")}:${Buffer.from(plain).toString("base64")}`,
  decrypt: (blob) => Buffer.from(blob.split(":")[2]!, "base64").toString(),
};

const arns = {
  trustAnchorArn: "arn:aws:rolesanywhere:sa-east-1:123456789012:trust-anchor/abc-1",
  profileArn: "arn:aws:rolesanywhere:sa-east-1:123456789012:profile/def-2",
  roleArn: "arn:aws:iam::123456789012:role/plantao365-ses",
};

// Certificados descartáveis gerados na hora: nenhuma chave vai para o repositório.
const dir = mkdtempSync(join(tmpdir(), "ses-auth-"));
const pairs: Record<"rsa" | "ec", { certificate: string; privateKey: string }> = {} as never;

beforeAll(() => {
  for (const [name, algorithm] of [
    ["rsa", ["-newkey", "rsa:2048"]],
    ["ec", ["-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1"]],
  ] as const) {
    const key = join(dir, `${name}.key`);
    const cert = join(dir, `${name}.crt`);
    execFileSync(
      "openssl",
      ["req", "-x509", ...algorithm, "-nodes", "-days", "2", "-subj", `/CN=plantao-${name}`, "-keyout", key, "-out", cert],
      { stdio: "ignore" },
    );
    pairs[name] = { certificate: readFileSync(cert, "utf8"), privateKey: readFileSync(key, "utf8") };
  }
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const keys = { authMode: "keys", accessKeyId: "AKIAABCDEFGHIJKL7Q2X", secretAccessKey: "s".repeat(40) };

describe("modos de autenticação", () => {
  it("cifra a secret access key e nunca a devolve", () => {
    const auth = resolveAuth(keys, NO_AUTH, crypto);
    if (typeof auth === "string") throw new Error(auth);
    expect(auth.secretAccessKeyEnc).not.toContain(keys.secretAccessKey);
    expect(JSON.stringify(publicAuth(auth))).not.toContain("enc:");
    expect(publicAuth(auth).accessKeyHint).toBe("AKIA••••7Q2X");
    expect(clientCredentials(auth, crypto)).toEqual({
      credentials: { accessKeyId: keys.accessKeyId, secretAccessKey: keys.secretAccessKey },
    });
  });

  it("em branco mantém o segredo do mesmo modo; trocar de modo o descarta", () => {
    const saved = resolveAuth(keys, NO_AUTH, crypto) as typeof NO_AUTH;
    expect(resolveAuth({ authMode: "keys" }, saved, crypto)).toEqual(saved);
    expect(resolveAuth({}, saved, crypto)).toEqual(saved);
    expect(resolveAuth({ authMode: "environment" }, saved, crypto)).toEqual(NO_AUTH);
    expect(clientCredentials(NO_AUTH, crypto)).toEqual({});
  });

  it("recusa campos incompletos, chave temporária e modo desconhecido", () => {
    expect(resolveAuth({ authMode: "keys" }, NO_AUTH, crypto)).toMatch(/Informe/);
    expect(resolveAuth({ ...keys, secretAccessKey: "" }, NO_AUTH, crypto)).toMatch(/juntos/);
    expect(resolveAuth({ ...keys, accessKeyId: "ASIAABCDEFGHIJKL7Q2X" }, NO_AUTH, crypto)).toMatch(/AKIA/);
    expect(resolveAuth({ authMode: "x" }, NO_AUTH, crypto)).toMatch(/inválido/);
  });

  it("Roles Anywhere valida ARNs e o par certificado e chave", () => {
    const body = { authMode: "anywhere", ...arns, ...pairs.rsa };
    const auth = resolveAuth(body, NO_AUTH, crypto);
    if (typeof auth === "string") throw new Error(auth);
    expect(auth.privateKeyEnc).toMatch(/^enc:aws-ses\/private_key:/);
    expect(publicAuth(auth).certificate?.subject).toBe("CN=plantao-rsa");
    expect(resolveAuth({ authMode: "anywhere" }, auth, crypto)).toEqual(auth);
    expect(resolveAuth({ ...body, privateKey: pairs.ec.privateKey }, NO_AUTH, crypto)).toMatch(/não corresponde/);
    expect(resolveAuth({ ...body, certificate: "abc" }, NO_AUTH, crypto)).toMatch(/PEM/);
    expect(
      resolveAuth(
        { ...body, trustAnchorArn: "arn:aws:rolesanywhere:evil.example:123456789012:trust-anchor/a" },
        NO_AUTH,
        crypto,
      ),
    ).toMatch(/trust anchor/);
  });
});

describe("Roles Anywhere CreateSession", () => {
  const reply = {
    credentialSet: [
      {
        credentials: {
          accessKeyId: "ASIAEXAMPLE",
          secretAccessKey: "secret",
          sessionToken: "token",
          expiration: "2030-01-01T00:00:00Z",
        },
      },
    ],
  };

  it.each([
    ["rsa", "RSA"],
    ["ec", "ECDSA"],
  ] as const)("assina a requisição com a chave %s", async (kind, label) => {
    const send = vi.fn(async () => new Response(JSON.stringify(reply), { status: 201 }));
    const pair = pairs[kind];
    const credentials = await createSession(
      { ...arns, ...pair },
      { fetch: send as never, now: new Date("2026-01-02T03:04:05.678Z") },
    );
    expect(credentials).toMatchObject({ accessKeyId: "ASIAEXAMPLE", sessionToken: "token" });

    const [url, init] = send.mock.calls[0] as unknown as [string, { headers: Record<string, string>; body: string }];
    expect(url).toBe("https://rolesanywhere.sa-east-1.amazonaws.com/sessions");
    const leaf = new X509Certificate(pair.certificate);
    const scope = "20260102/sa-east-1/rolesanywhere/aws4_request";
    const [, signature] = /Signature=([0-9a-f]+)$/.exec(init.headers.authorization!)!;
    expect(init.headers.authorization).toContain(
      `AWS4-X509-${label}-SHA256 Credential=${BigInt(`0x${leaf.serialNumber}`)}/${scope}, ` +
        "SignedHeaders=content-type;host;x-amz-date;x-amz-x509, ",
    );
    const hash = (data: string) => createHash("sha256").update(data).digest("hex");
    const canonical = [
      "POST",
      "/sessions",
      "",
      "content-type:application/json",
      "host:rolesanywhere.sa-east-1.amazonaws.com",
      "x-amz-date:20260102T030405Z",
      `x-amz-x509:${leaf.raw.toString("base64")}`,
      "",
      "content-type;host;x-amz-date;x-amz-x509",
      hash(init.body),
    ].join("\n");
    const toSign = [`AWS4-X509-${label}-SHA256`, "20260102T030405Z", scope, hash(canonical)].join("\n");
    expect(verify("sha256", Buffer.from(toSign), leaf.publicKey, Buffer.from(signature!, "hex"))).toBe(true);
  });

  it("devolve o erro da AWS sem a chave", async () => {
    const send = async () =>
      new Response(JSON.stringify({ message: "Untrusted certificate" }), {
        status: 403,
        headers: { "x-amzn-errortype": "AccessDeniedException:http://internal" },
      });
    await expect(createSession({ ...arns, ...pairs.rsa }, { fetch: send as never })).rejects.toMatchObject({
      name: "AccessDeniedException",
      message: "Untrusted certificate",
    });
  });
});
