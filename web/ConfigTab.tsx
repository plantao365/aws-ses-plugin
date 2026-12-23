import { useEffect, useState, type FormEvent } from 'react';
import { api, FormActions, FormSection } from '@plantao365/web-sdk';
import { Field } from './Field';
import { InfoHint } from './InfoHint';
import { Loading } from './Parts';
import { SES_REGIONS } from './regions';
import { apiPath, type SesConfig } from './types';
import { useLoad } from './useLoad';
import { configErrors } from './validation';

const toForm = (c: SesConfig) => ({
  from: c.from ?? '',
  region: c.region ?? '',
  configurationSet: c.configurationSet ?? '',
});

export function ConfigTab() {
  const { data, error } = useLoad<{ config: SesConfig }>(apiPath('/config'));
  const [saved, setSaved] = useState<ReturnType<typeof toForm> | null>(null);
  const [form, setForm] = useState<ReturnType<typeof toForm> | null>(null);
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
    const { from, configurationSet } = configErrors(form);
    if (from || configurationSet) return;
    void run(async () => {
      const r = await api.put<{ config: SesConfig }>(apiPath('/config'), form, {
        successMessage: 'Configuração salva.',
      });
      setSaved(toForm(r.config));
      setForm(toForm(r.config));
    });
  };
  const errors = configErrors(form);
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) =>
    setForm({ ...form, [key]: e.target.value });
  // Região salva fora da lista (digitada antes) continua visível.
  const unknown = form.region && !SES_REGIONS.some(([code]) => code === form.region);

  return (
    <>
      <form onSubmit={save} noValidate>
        <FormSection
          title="Conexão"
          description="As credenciais vêm da role da task ou da instância. Não há usuário, senha ou chave para digitar."
        >
          <Field label="Região do SES" hint="Onde a identidade do remetente está verificada.">
            {(control) => (
              <select {...control} value={form.region} onChange={set('region')}>
                <option value="">Usar a região do ambiente (AWS_REGION)</option>
                {unknown && <option value={form.region}>{form.region}</option>}
                {SES_REGIONS.map(([code, name]) => (
                  <option key={code} value={code}>
                    {name} ({code})
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field
            label="Configuration set (opcional)"
            hint="Para métricas e eventos de entrega."
            error={errors.configurationSet}
          >
            {(control) => <input {...control} value={form.configurationSet} onChange={set('configurationSet')} />}
          </Field>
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
            <InfoHint title="Testar conexão">Usa a região salva e precisa de ses:GetAccount.</InfoHint>
          </div>
          {connection && <p role="status">{connection}</p>}
        </FormSection>
        <FormSection title="Remetente" description="Precisa ser uma identidade verificada no SES.">
          <Field
            label="E-mail do remetente"
            hint="Vazio usa o SMTP_FROM da instalação; o envio de teste exige o campo preenchido."
            error={errors.from}
          >
            {(control) => <input {...control} type="email" value={form.from} onChange={set('from')} />}
          </Field>
        </FormSection>
        <FormActions
          busy={busy}
          saveDisabled={!!(errors.from || errors.configurationSet)}
          onCancel={() => setForm(saved)}
        />
      </form>
    </>
  );
}
