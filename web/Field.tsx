import { useId, type ReactNode } from 'react';
import { InfoHint } from './InfoHint';

export interface ControlProps {
  id: string;
  'aria-describedby': string | undefined;
  'aria-invalid': boolean;
}

/** Rótulo com ajuda em ⓘ, controle e erro ligado por `aria-describedby`. */
export function Field({
  label,
  hint,
  error,
  children,
}: {
  label: string;
  hint: string;
  error?: string | null;
  children: (control: ControlProps) => ReactNode;
}) {
  const id = useId();
  return (
    <div className="ses-field">
      <span className="ses-label">
        <label htmlFor={id}>{label}</label>
        <InfoHint title={label}>{hint}</InfoHint>
      </span>
      {children({ id, 'aria-describedby': error ? `${id}-error` : undefined, 'aria-invalid': !!error })}
      {error && (
        <span id={`${id}-error`} className="ses-error" role="alert">
          {error}
        </span>
      )}
    </div>
  );
}
