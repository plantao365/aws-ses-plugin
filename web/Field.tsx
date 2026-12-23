import { useId, type ReactNode } from 'react';

export interface ControlProps {
  id: string;
  'aria-describedby': string;
  'aria-invalid': boolean;
}

/** Rótulo, controle, ajuda e erro, ligados por `aria-describedby`. */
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
      <label htmlFor={id}>{label}</label>
      {children({ id, 'aria-describedby': `${id}-help`, 'aria-invalid': !!error })}
      <div id={`${id}-help`}>
        {error ? (
          <span className="ses-error" role="alert">
            {error}
          </span>
        ) : (
          <small>{hint}</small>
        )}
      </div>
    </div>
  );
}
