import { formatDateTime } from '@plantao365/web-sdk';

export const PERMISSION = {
  manageConfig: 'aws-ses.config:manage',
  viewEmails: 'aws-ses.email:view',
  viewContent: 'aws-ses.email-content:view',
  resend: 'aws-ses.email:resend',
} as const;

export const BASE_PATH = '/ext/aws-ses';
export type TabId = 'overview' | 'emails' | 'config';
export const tabPath = (tab: TabId) => (tab === 'overview' ? BASE_PATH : `${BASE_PATH}?tab=${tab}`);
export const TEST_PATH = `${BASE_PATH}/test`;
export const emailPath = (id: string) => `${BASE_PATH}/emails/${id}`;
export const apiPath = (path: string) => `/api/extensions/aws-ses${path}`;

export interface SesConfig {
  from: string | null;
  region: string | null;
  configurationSet: string | null;
}

export type AuthMode = 'environment' | 'keys' | 'anywhere';

export const AUTH_MODES: { id: AuthMode; label: string; where: string; description: string }[] = [
  {
    id: 'environment',
    label: 'Role do ambiente (IAM)',
    where: 'Na AWS · padrão',
    description: 'Usa a role anexada ao container, à instância ou ao pod. Nenhum segredo é guardado.',
  },
  {
    id: 'keys',
    label: 'Chaves de acesso AWS',
    where: 'Qualquer ambiente',
    description: 'Access key ID e secret access key de um usuário IAM. Credencial de longa duração.',
  },
  {
    id: 'anywhere',
    label: 'IAM Roles Anywhere',
    where: 'Fora da AWS / on-premise',
    description: 'Troca um certificado X.509 da sua autoridade certificadora por credenciais temporárias.',
  },
];

/** O que `GET /config` devolve: nenhum segredo. */
export interface SesSettings extends SesConfig {
  authMode: AuthMode;
  accessKeyHint: string | null;
  trustAnchorArn: string | null;
  profileArn: string | null;
  roleArn: string | null;
  certificate: { subject: string; issuer: string; notAfter: string } | null;
}

export interface ConfigResponse {
  config: SesSettings;
  encryptionReady: boolean;
}

/** Campos da tela; os segredos começam vazios e só vão preenchidos quando trocados. */
export interface ConfigForm {
  from: string;
  region: string;
  configurationSet: string;
  authMode: AuthMode;
  accessKeyId: string;
  secretAccessKey: string;
  trustAnchorArn: string;
  profileArn: string;
  roleArn: string;
  certificate: string;
  privateKey: string;
}

export interface Overview {
  config: SesConfig & { authMode: AuthMode; certificateExpiresAt: string | null };
  stats: { sent: number; failed: number; lastSentAt: string | null };
}

export type EmailStatus = 'sending' | 'sent' | 'failed';

export interface Email {
  id: string;
  to: string;
  subject: string;
  status: EmailStatus;
  attempts: number;
  lastError: string | null;
  createdAt: string;
  sentAt: string | null;
}

export const STATUS_LABEL: Record<EmailStatus, string> = {
  sending: 'Enviando',
  sent: 'Enviado',
  failed: 'Falhou',
};

export const when = (value: string | null) => (value ? formatDateTime(value) : '—');

/** Orientação para os erros mais comuns do SES. */
export function errorHint(error: string): string {
  if (/AccessDenied/i.test(error)) return 'Ajuste a política da role ou do usuário (ses:SendEmail) e reenvie.';
  if (/not verified|MessageRejected/i.test(error))
    return 'Verifique no SES a identidade do remetente (e a do destinatário, se a conta estiver em sandbox).';
  if (/credential/i.test(error)) return 'Sem credencial válida: confira a autenticação na aba Configuração.';
  if (/Remetente/i.test(error)) return 'Preencha o remetente na aba Configuração.';
  return 'Confira a mensagem do erro, corrija e reenvie.';
}
