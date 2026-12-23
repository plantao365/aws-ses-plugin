import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import {
  api,
  ConfirmDialog,
  EmptyState,
  FilterBar,
  normalizeSearch,
  Pagination,
  usePagination,
  usePermissions,
} from '@plantao365/web-sdk';
import { Badge, Loading } from './Parts';
import { apiPath, emailPath, PERMISSION, STATUS_LABEL, when, type Email, type EmailStatus } from './types';
import { useLoad } from './useLoad';

const PERIODS = [7, 30];

export function EmailsTab() {
  const { data, error, reload } = useLoad<{ emails: Email[]; total: number }>(apiPath('/emails'));
  const { can } = usePermissions();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<EmailStatus | ''>('');
  const [days, setDays] = useState(0);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);

  const emails = data?.emails ?? [];
  const failed = emails.filter((e) => e.status === 'failed');
  const visible = useMemo(() => {
    const term = normalizeSearch(search);
    const since = days ? Date.now() - days * 86_400_000 : 0;
    return (data?.emails ?? []).filter(
      (e) =>
        (!status || e.status === status) &&
        (!since || new Date(e.createdAt).getTime() >= since) &&
        (!term || normalizeSearch(`${e.to} ${e.subject}`).includes(term)),
    );
  }, [data, search, status, days]);
  const pager = usePagination(visible, `${search}|${status}|${days}`);

  if (!data) return <Loading error={error} />;

  const resendAll = async () => {
    setBusy(true);
    for (const e of failed) {
      try {
        await api.post(apiPath(`/emails/${e.id}/resend`), undefined, { successMessage: 'E-mail reenviado.' });
      } catch {
        /* interceptor */
      }
    }
    setBusy(false);
    setConfirm(false);
    reload();
  };

  if (emails.length === 0) return <EmptyState>Nenhum e-mail enviado pelo SES ainda.</EmptyState>;

  return (
    <>
      <div className="ses-head">
        <p>A mensagem é gravada antes do envio. São exibidos os {emails.length} registros mais recentes de {data.total}.</p>
        {can(PERMISSION.resend) && failed.length > 0 && (
          <button type="button" className="btn primary" disabled={busy} onClick={() => setConfirm(true)}>
            Reenviar falhas ({failed.length})
          </button>
        )}
      </div>
      <FilterBar
        search={search}
        onSearch={setSearch}
        placeholder="Buscar por destinatário ou título"
        onClear={() => {
          setSearch('');
          setStatus('');
          setDays(0);
        }}
        clearable={Boolean(search || status || days)}
      >
        <select aria-label="Situação" value={status} onChange={(e) => setStatus(e.target.value as EmailStatus | '')}>
          <option value="">Todas as situações</option>
          {Object.entries(STATUS_LABEL).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        <select aria-label="Período" value={days} onChange={(e) => setDays(Number(e.target.value))}>
          <option value={0}>Todo o período</option>
          {PERIODS.map((n) => (
            <option key={n} value={n}>
              Últimos {n} dias
            </option>
          ))}
        </select>
      </FilterBar>
      {visible.length === 0 ? (
        <p className="muted">Nenhum registro encontrado para os filtros aplicados.</p>
      ) : (
        <div className="ui-table-wrap">
          <table className="ui-table" aria-label="E-mails enviados">
            <thead>
              <tr>
                <th scope="col">Quando</th>
                <th scope="col">Para</th>
                <th scope="col">Título</th>
                <th scope="col">Situação</th>
                <th scope="col">Tentativas</th>
                <th scope="col">
                  <span className="ses-hidden">Ações</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {pager.slice.map((e) => (
                <tr key={e.id}>
                  <td>{when(e.createdAt)}</td>
                  <td>{e.to}</td>
                  <td>{e.subject}</td>
                  <td>
                    <Badge status={e.status} />
                  </td>
                  <td>{e.attempts}</td>
                  <td>
                    <Link to={emailPath(e.id)} className="btn sm">
                      Ver
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pagination
        total={emails.length}
        filtered={visible.length}
        page={pager.page}
        pages={pager.pages}
        pageSize={pager.pageSize}
        onPage={pager.setPage}
        onPageSize={pager.setPageSize}
      />
      {confirm && (
        <ConfirmDialog
          title="Reenviar e-mails com falha"
          message={`${failed.length} e-mail(s) serão enviados de novo aos mesmos destinatários.`}
          confirmLabel="Reenviar"
          tone="primary"
          busy={busy}
          onConfirm={() => void resendAll()}
          onCancel={() => setConfirm(false)}
        />
      )}
    </>
  );
}
