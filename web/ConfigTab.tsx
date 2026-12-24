import { useEffect, useState, type FormEvent } from 'react';
import { api, ConfirmDialog, FormActions, FormSection } from '@plantao365/web-sdk';
import { AuthSection } from './AuthSection';
import { Field } from './Field';
import { InfoHint } from './InfoHint';
import { Loading } from './Parts';
import { SES_REGIONS } from './regions';
import { apiPath, AUTH_MODES, type ConfigForm, type ConfigResponse, type SesSettings } from './types';
import { useLoad } from './useLoad';
import { authComplete, configErrors } from './validation';

const toForm = (c: SesSettings): ConfigForm => ({
  from: c.from ?? '',
  region: c.region ?? '',
  configurationSet: c.configurationSet ?? '',
  authMode: c.authMode,
  accessKeyId: '',
  secretAccessKey: '',
  trustAnchorArn: c.trustAnchorArn ?? '',
  profileArn: c.profileArn ?? '',
  roleArn: c.roleArn ?? '',
  certificate: '',
  privateKey: '',
});

const modeLabel = (id: string) => AUTH_MODES.find((m) => m.id === id)?.label ?? id;

interface Connection {
  sendingEnabled: boolean;
  productionAccess: boolean;
  identity: string | null;
}

export function ConfigTab() {
  const { data, error } = useLoad<ConfigResponse>(apiPath('/config'));
  const [saved, setSaved] = useState<SesSettings | null>(null);
  const [form, setForm] = useState<ConfigForm | null>(null);
  const [replacing, setReplacing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [connection, setConnection] = useState<{ ok: Connection } | { error: string } | null>(null);

  const load = (config: SesSettings) => {
    setSaved(config);
    setForm(toForm(config));
    setReplacing(false);
  };
  useEffect(() => {
    if (data) load(data.config);
  }, [data]);

  if (!data || !form || !saved) return <Loading error={error} />;

  // O resultado do teste vale para o que estava na tela: mudou, some.
  const change = (patch: Partial<ConfigForm>) => {
    setForm({ ...form, ...patch });
    setConnection(null);
    if (patch.authMode) setReplacing(false);
  };
  const set = (key: keyof ConfigForm) => (e: { target: { value: string } }) => change({ [key]: e.target.value });
  const errors = configErrors(form);
  const invalid = !!(errors.from || errors.configurationSet) || !authComplete(form, saved, replacing);
  const discards = saved.authMode !== 'environment' && saved.authMode !== form.authMode;
  // Região salva fora da lista (digitada antes) continua visível.
  const unknown = form.region && !SES_REGIONS.some(([code]) => code === form.region);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    try {
      await action();
    } catch {
      /* interceptor */
    }
    setBusy(false);
  };
  const store = () => {
    setConfirming(false);
    void run(async () => {
      const r = await api.put<{ config: SesSettings }>(apiPath('/config'), form, {
        successMessage: 'Configuração salva.',
      });
      load(r.config);
    });
  };
  const save = (e: FormEvent) => {
    e.preventDefault();
    if (invalid) return;
    if (discards) setConfirming(true);
    else store();
  };
  const test = () =>
    run(async () => {
      setConnection(null);
      try {
        const ok = await api.post<Connection>(apiPath('/test-connection'), form, {
          silentSuccess: true,
          silentError: true,
        });
        setConnection({ ok });
      } catch (err) {
        setConnection({ error: err instanceof Error ? err.message : 'Não foi possível conectar.' });
      }
    });

  return (
    <>
      <form onSubmit={save} noValidate>
        <AuthSection
          form={form}
          saved={saved}
          encryptionReady={data.encryptionReady}
          replacing={replacing}
          onReplace={() => setReplacing(true)}
          onChange={change}
        />
        <FormSection title="Conexão com o SES" description="Vale para qualquer modo de autenticação.">
          <Field label="Região do SES" hint="Onde a identidade do remetente está verificada. Fora da AWS, escolha uma.">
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
            <button type="button" className="btn" disabled={busy || invalid} onClick={() => void test()}>
              Testar conexão
            </button>
            <InfoHint title="Testar conexão">
              Testa o que está na tela, sem salvar, e precisa de ses:GetAccount.
            </InfoHint>
          </div>
          {connection && 'ok' in connection && (
            <p role="status">
              Conexão com o SES confirmada. Envio {connection.ok.sendingEnabled ? 'habilitado' : 'desabilitado'} na
              conta; {connection.ok.productionAccess ? 'fora do sandbox' : 'em sandbox'}.
              {connection.ok.identity && <span className="muted ses-identity">Autenticado como {connection.ok.identity}</span>}
            </p>
          )}
          {connection && 'error' in connection && (
            <p className="alert" role="alert">
              Não foi possível conectar. {connection.error}
            </p>
          )}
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
          saveDisabled={invalid}
          onCancel={() => {
            load(saved);
            setConnection(null);
          }}
        />
      </form>
      {confirming && (
        <ConfirmDialog
          title="Trocar o modo de autenticação?"
          message={`As credenciais salvas do modo ${modeLabel(saved.authMode)} serão apagadas. Os próximos e-mails saem pelo modo ${modeLabel(form.authMode)}.`}
          confirmLabel="Trocar e salvar"
          cancelLabel="Voltar"
          onConfirm={store}
          onCancel={() => setConfirming(false)}
        />
      )}
    </>
  );
}
