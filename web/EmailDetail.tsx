import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { api, Can, PluginPage, usePermissions } from '@plantao365/web-sdk';
import { Badge, Loading } from './Parts';
import { apiPath, BASE_PATH, errorHint, PERMISSION, tabPath, when, type Email } from './types';
import { useLoad } from './useLoad';

/** Corpo em iframe sem permissões: o HTML da mensagem não executa nem navega. */
function Content({ id }: { id: string }) {
  const { data, error } = useLoad<{ html: string; text: string }>(apiPath(`/emails/${id}/content`));
  if (!data) return <Loading error={error} />;
  return <iframe className="ses-content" title="Conteúdo do e-mail" sandbox="" srcDoc={data.html} />;
}

export function EmailDetail() {
  const { id = '' } = useParams();
  const { data, error, reload } = useLoad<{ email: Email }>(apiPath(`/emails/${encodeURIComponent(id)}`));
  const { can } = usePermissions();
  const [busy, setBusy] = useState(false);
  const email = data?.email;

  const resend = async () => {
    setBusy(true);
    try {
      await api.post(apiPath(`/emails/${id}/resend`), undefined, { successMessage: 'E-mail reenviado.' });
    } catch {
      /* interceptor */
    }
    setBusy(false);
    reload();
  };

  return (
    <PluginPage
      title={email?.subject ?? 'E-mail'}
      description={email?.to}
      crumbs={[
        { label: 'E-mail (Amazon SES)', to: BASE_PATH },
        { label: 'E-mails', to: tabPath('emails') },
        { label: email?.subject ?? 'Detalhe' },
      ]}
    >
      {!email ? (
        <Loading error={error} />
      ) : (
        <>
          <section className="ses-card" aria-label="Envio">
            <h3>Envio</h3>
            <dl className="ses-fields">
              <dt>Situação</dt>
              <dd>
                <Badge status={email.status} />
              </dd>
              <dt>Criado em</dt>
              <dd>{when(email.createdAt)}</dd>
              <dt>Enviado em</dt>
              <dd>{when(email.sentAt)}</dd>
              <dt>Tentativas</dt>
              <dd>{email.attempts}</dd>
              {email.lastError && (
                <>
                  <dt>Erro</dt>
                  <dd>{email.lastError}</dd>
                  <dt>Como resolver</dt>
                  <dd>{errorHint(email.lastError)}</dd>
                </>
              )}
            </dl>
          </section>
          <Can permission={PERMISSION.viewContent}>
            <section className="ses-card" aria-label="Conteúdo">
              <h3>Conteúdo</h3>
              <Content id={email.id} />
            </section>
          </Can>
        </>
      )}
      <div className="ui-actions">
        <span className="ui-actions-spacer" />
        <Link to={tabPath('emails')} className="btn">
          Voltar
        </Link>
        {email?.status === 'failed' && can(PERMISSION.resend) && (
          <button type="button" className="btn primary" disabled={busy} onClick={() => void resend()}>
            {busy ? 'Reenviando…' : 'Reenviar'}
          </button>
        )}
      </div>
    </PluginPage>
  );
}
