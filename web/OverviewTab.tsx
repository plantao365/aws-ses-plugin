import { Link } from 'react-router';
import { Can } from '@plantao365/web-sdk';
import { Loading } from './Parts';
import { apiPath, PERMISSION, tabPath, when, type Overview } from './types';
import { useLoad } from './useLoad';

export function OverviewTab() {
  const { data, error } = useLoad<Overview>(apiPath('/overview'));
  if (!data) return <Loading error={error} />;
  const { config, stats } = data;
  return (
    <>
      <div className="ses-stats">
        <div className="ses-card">
          <strong>{stats.sent}</strong>
          <span>Enviados em 7 dias</span>
        </div>
        <div className="ses-card">
          <strong>{stats.failed}</strong>
          <span>Com falha</span>
        </div>
      </div>
      <section className="ses-card" aria-label="Situação da integração">
        <h3>Situação da integração</h3>
        <p>Plugin ativo: os e-mails do app saem pelo Amazon SES, e o SMTP não é usado.</p>
        <ul>
          <li>
            <strong>Remetente:</strong> {config.from ?? 'o SMTP_FROM da instalação'}
          </li>
          <li>
            <strong>Região:</strong> {config.region ?? 'a do ambiente (AWS_REGION)'}
          </li>
          <li>
            <strong>Último envio com sucesso:</strong> {when(stats.lastSentAt)}
          </li>
        </ul>
        <Can permission={PERMISSION.manageConfig}>
          <Link to={tabPath('config')} className="btn">
            Abrir configuração
          </Link>
        </Can>
      </section>
    </>
  );
}
