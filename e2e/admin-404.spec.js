import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

// O servidor só entrega /admin para quem está em ADMIN_EMAILS; aqui o painel e /api/eu são simulados.
const ARQ = { '/admin': 'index.html', '/admin/': 'index.html', '/admin/admin.js': 'admin.js', '/admin/admin.css': 'admin.css' };
const TIPO = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8' };
const EU_ADMIN = { conta: { nome: 'Ana Admin', email: 'ana@exemplo.com', foto: null, admin: true }, limites: {}, uso: {} };
const CONTA = { id: 7, nome: 'Bruno', email: 'bruno@exemplo.com', bloqueado: 0, voos_ativos: 0, buscas_mes: 0, ultimo_acesso: null };
const json = (route, status, corpo) => route.fulfill({ status, contentType: 'application/json; charset=utf-8', body: JSON.stringify(corpo) });

async function painelSimulado(page, { eu }) {
  await page.route(/\/admin(\/[^?]*)?(\?.*)?$/, (route) => {
    const caminho = new URL(route.request().url()).pathname, arq = ARQ[caminho];
    if (!arq) return route.fallback();
    route.fulfill({ status: 200, contentType: TIPO[arq.split('.').pop()], body: readFileSync(new URL(`../public/admin/${arq}`, import.meta.url)) });
  });
  await page.route('**/api/eu', (route) => json(route, 200, eu()));
  await page.route('**/api/admin/config', (route) => json(route, 200, {}));
  await page.route('**/api/admin/contas', (route) => json(route, 200, { contas: [CONTA] }));
  // a conta acabou de ser apagada por outro admin: o servidor responde 404 de regra
  await page.route('**/api/admin/contas/7/bloquear', (route) => json(route, 404, { erro: 'nao_encontrado', mensagem: 'Conta não encontrada.' }));
}

test.describe('painel de admin · 404', () => {
  test('404 de regra com a sessão válida não derruba o painel', async ({ page }) => {
    await painelSimulado(page, { eu: () => EU_ADMIN });
    await page.goto('/admin#contas');
    await page.getByRole('button', { name: 'Bloquear Bruno' }).click();
    await expect(page.locator('#toast')).toHaveText('Conta não encontrada.');
    await expect(page.locator('#painel')).toBeVisible();
    await expect(page.locator('#porta')).toBeHidden();
  });

  test('404 com a sessão de admin encerrada volta para a porta', async ({ page }) => {
    let admin = true;
    await painelSimulado(page, { eu: () => (admin ? EU_ADMIN : { conta: null, limites: {}, uso: {} }) });
    await page.goto('/admin#contas');
    await expect(page.getByRole('button', { name: 'Bloquear Bruno' })).toBeVisible();
    admin = false;
    await page.getByRole('button', { name: 'Bloquear Bruno' }).click();
    await expect(page.locator('#porta')).toBeVisible();
    await expect(page.locator('#porta-texto')).toContainText('Sua sessão de admin acabou');
  });
});
