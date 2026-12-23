import { useEffect, useState, type FormEvent } from 'react';
import { api, FormActions, FormSection } from '@plantao365/web-sdk';
import { Loading } from './Parts';
import { apiPath, type SesConfig } from './types';
import { useLoad } from './useLoad';

const toForm = (c: SesConfig) => ({
  from: c.from ?? '',
  region: c.region ?? '',
  configurationSet: c.configurationSet ?? '',
});

export function ConfigTab() {
  const { data, error } = useLoad<{ config: SesConfig }>(apiPath('/config'));
  const [saved, setSaved] = useState<ReturnType<typeof toForm> | null>(null);
  const [form, setForm] = useState<ReturnType<typeof toForm> | null>(null);
  const [to, setTo] = useState('');
  const [busy, setBusy] = useState(false);
  const [connection, setConnection] = useState<string | null>(null);

  useEffect(() => {
    if (!data) return;
    setSaved(toForm(data.config));
    setForm(toForm(data.config));
  }, [data]);

  if (!form || !saved) return <Loading error={error} />;

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    try {
      await action();
    } catch {
      /* interceptor */
    }
    setBusy(false);
  };
  const save = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      const r = await api.put<{ config: SesConfig }>(apiPath('/config'), form, {
        successMessage: 'Configuração salva.',
      });
      setSaved(toForm(r.config));
      setForm(toForm(r.config));
    });
  };
  const field = (key: keyof typeof form, label: string, hint: string, type = 'text') => (
    <label className="ses-field">
      <span>{label}</span>
      <input type={type} value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} />
      <small>{hint}</small>
    </label>
  );

  return (
    <>
      <form onSubmit={save} noValidate>
        <FormSection
          title="Conexão"
          description="As credenciais vêm da role da task ou da instância. Não há usuário, senha ou chave para digitar."
        >
          {field('region', 'Região do SES', 'Vazio usa AWS_REGION.')}
          {field('configurationSet', 'Configuration set (opcional)', 'Para métricas e eventos de entrega.')}
          <div>
            <button
              type="button"
              className="btn"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  setConnection(null);
                  const r = await api.post<{ sendingEnabled: boolean; productionAccess: boolean }>(
                    apiPath('/test-connection'),
                    undefined,
                    { successMessage: 'Conexão com o SES confirmada.' },
                  );
                  setConnection(
                    `Envio ${r.sendingEnabled ? 'habilitado' : 'desabilitado'} na conta; ${
                      r.productionAccess ? 'fora do sandbox' : 'em sandbox'
                    }.`,
                  );
                })
              }
            >
              Testar conexão
            </button>
            <small> Usa a região salva e precisa de ses:GetAccount.</small>
          </div>
          {connection && <p role="status">{connection}</p>}
        </FormSection>
        <FormSection title="Remetente" description="Precisa ser uma identidade verificada no SES.">
          {field('from', 'E-mail do remetente', 'Vazio usa o SMTP_FROM da instalação.', 'email')}
        </FormSection>
        <FormActions busy={busy} onCancel={() => setForm(saved)} />
      </form>
      <FormSection title="Envio de teste" description="Envia uma mensagem real e a registra na aba E-mails.">
        <label className="ses-field">
          <span>Enviar para</span>
          <input type="email" value={to} onChange={(e) => setTo(e.target.value)} />
          <small>Exige o remetente salvo.</small>
        </label>
        <div>
          <button
            type="button"
            className="btn"
            disabled={busy || !to.trim()}
            onClick={() =>
              void run(async () => {
                await api.post(apiPath('/test-email'), { to }, { successMessage: 'E-mail de teste enviado.' });
              })
            }
          >
            Enviar teste
          </button>
        </div>
      </FormSection>
    </>
  );
}
