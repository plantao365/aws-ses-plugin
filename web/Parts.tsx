import { STATUS_LABEL, type EmailStatus } from './types';

export const Badge = ({ status }: { status: EmailStatus }) => (
  <span className={`ses-badge ses-badge-${status}`}>{STATUS_LABEL[status]}</span>
);

export const Loading = ({ error }: { error: string | null }) =>
  error ? (
    <p className="alert" role="alert">
      {error}
    </p>
  ) : (
    <p className="status" role="status">
      Carregando…
    </p>
  );
