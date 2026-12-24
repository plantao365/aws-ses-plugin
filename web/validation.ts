import type { ConfigForm, SesSettings } from './types';

/** Mesmas regras da API (`parseConfig` e `/test-email` em server/index.ts). */
const ADDRESS = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
const CONFIGURATION_SET = /^[A-Za-z0-9_-]{1,64}$/;

export const emailError = (value: string) =>
  ADDRESS.test(value.trim()) ? null : 'Informe um e-mail válido, como nome@empresa.com.br.';

/** Campos opcionais: só são validados quando preenchidos. */
export const configErrors = (form: { from: string; configurationSet: string }) => ({
  from: form.from.trim() ? emailError(form.from) : null,
  configurationSet:
    !form.configurationSet.trim() || CONFIGURATION_SET.test(form.configurationSet.trim())
      ? null
      : 'Use até 64 letras, números, hífen ou sublinhado.',
});

/** Há o necessário para o modo escolhido? O formato é conferido pela API. */
export function authComplete(form: ConfigForm, saved: SesSettings, replacing: boolean): boolean {
  if (form.authMode === 'environment') return true;
  const filled = (...values: string[]) => values.every((v) => v.trim());
  const keep = saved.authMode === form.authMode && !replacing;
  if (form.authMode === 'keys')
    return (keep && !!saved.accessKeyHint) || filled(form.accessKeyId, form.secretAccessKey);
  return (
    filled(form.trustAnchorArn, form.profileArn, form.roleArn) &&
    ((keep && !!saved.certificate) || filled(form.certificate, form.privateKey))
  );
}
