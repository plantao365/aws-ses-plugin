// @vitest-environment jsdom
import { registerWebSdk, type PermissionRequirement } from '@plantao365/web-sdk';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SesPage } from './SesPage';
import { TestEmailPage } from './TestEmailPage';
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

const put = vi.fn(async () => ({ config: { from: null, region: null, configurationSet: null, authMode: 'keys' } }));

function open(permissions: string[], url = '/?tab=emails', config: object = {}, encryptionReady = true) {
  const post = vi.fn(async () => ({}));
  registerWebSdk({
    api: {
      get: async () => ({
        emails: [email({}), email({ id: '2', to: 'bia@example.com', status: 'failed' })],
        total: 2,
        config: { from: null, region: null, configurationSet: null, authMode: 'environment', ...config },
        encryptionReady,
      }),
      post,
      put,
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

afterEach(() => {
  cleanup();
  put.mockClear();
});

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

describe('configuração', () => {
  it('escolhe a região em uma lista e bloqueia o salvar com remetente inválido', async () => {
    open([PERMISSION.manageConfig], '/?tab=config');
    const region = await screen.findByRole('combobox', { name: 'Região do SES' });
    expect(screen.queryByText('Para métricas e eventos de entrega.')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Ajuda: Configuration set (opcional)' }));
    expect(screen.getByRole('dialog').textContent).toContain('Para métricas e eventos de entrega.');
    await userEvent.click(screen.getByRole('button', { name: 'Fechar' }));
    await userEvent.selectOptions(region, 'sa-east-1');
    await userEvent.type(screen.getByLabelText('E-mail do remetente'), 'plantao@');
    expect(screen.getByRole('alert').textContent).toContain('e-mail válido');
    expect(screen.getByRole('button', { name: 'Salvar' }).hasAttribute('disabled')).toBe(true);
    expect(screen.queryByRole('button', { name: 'Enviar teste' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Enviar e-mail de teste' })).toBeTruthy();
  });
});

describe('autenticação', () => {
  const save = () => screen.getByRole('button', { name: 'Salvar' }) as HTMLButtonElement;

  it('só salva as chaves de acesso quando as duas estão preenchidas', async () => {
    open([PERMISSION.manageConfig], '/?tab=config');
    await userEvent.click(await screen.findByRole('radio', { name: 'Chaves de acesso AWS' }));
    expect(save().disabled).toBe(true);
    await userEvent.type(screen.getByLabelText('Access key ID'), 'AKIAABCDEFGHIJKL7Q2X');
    await userEvent.type(screen.getByLabelText('Secret access key'), 's'.repeat(40));
    await userEvent.click(save());
    expect(put).toHaveBeenCalledWith(
      '/api/extensions/aws-ses/config',
      expect.objectContaining({ authMode: 'keys', accessKeyId: 'AKIAABCDEFGHIJKL7Q2X' }),
      expect.anything(),
    );
  });

  it('não mostra o segredo salvo e pede confirmação ao trocar de modo', async () => {
    open([PERMISSION.manageConfig], '/?tab=config', { authMode: 'keys', accessKeyHint: 'AKIA••••7Q2X' });
    expect(await screen.findByText('AKIA••••7Q2X')).toBeTruthy();
    expect(screen.queryByLabelText('Secret access key')).toBeNull();
    await userEvent.click(screen.getByRole('radio', { name: 'Role do ambiente (IAM)' }));
    await userEvent.click(save());
    expect(put).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Trocar e salvar' }));
    expect(put).toHaveBeenCalled();
  });

  it('sem chave de criptografia, só o modo do ambiente fica disponível', async () => {
    open([PERMISSION.manageConfig], '/?tab=config', {}, false);
    const radio = (name: string) => screen.getByRole('radio', { name }) as HTMLInputElement;
    await screen.findByRole('radiogroup');
    expect(radio('Role do ambiente (IAM)').disabled).toBe(false);
    expect(radio('Chaves de acesso AWS').disabled).toBe(true);
    expect(radio('IAM Roles Anywhere').disabled).toBe(true);
  });
});

describe('envio de teste', () => {
  const openTest = (from: string | null) => {
    const post = vi.fn(async () => ({}));
    registerWebSdk({
      api: { get: async () => ({ config: { from, region: null, configurationSet: null } }), post },
      usePermissions: () => ({ permissions: [], can: () => true }),
    } as never);
    render(
      <MemoryRouter>
        <TestEmailPage />
      </MemoryRouter>,
    );
    return post;
  };

  it('só envia para um e-mail válido', async () => {
    const post = openTest('plantao@example.com');
    const to = await screen.findByLabelText('Enviar para');
    expect(screen.getByRole('link', { name: 'Voltar' }).getAttribute('href')).toBe('/ext/aws-ses?tab=config');
    await userEvent.type(to, 'ana@{Enter}');
    expect(post).not.toHaveBeenCalled();
    await userEvent.type(to, 'example.com{Enter}');
    expect(post).toHaveBeenCalledWith('/api/extensions/aws-ses/test-email', { to: 'ana@example.com' }, expect.anything());
  });

  it('pede o remetente antes do teste', async () => {
    openTest(null);
    expect((await screen.findByRole('alert')).textContent).toContain('remetente');
    expect(screen.queryByRole('button', { name: 'Enviar teste' })).toBeNull();
  });
});
