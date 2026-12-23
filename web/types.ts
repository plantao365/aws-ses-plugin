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

export interface Overview {
  config: SesConfig;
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
  if (/AccessDenied/i.test(error)) return 'Ajuste a política da role (ses:SendEmail) e reenvie.';
  if (/not verified|MessageRejected/i.test(error))
    return 'Verifique no SES a identidade do remetente (e a do destinatário, se a conta estiver em sandbox).';
  if (/credential/i.test(error)) return 'O ambiente não entregou credenciais: confira a role da task ou da instância.';
  if (/Remetente/i.test(error)) return 'Preencha o remetente na aba Configuração.';
  return 'Confira a mensagem do erro, corrija e reenvie.';
}
