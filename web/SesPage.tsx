import { Link, useSearchParams } from 'react-router';
import { PluginPage, usePermissions } from '@plantao365/web-sdk';
import { ConfigTab } from './ConfigTab';
import { EmailsTab } from './EmailsTab';
import { OverviewTab } from './OverviewTab';
import { PERMISSION, TEST_PATH, type TabId } from './types';

export function SesPage() {
  const { can } = usePermissions();
  const [params, setParams] = useSearchParams();
  const tabs: { id: TabId; label: string; show: boolean }[] = [
    { id: 'overview', label: 'Visão geral', show: can([PERMISSION.viewEmails, PERMISSION.manageConfig]) },
    { id: 'emails', label: 'E-mails', show: can(PERMISSION.viewEmails) },
    { id: 'config', label: 'Configuração', show: can(PERMISSION.manageConfig) },
  ];
  const visible = tabs.filter((t) => t.show);
  const active = visible.find((t) => t.id === params.get('tab'))?.id ?? visible[0]?.id;

  return (
    <PluginPage
      title="E-mail pelo Amazon SES"
      description="Entrega dos e-mails do app pela API do SES."
      action={
        active === 'config' ? (
          <Link to={TEST_PATH} className="btn">
            Enviar e-mail de teste
          </Link>
        ) : undefined
      }
    >
      <div className="ses-tabs" role="tablist" aria-label="Seções">
        {visible.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={active === t.id}
            onClick={() => setParams(t.id === 'overview' ? {} : { tab: t.id })}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div role="tabpanel" className="ses-panel">
        {active === 'overview' && <OverviewTab />}
        {active === 'emails' && <EmailsTab />}
        {active === 'config' && <ConfigTab />}
      </div>
    </PluginPage>
  );
}
