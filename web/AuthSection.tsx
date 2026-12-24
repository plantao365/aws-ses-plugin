import { formatDate, FormSection } from '@plantao365/web-sdk';
import { Field } from './Field';
import { AUTH_MODES, type AuthMode, type ConfigForm, type SesSettings } from './types';

interface Props {
  form: ConfigForm;
  saved: SesSettings;
  encryptionReady: boolean;
  /** Mostra os campos mesmo com credencial salva (botão Substituir). */
  replacing: boolean;
  onReplace: () => void;
  onChange: (patch: Partial<ConfigForm>) => void;
}

/** Escolha do modo de autenticação e os campos de cada um. Segredo salvo não volta para a tela. */
export function AuthSection({ form, saved, encryptionReady, replacing, onReplace, onChange }: Props) {
  const keep = saved.authMode === form.authMode && !replacing;
  const text = (key: keyof ConfigForm) => (e: { target: { value: string } }) => onChange({ [key]: e.target.value });

  return (
    <FormSection
      title="Autenticação na AWS"
      description="Como o Plantão365 se identifica para chamar o SES. Escolha conforme o lugar onde a API roda."
    >
      {!encryptionReady && (
        <p className="ses-warning">
          Para guardar credenciais, configure ENCRYPTION_KEY no servidor e autorize o plugin a cifrar e decifrar
          segredos (Configuração › Plugins).
        </p>
      )}
      <div role="radiogroup" aria-label="Modo de autenticação" className="ses-modes">
        {AUTH_MODES.map((mode) => (
          <label key={mode.id} className="ses-mode">
            <input
              type="radio"
              name="authMode"
              value={mode.id}
              checked={form.authMode === mode.id}
              disabled={!encryptionReady && mode.id !== 'environment'}
              onChange={() => onChange({ authMode: mode.id as AuthMode })}
              aria-label={mode.label}
            />
            <span>
              <strong>{mode.label}</strong> <span className="ses-tag">{mode.where}</span>
              <span className="muted">{mode.description}</span>
            </span>
          </label>
        ))}
      </div>

      {form.authMode === 'environment' && (
        <p className="muted">
          Nada para preencher. O AWS SDK procura a credencial no ambiente da API: variáveis AWS_*, role da task (ECS),
          do pod (EKS) ou da instância (EC2).
        </p>
      )}

      {form.authMode === 'keys' &&
        (keep && saved.accessKeyHint ? (
          <div className="ses-saved">
            <span>
              Access key ID <strong>{saved.accessKeyHint}</strong>
            </span>
            <span className="muted">Secret access key guardada cifrada. O valor nunca volta para a tela.</span>
            <button type="button" className="btn sm" onClick={onReplace}>
              Substituir chaves
            </button>
          </div>
        ) : (
          <>
            <Field label="Access key ID" hint="De um usuário IAM exclusivo, só com permissão de envio no SES.">
              {(control) => (
                <input {...control} autoComplete="off" value={form.accessKeyId} onChange={text('accessKeyId')} />
              )}
            </Field>
            <Field label="Secret access key" hint="É gravada cifrada e nunca volta para a tela.">
              {(control) => (
                <input
                  {...control}
                  type="password"
                  autoComplete="new-password"
                  value={form.secretAccessKey}
                  onChange={text('secretAccessKey')}
                />
              )}
            </Field>
          </>
        ))}

      {form.authMode === 'anywhere' && (
        <>
          <Field label="ARN do trust anchor" hint="A região do Roles Anywhere vem deste ARN.">
            {(control) => <input {...control} value={form.trustAnchorArn} onChange={text('trustAnchorArn')} />}
          </Field>
          <Field label="ARN do profile" hint="Profile do Roles Anywhere que permite assumir a role.">
            {(control) => <input {...control} value={form.profileArn} onChange={text('profileArn')} />}
          </Field>
          <Field label="ARN da role" hint="Role com a permissão de envio no SES.">
            {(control) => <input {...control} value={form.roleArn} onChange={text('roleArn')} />}
          </Field>
          {keep && saved.certificate ? (
            <div className="ses-saved">
              <strong>{saved.certificate.subject}</strong>
              <span className="muted">
                Emitido por {saved.certificate.issuer} · válido até {formatDate(saved.certificate.notAfter)}
              </span>
              <span className="muted">Chave privada guardada cifrada.</span>
              <button type="button" className="btn sm" onClick={onReplace}>
                Substituir certificado
              </button>
            </div>
          ) : (
            <>
              <Field
                label="Certificado (PEM)"
                hint="Cole o conteúdo. Se houver intermediários, inclua-os abaixo do certificado."
              >
                {(control) => (
                  <textarea
                    {...control}
                    className="ses-pem"
                    spellCheck={false}
                    placeholder="-----BEGIN CERTIFICATE-----"
                    value={form.certificate}
                    onChange={text('certificate')}
                  />
                )}
              </Field>
              <Field label="Chave privada (PEM, sem senha)" hint="É gravada cifrada e nunca volta para a tela.">
                {(control) => (
                  <textarea
                    {...control}
                    className="ses-pem"
                    spellCheck={false}
                    autoComplete="off"
                    placeholder="-----BEGIN PRIVATE KEY-----"
                    value={form.privateKey}
                    onChange={text('privateKey')}
                  />
                )}
              </Field>
            </>
          )}
        </>
      )}
    </FormSection>
  );
}
