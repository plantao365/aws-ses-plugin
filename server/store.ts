import type { CoreEmailMessage, PluginSql } from "@plantao365/plugin-sdk";
import { NO_AUTH, type StoredAuth } from "./auth.js";
import { maskAddresses } from "./delivery.js";
import { inlineImages, PREVIEW_CSP } from "./preview.js";

export interface SesConfig {
  from: string | null;
  region: string | null;
  configurationSet: string | null;
}

export type StoredConfig = SesConfig & StoredAuth;

export type EmailStatus = "sending" | "sent" | "failed";

export interface EmailSummary {
  id: string;
  to: string;
  subject: string;
  status: EmailStatus;
  attempts: number;
  lastError: string | null;
  createdAt: Date;
  sentAt: Date | null;
}

type WithSchema = <T>(fn: (tx: PluginSql) => Promise<T>) => Promise<T>;

interface StoredAttachment {
  filename: string;
  content: string;
  contentType: string;
  cid: string;
}

/** Máximo de registros devolvidos à tela; o filtro e a paginação rodam no cliente. */
export const LIST_LIMIT = 500;

export function createStore(withSchema: WithSchema) {
  const columns = (tx: PluginSql) => tx`
    id, to_address AS "to", subject, status, attempts, last_error AS "lastError",
    created_at AS "createdAt", sent_at AS "sentAt"`;

  return {
    getConfig: () =>
      withSchema(async (tx) => {
        const [row] = await tx<StoredConfig[]>`
          SELECT from_address AS "from", region, configuration_set AS "configurationSet",
            auth_mode AS "authMode", access_key_id AS "accessKeyId",
            secret_access_key_enc AS "secretAccessKeyEnc", trust_anchor_arn AS "trustAnchorArn",
            profile_arn AS "profileArn", role_arn AS "roleArn", certificate,
            private_key_enc AS "privateKeyEnc"
          FROM config`;
        return row ?? { from: null, region: null, configurationSet: null, ...NO_AUTH };
      }),

    saveConfig: (tx: PluginSql, c: StoredConfig) => tx`
      INSERT INTO config (id, from_address, region, configuration_set, auth_mode, access_key_id,
        secret_access_key_enc, trust_anchor_arn, profile_arn, role_arn, certificate, private_key_enc)
      VALUES (true, ${c.from}, ${c.region}, ${c.configurationSet}, ${c.authMode}, ${c.accessKeyId},
        ${c.secretAccessKeyEnc}, ${c.trustAnchorArn}, ${c.profileArn}, ${c.roleArn}, ${c.certificate},
        ${c.privateKeyEnc})
      ON CONFLICT (id) DO UPDATE SET from_address = excluded.from_address, region = excluded.region,
        configuration_set = excluded.configuration_set, auth_mode = excluded.auth_mode,
        access_key_id = excluded.access_key_id, secret_access_key_enc = excluded.secret_access_key_enc,
        trust_anchor_arn = excluded.trust_anchor_arn, profile_arn = excluded.profile_arn,
        role_arn = excluded.role_arn, certificate = excluded.certificate,
        private_key_enc = excluded.private_key_enc, updated_at = now()`,

    /** Só remetente, região e configuration set: a credencial salva não é tocada. */
    saveSender: (tx: PluginSql, c: SesConfig) => tx`
      INSERT INTO config (id, from_address, region, configuration_set)
      VALUES (true, ${c.from}, ${c.region}, ${c.configurationSet})
      ON CONFLICT (id) DO UPDATE SET from_address = excluded.from_address, region = excluded.region,
        configuration_set = excluded.configuration_set, updated_at = now()`,

    /**
     * Grava a mensagem antes do envio. Nova tentativa da mesma mensagem reaproveita o registro
     * (o core não informa um id); `null` quando ela já foi reenviada à mão e não deve sair de novo.
     */
    begin: (hash: string, message: CoreEmailMessage) =>
      withSchema(async (tx) => {
        const [resent] = await tx`
          SELECT 1 FROM emails WHERE content_hash = ${hash} AND status = 'sent'
            AND resent_at > now() - interval '24 hours' LIMIT 1`;
        if (resent) return null;
        const [again] = await tx<{ id: string }[]>`
          UPDATE emails SET status = 'sending', attempts = attempts + 1
          WHERE id = (SELECT id FROM emails WHERE content_hash = ${hash} AND status <> 'sent'
                      ORDER BY created_at DESC LIMIT 1)
          RETURNING id`;
        if (again) return again.id;
        const attachments: StoredAttachment[] = message.attachments.map((a) => ({
          ...a,
          content: a.content.toString("base64"),
        }));
        const [row] = await tx<{ id: string }[]>`
          INSERT INTO emails (content_hash, to_address, from_address, subject, html, text_body, attachments)
          VALUES (${hash}, ${message.to}, ${message.from ?? null}, ${message.subject}, ${message.html},
                  ${message.text}, ${tx.json(attachments as never)})
          RETURNING id`;
        return row!.id;
      }),

    markSent: (id: string, resent: boolean) =>
      withSchema(
        (tx) => tx`
          UPDATE emails SET status = 'sent', sent_at = now(), last_error = NULL,
            resent_at = CASE WHEN ${resent} THEN now() ELSE resent_at END
          WHERE id = ${id}`,
      ),

    markFailed: (id: string, error: string) =>
      withSchema(
        (tx) =>
          tx`UPDATE emails SET status = 'failed', last_error = ${maskAddresses(error).slice(0, 500)} WHERE id = ${id}`,
      ),

    /** Reserva um e-mail com falha para reenvio (evita envio duplo por clique repetido). */
    claimFailed: (id: string) =>
      withSchema(async (tx) => {
        const [row] = await tx<
          (Omit<CoreEmailMessage, "attachments" | "from"> & {
            from: string | null;
            attachments: StoredAttachment[];
          })[]
        >`
          UPDATE emails SET status = 'sending', attempts = attempts + 1
          WHERE id = ${id} AND status = 'failed'
          RETURNING to_address AS "to", from_address AS "from", subject, html, text_body AS "text", attachments`;
        if (!row) return null;
        const message: CoreEmailMessage = {
          to: row.to,
          ...(row.from && { from: row.from }),
          subject: row.subject,
          html: row.html,
          text: row.text,
          attachments: row.attachments.map((a) => ({
            ...a,
            content: Buffer.from(a.content, "base64"),
          })),
        };
        return message;
      }),

    list: () =>
      withSchema(async (tx) => {
        const emails = await tx<EmailSummary[]>`
          SELECT ${columns(tx)} FROM emails ORDER BY created_at DESC LIMIT ${LIST_LIMIT}`;
        const [count] = await tx<{ total: number }[]>`SELECT count(*)::int AS total FROM emails`;
        return { emails, total: count!.total };
      }),

    failures: () =>
      withSchema(
        (tx) => tx<Pick<EmailSummary, "id" | "subject" | "attempts" | "lastError" | "createdAt">[]>`
          SELECT id, subject, attempts, last_error AS "lastError", created_at AS "createdAt"
          FROM emails WHERE status = 'failed' ORDER BY created_at DESC LIMIT 50`,
      ),

    get: (id: string) =>
      withSchema(async (tx) => {
        const [row] = await tx<EmailSummary[]>`SELECT ${columns(tx)} FROM emails WHERE id = ${id}`;
        return row ?? null;
      }),

    content: (id: string) =>
      withSchema(async (tx) => {
        const [row] = await tx<{ html: string; text: string; attachments: StoredAttachment[] }[]>`
          SELECT html, text_body AS "text", attachments FROM emails WHERE id = ${id}`;
        if (!row) return null;
        return { html: PREVIEW_CSP + inlineImages(row.html, row.attachments), text: row.text };
      }),

    stats: () =>
      withSchema(async (tx) => {
        const [row] = await tx<{ sent: number; failed: number; lastSentAt: Date | null }[]>`
          SELECT
            count(*) FILTER (WHERE status = 'sent' AND created_at > now() - interval '7 days')::int AS sent,
            count(*) FILTER (WHERE status = 'failed')::int AS failed,
            max(sent_at) AS "lastSentAt"
          FROM emails`;
        return row!;
      }),
  };
}

export type Store = ReturnType<typeof createStore>;
