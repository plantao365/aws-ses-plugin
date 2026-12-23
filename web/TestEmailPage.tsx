import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { api, PluginPage } from '@plantao365/web-sdk';
import { Field } from './Field';
import { Loading } from './Parts';
import { apiPath, BASE_PATH, tabPath, type SesConfig } from './types';
import { useLoad } from './useLoad';
import { emailError } from './validation';

export function TestEmailPage() {
  const { data, error } = useLoad<{ config: SesConfig }>(apiPath('/config'));
  const [to, setTo] = useState('');
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const from = data?.config.from;
  const invalid = emailError(to);

  const send = async (e: FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (invalid) return;
    setBusy(true);
    try {
      await api.post(apiPath('/test-email'), { to: to.trim() }, { successMessage: 'E-mail de teste enviado.' });
    } catch {
      /* interceptor */
    }
    setBusy(false);
  };

  return (
    <PluginPage
      title="Envio de teste"
      description="Envia uma mensagem real pelo Amazon SES e a registra na aba E-mails."
      crumbs={[
        { label: 'E-mail (Amazon SES)', to: BASE_PATH },
        { label: 'Configuração', to: tabPath('config') },
        { label: 'Envio de teste' },
      ]}
    >
      {!data ? (
        <Loading error={error} />
      ) : !from ? (
        <p className="alert" role="alert">
          Salve o e-mail do remetente antes de testar. <Link to={tabPath('config')}>Abrir configuração</Link>
        </p>
      ) : (
        <form className="ses-card" onSubmit={(e) => void send(e)} noValidate>
          <p>
            <strong>Remetente:</strong> {from}
          </p>
          <Field label="Enviar para" hint="Destinatário do teste." error={touched ? invalid : null}>
            {(control) => (
              <div className="ses-inline">
                <input
                  {...control}
                  type="email"
                  autoComplete="email"
                  required
                  value={to}
                  onChange={(e) => setTo(e.target.value)}
                />
                <button type="submit" className="btn primary" disabled={busy || !to.trim()}>
                  {busy ? 'Enviando…' : 'Enviar teste'}
                </button>
              </div>
            )}
          </Field>
        </form>
      )}
      <div className="ui-actions">
        <span className="ui-actions-spacer" />
        <Link to={tabPath('emails')} className="btn">
          Ver e-mails enviados
        </Link>
        <Link to={tabPath('config')} className="btn">
          Voltar
        </Link>
      </div>
    </PluginPage>
  );
}
