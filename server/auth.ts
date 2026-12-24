import { createPrivateKey, type KeyObject, type X509Certificate } from "node:crypto";
import { createSession, parseCertificates } from "./roles-anywhere.js";

export type AuthMode = "environment" | "keys" | "anywhere";

/** Credenciais como ficam no banco: segredos só cifrados. */
export interface StoredAuth {
  authMode: AuthMode;
  accessKeyId: string | null;
  secretAccessKeyEnc: string | null;
  trustAnchorArn: string | null;
  profileArn: string | null;
  roleArn: string | null;
  certificate: string | null;
  privateKeyEnc: string | null;
}

export const NO_AUTH: StoredAuth = {
  authMode: "environment",
  accessKeyId: null,
  secretAccessKeyEnc: null,
  trustAnchorArn: null,
  profileArn: null,
  roleArn: null,
  certificate: null,
  privateKeyEnc: null,
};

export interface SecretCrypto {
  encrypt(plaintext: string, context: readonly [string, ...string[]]): string;
  decrypt(blob: string, context: readonly [string, ...string[]]): string;
}

const SECRET_KEY_CONTEXT = ["aws-ses", "secret_access_key"] as const;
const PRIVATE_KEY_CONTEXT = ["aws-ses", "private_key"] as const;

const ACCESS_KEY_ID = /^AKIA[A-Z0-9]{12,124}$/;
const SECRET_ACCESS_KEY = /^\S{16,128}$/;
const arn = (service: string, region: string, resource: string) =>
  new RegExp(`^arn:aws(-cn|-us-gov)?:${service}:${region}:\\d{12}:${resource}$`);
const REGION = "[a-z]{2}(-[a-z]+)+-\\d";
const TRUST_ANCHOR = arn("rolesanywhere", REGION, "trust-anchor/[A-Za-z0-9-]+");
const PROFILE = arn("rolesanywhere", REGION, "profile/[A-Za-z0-9-]+");
const ROLE = arn("iam", "", "role/[\\w+=,.@/-]+");
const MAX_PEM = 32_000;

const text = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim() : null);

/** Confere certificado e chave antes de cifrar; a mensagem nunca repete o conteúdo enviado. */
function checkPair(certificate: string, privateKey: string): string | null {
  if (certificate.length > MAX_PEM || privateKey.length > MAX_PEM)
    return "Certificado ou chave grandes demais.";
  let leaf: X509Certificate | undefined;
  try {
    [leaf] = parseCertificates(certificate);
  } catch {
    leaf = undefined;
  }
  if (!leaf) return "Informe um certificado em formato PEM.";
  let key: KeyObject;
  try {
    key = createPrivateKey(privateKey);
  } catch {
    return "Informe a chave privada em formato PEM, sem senha.";
  }
  if (key.asymmetricKeyType !== "rsa" && key.asymmetricKeyType !== "ec")
    return "A chave privada precisa ser RSA ou EC.";
  if (!leaf.checkPrivateKey(key)) return "A chave privada não corresponde ao certificado.";
  if (new Date(leaf.validTo) < new Date()) return "O certificado está vencido.";
  return null;
}

/**
 * Monta as credenciais a gravar a partir do formulário. Segredo em branco mantém o salvo do mesmo
 * modo; trocar de modo descarta o anterior. Devolve a mensagem quando algo não passa.
 */
export function resolveAuth(body: unknown, current: StoredAuth, crypto: SecretCrypto): StoredAuth | string {
  const b = (body ?? {}) as Record<string, unknown>;
  const authMode = b.authMode ?? current.authMode;
  if (authMode === "environment") return { ...NO_AUTH };
  const saved = current.authMode === authMode ? current : NO_AUTH;

  if (authMode === "keys") {
    const accessKeyId = text(b.accessKeyId);
    const secret = text(b.secretAccessKey);
    if (!accessKeyId && !secret) {
      if (!saved.secretAccessKeyEnc) return "Informe o Access key ID e a secret access key.";
      return { ...NO_AUTH, authMode, accessKeyId: saved.accessKeyId, secretAccessKeyEnc: saved.secretAccessKeyEnc };
    }
    if (!accessKeyId || !secret) return "Informe o Access key ID e a secret access key juntos.";
    if (!ACCESS_KEY_ID.test(accessKeyId))
      return "Informe o Access key ID de um usuário IAM (começa com AKIA).";
    if (!SECRET_ACCESS_KEY.test(secret)) return "Secret access key inválida.";
    return { ...NO_AUTH, authMode, accessKeyId, secretAccessKeyEnc: crypto.encrypt(secret, SECRET_KEY_CONTEXT) };
  }

  if (authMode === "anywhere") {
    const trustAnchorArn = text(b.trustAnchorArn) ?? saved.trustAnchorArn;
    const profileArn = text(b.profileArn) ?? saved.profileArn;
    const roleArn = text(b.roleArn) ?? saved.roleArn;
    if (!trustAnchorArn || !TRUST_ANCHOR.test(trustAnchorArn)) return "Informe o ARN do trust anchor.";
    if (!profileArn || !PROFILE.test(profileArn)) return "Informe o ARN do profile.";
    if (!roleArn || !ROLE.test(roleArn)) return "Informe o ARN da role.";
    const base = { ...NO_AUTH, authMode, trustAnchorArn, profileArn, roleArn } as const;
    const certificate = text(b.certificate);
    const privateKey = text(b.privateKey);
    if (!certificate && !privateKey) {
      if (!saved.privateKeyEnc) return "Informe o certificado e a chave privada.";
      return { ...base, certificate: saved.certificate, privateKeyEnc: saved.privateKeyEnc };
    }
    if (!certificate || !privateKey) return "Informe o certificado e a chave privada juntos.";
    const invalid = checkPair(certificate, privateKey);
    if (invalid) return invalid;
    return { ...base, certificate, privateKeyEnc: crypto.encrypt(privateKey, PRIVATE_KEY_CONTEXT) };
  }

  return "Modo de autenticação inválido.";
}

/** Opções de credencial do cliente AWS; no modo do ambiente fica a cadeia padrão do SDK. */
export function clientCredentials(auth: StoredAuth, crypto: SecretCrypto) {
  if (auth.authMode === "keys") {
    return {
      credentials: {
        accessKeyId: auth.accessKeyId!,
        secretAccessKey: crypto.decrypt(auth.secretAccessKeyEnc!, SECRET_KEY_CONTEXT),
      },
    };
  }
  if (auth.authMode === "anywhere") {
    const input = {
      trustAnchorArn: auth.trustAnchorArn!,
      profileArn: auth.profileArn!,
      roleArn: auth.roleArn!,
      certificate: auth.certificate!,
      privateKey: crypto.decrypt(auth.privateKeyEnc!, PRIVATE_KEY_CONTEXT),
    };
    // O SDK guarda o resultado e pede outro perto do vencimento (`expiration`).
    return { credentials: () => createSession(input) };
  }
  return {};
}

function describeCertificate(pem: string | null) {
  const [leaf] = pem ? parseCertificates(pem) : [];
  if (!leaf) return null;
  const name = (dn: string) => dn.split("\n").join(", ");
  return { subject: name(leaf.subject), issuer: name(leaf.issuer), notAfter: new Date(leaf.validTo).toISOString() };
}

/** O que a tela pode ver: nunca o segredo nem o blob cifrado. */
export function publicAuth(auth: StoredAuth) {
  const id = auth.accessKeyId;
  return {
    authMode: auth.authMode,
    accessKeyHint: id ? `${id.slice(0, 4)}••••${id.slice(-4)}` : null,
    trustAnchorArn: auth.trustAnchorArn,
    profileArn: auth.profileArn,
    roleArn: auth.roleArn,
    certificate: describeCertificate(auth.certificate),
  };
}
