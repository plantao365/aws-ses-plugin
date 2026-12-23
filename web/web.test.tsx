// @vitest-environment jsdom
import { registerWebSdk, type PermissionRequirement } from '@plantao365/web-sdk';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SesPage } from './SesPage';
import { PERMISSION } from './types';

const email = (over: object) => ({
  id: '1',
  to: 'ana@example.com',
  subject: 'Convite',
  status: 'sent',
  attempts: 1,
  lastError: null,
  createdAt: '2026-12-23T12:00:00Z',
  sentAt: '2026-12-23T12:00:00Z',
  ...over,
});

function open(permissions: string[], url = '/?tab=emails') {
  const post = vi.fn(async () => ({}));
  registerWebSdk({
    api: {
      get: async () => ({ emails: [email({}), email({ id: '2', to: 'bia@example.com', status: 'failed' })], total: 2 }),
      post,
    },
    usePermissions: () => ({
      permissions,
      can: (r: PermissionRequirement) => [r].flat().some((k) => permissions.includes(k as string)),
    }),
  } as never);
  render(
    <MemoryRouter initialEntries={[url]}>
      <SesPage />
    </MemoryRouter>,
  );
  return post;
}

afterEach(cleanup);

describe('e-mails enviados', () => {
  it('lista e filtra pelo destinatário', async () => {
    open([PERMISSION.viewEmails]);
    expect(await screen.findByText('ana@example.com')).toBeTruthy();
    await userEvent.type(screen.getByRole('searchbox'), 'bia');
    expect(screen.queryByText('ana@example.com')).toBeNull();
    expect(screen.queryByRole('button', { name: /Reenviar/ })).toBeNull();
    expect(screen.queryByRole('tab', { name: 'Configuração' })).toBeNull();
  });

  it('reenvia as falhas só depois de confirmar', async () => {
    const post = open([PERMISSION.viewEmails, PERMISSION.resend]);
    await userEvent.click(await screen.findByRole('button', { name: 'Reenviar falhas (1)' }));
    expect(post).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Reenviar' }));
    expect(post).toHaveBeenCalledWith('/api/extensions/aws-ses/emails/2/resend', undefined, expect.anything());
  });
});
