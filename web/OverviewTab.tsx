import { useState } from 'react';
import { Link } from 'react-router';
import { api, Can, formatDate, FormSection, PageHeader, usePermissions } from '@plantao365/web-sdk';
import { Badge, Loading } from './Parts';
import { apiPath, AUTH_MODES, emailPath, PERMISSION, tabPath, TEST_PATH, when, type Email, type Overview } from './types';
import { useLoad } from './useLoad';

const RECENT = 5;
/** Antecedência do aviso de certificado perto de vencer. */
const EXPIRY_WARNING_DAYS = 30;

interface Step {
  label: string;
  detail: string;
  ok: boolean;
  to: string;
}

/** O que precisa estar pronto para os e-mails saírem, na ordem em que se configura. */
function setupSteps({ config, stats }: Overview): Step[] {
  return [
    {
      label: 'Remetente',
      detail: config.from ?? 'Informe uma identidade verificada no SES.',
      ok: Boolean(config.from),
      to: tabPath('config'),
    },
    {
      label: 'Região',
      detail: config.region ?? 'A do ambiente (AWS_REGION).',
      ok: true,
      to: tabPath('config'),
    },
    {
      label: 'Primeiro envio',
      detail: stats.lastSentAt ? 'O SES já aceitou um e-mail.' : 'Envie um e-mail de teste para confirmar a entrega.',
      ok: Boolean(stats.lastSentAt),
      to: TEST_PATH,
    },
  ];
}

function RecentEmails() {
  const { data, error } = useLoad<{ emails: Email[] }>(apiPath('/emails'));
  return (
    <FormSection title="Últimos envios">
      {!data ? (
        <Loading error={error} />
      ) : data.emails.length === 0 ? (
        <p className="muted">Nenhum e-mail enviado pelo SES ainda.</p>
      ) : (
        <div className="ui-table-wrap">
          <table className="ui-table" aria-label="Últimos envios">
            <thead>
              <tr>
                <th scope="col">Quando</th>
                <th scope="col">Para</th>
                <th scope="col">Título</th>
                <th scope="col">Situação</th>
                <th scope="col">
                  <span className="ses-hidden">Ações</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {data.emails.slice(0, RECENT).map((e) => (
                <tr key={e.id}>
                  <td>{when(e.createdAt)}</td>
                  <td>{e.to}</td>
                  <td>{e.subject}</td>
                  <td>
                    <Badge status={e.status} />
                  </td>
                  <td>
                    <Link to={emailPath(e.id)} className="btn sm">
                      Ver
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p>
        <Link to={tabPath('emails')} className="btn sm">
          Ver todos os e-mails
        </Link>
      </p>
    </FormSection>
  );
}

export function OverviewTab() {
  const { can } = usePermissions();
  const { data, error } = useLoad<Overview>(apiPath('/overview'));
  const [testing, setTesting] = useState(false);
  if (!data) return <Loading error={error} />;
  const { config, stats } = data;
  const canConfigure = can(PERMISSION.manageConfig);
  const steps = setupSteps(data);
  const expiresAt = config.certificateExpiresAt;
  const expiring = !!expiresAt && Date.parse(expiresAt) - Date.now() < EXPIRY_WARNING_DAYS * 86_400_000;

  const testConnection = async () => {
    setTesting(true);
    try {
      await api.post(apiPath('/test-connection'), undefined, { successMessage: 'Conexão com o SES confirmada.' });
    } catch {
      /* interceptor */
    }
    setTesting(false);
  };

  return (
    <>
      <PageHeader
        title="Visão geral"
        description="Situação da entrega e o que falta para ela funcionar."
        action={
          canConfigure && config.from ? (
            <Link to={TEST_PATH} className="btn primary">
              Enviar e-mail de teste
            </Link>
          ) : undefined
        }
      />
      {stats.failed > 0 && (
        <p className="alert" role="alert">
          {stats.failed === 1 ? '1 e-mail com falha.' : `${stats.failed} e-mails com falha.`}
          {can(PERMISSION.viewEmails) && (
            <>
              {' '}
              <Link to={tabPath('emails')}>Conferir na aba E-mails</Link>
            </>
          )}
        </p>
      )}
      {expiring && (
        <p className="alert" role="alert">
          O certificado do Roles Anywhere {Date.parse(expiresAt) < Date.now() ? 'venceu' : 'vence'} em{' '}
          {formatDate(expiresAt)}. Depois do vencimento os e-mails param de sair.
          {canConfigure && (
            <>
              {' '}
              <Link to={tabPath('config')}>Substituir</Link>
            </>
          )}
        </p>
      )}
      <FormSection title="Situação da integração" description="Por onde os e-mails do app estão saindo.">
        <p role="status">Plugin ativo: os e-mails saem pelo Amazon SES, e o SMTP não é usado.</p>
        <ul aria-label="Parâmetros do envio">
          <li>
            <strong>Autenticação:</strong> {AUTH_MODES.find((m) => m.id === config.authMode)?.label}
          </li>
          <li>
            <strong>Remetente:</strong> {config.from ?? 'o SMTP_FROM da instalação'}
          </li>
          <li>
            <strong>Região:</strong> {config.region ?? 'a do ambiente (AWS_REGION)'}
          </li>
          <li>
            <strong>Enviados em 7 dias:</strong> {stats.sent}
          </li>
        </ul>
        {stats.lastSentAt && <p className="muted">Último envio com sucesso: {when(stats.lastSentAt)}</p>}
        <Can permission={PERMISSION.manageConfig}>
          <div>
            <button type="button" className="btn sm" disabled={testing} onClick={() => void testConnection()}>
              {testing ? 'Testando…' : 'Testar conexão'}
            </button>
          </div>
        </Can>
      </FormSection>
      {canConfigure && (
        <FormSection
          title="Preparação da integração"
          description={`${steps.filter((s) => s.ok).length} de ${steps.length} etapas prontas.`}
        >
          <ul className="ses-steps" aria-label="Etapas da preparação">
            {steps.map((s) => {
              const action = s.ok ? 'Revisar' : 'Configurar';
              return (
                <li key={s.label}>
                  <span className={`ses-badge ses-badge-${s.ok ? 'sent' : 'sending'}`}>
                    {s.ok ? 'Pronto' : 'Pendente'}
                  </span>
                  <span className="ses-step-text">
                    <strong>{s.label}</strong>
                    <span className="muted">{s.detail}</span>
                  </span>
                  <Link to={s.to} className="btn sm" aria-label={`${action} ${s.label}`}>
                    {action}
                  </Link>
                </li>
              );
            })}
          </ul>
        </FormSection>
      )}
      <Can permission={PERMISSION.viewEmails}>
        <RecentEmails />
      </Can>
    </>
  );
}
