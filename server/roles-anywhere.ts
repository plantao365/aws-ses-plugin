import { createHash, createPrivateKey, sign, X509Certificate } from "node:crypto";

/**
 * `CreateSession` do IAM Roles Anywhere. O AWS SDK não traz essa assinatura, então ela segue a
 * documentação (SigV4 com certificado X.509) e o `aws/rolesanywhere-credential-helper`.
 * https://docs.aws.amazon.com/rolesanywhere/latest/userguide/authentication-sign-process.html
 */
export interface RolesAnywhereInput {
  trustAnchorArn: string;
  profileArn: string;
  roleArn: string;
  /** PEM com o certificado do cliente seguido dos intermediários, se houver. */
  certificate: string;
  privateKey: string;
}

export interface SessionCredentials {
  accessKeyId: string;
  secretAccessKey: string;
  sessionToken: string;
  expiration: Date;
}

const PEM_CERTIFICATE = /-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/g;

export function parseCertificates(pem: string): X509Certificate[] {
  return (pem.match(PEM_CERTIFICATE) ?? []).map((block) => new X509Certificate(block));
}

const sha256 = (data: string) => createHash("sha256").update(data).digest("hex");

export async function createSession(
  input: RolesAnywhereInput,
  { fetch: send = fetch, now = new Date() }: { fetch?: typeof fetch; now?: Date } = {},
): Promise<SessionCredentials> {
  const [leaf, ...chain] = parseCertificates(input.certificate);
  if (!leaf) throw new Error("Certificado inválido");
  const key = createPrivateKey(input.privateKey);
  const algorithm = `AWS4-X509-${key.asymmetricKeyType === "ec" ? "ECDSA" : "RSA"}-SHA256`;
  // O ARN é validado antes de salvar: partição e região formam o host.
  const [, partition, , region] = input.trustAnchorArn.split(":");
  const host = `rolesanywhere.${region}.amazonaws.com${partition === "aws-cn" ? ".cn" : ""}`;

  const amzDate = `${now.toISOString().slice(0, 19).replace(/[-:]/g, "")}Z`;
  const scope = `${amzDate.slice(0, 8)}/${region}/rolesanywhere/aws4_request`;
  const body = JSON.stringify({
    profileArn: input.profileArn,
    roleArn: input.roleArn,
    trustAnchorArn: input.trustAnchorArn,
  });

  // Já em ordem alfabética, como a assinatura exige.
  const headers: [string, string][] = [
    ["content-type", "application/json"],
    ["host", host],
    ["x-amz-date", amzDate],
    ["x-amz-x509", leaf.raw.toString("base64")],
  ];
  if (chain.length) {
    headers.push(["x-amz-x509-chain", chain.map((c) => c.raw.toString("base64")).join(",")]);
  }
  const signedHeaders = headers.map(([name]) => name).join(";");
  const canonical = [
    "POST",
    "/sessions",
    "",
    headers.map(([name, value]) => `${name}:${value}\n`).join(""),
    signedHeaders,
    sha256(body),
  ].join("\n");
  const toSign = [algorithm, amzDate, scope, sha256(canonical)].join("\n");
  const signature = sign("sha256", Buffer.from(toSign), key).toString("hex");
  const serial = BigInt(`0x${leaf.serialNumber}`).toString();

  const response = await send(`https://${host}/sessions`, {
    method: "POST",
    headers: {
      ...Object.fromEntries(headers.filter(([name]) => name !== "host")),
      authorization: `${algorithm} Credential=${serial}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
    },
    body,
    signal: AbortSignal.timeout(10_000),
  });
  const payload = (await response.json().catch(() => null)) as {
    message?: string;
    credentialSet?: { credentials?: Record<string, string> }[];
  } | null;
  const credentials = payload?.credentialSet?.[0]?.credentials;
  if (!response.ok || !credentials) {
    const error = new Error(payload?.message ?? `HTTP ${response.status}`);
    error.name = response.headers.get("x-amzn-errortype")?.split(":")[0] || "RolesAnywhereError";
    throw error;
  }
  return {
    accessKeyId: credentials.accessKeyId!,
    secretAccessKey: credentials.secretAccessKey!,
    sessionToken: credentials.sessionToken!,
    expiration: new Date(credentials.expiration!),
  };
}
