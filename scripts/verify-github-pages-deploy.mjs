// Production UI in Edge; all IPC is isolated fixture data. Never calls GitHub or deploys a site.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from '../target/browser-validation/node_modules/playwright/index.mjs';

const browser = await chromium.launch({ channel: 'msedge', headless: true });
try {
  for (const width of [1440, 1024]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    const errors = []; page.on('pageerror', error => errors.push(error.message));
    await page.route('http://workbench.test/**', async route => {
      const name = new URL(route.request().url()).pathname;
      const file = name === '/' ? 'index.html' : name.slice(1);
      try { await route.fulfill({ body: await readFile(path.join(process.cwd(), 'dist-ui', file)), contentType: ({ '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' })[path.extname(file)] || 'application/octet-stream' }); }
      catch { await route.fulfill({ status: 404, body: '' }); }
    });
    await page.addInitScript(() => {
      window.calls = []; window.failDeploy = false;
      const targets = [];
      window.__TAURI_INTERNALS__ = { invoke: async (cmd, args = {}) => {
        window.calls.push({ cmd, args });
        if (cmd === 'app_info') return { name: 'Veloct', version: '1.0.1' };
        if (cmd === 'current_project') return { path: 'D:/isolated/github-pages', name: 'GitHub Pages 测试项目' };
        if (cmd === 'list_documents') return [];
        if (cmd === 'content_index') return { entries: [], issues: [], is_buildable: true };
        if (cmd === 'ai_settings') return { providers: [], features: [], fallback: null };
        if (cmd === 'preview_status') return { site: { state: 'stopped' }, works: { state: 'stopped' } };
        if (cmd === 'attachment_messages' || cmd === 'check_attachment_images') return { upload_errors: [], health_errors: [] };
        if (cmd === 'deploy_targets') return { enabled: true, targets: structuredClone(targets) };
        if (cmd === 'save_deploy_target') {
          const r = args.request;
          const row = { id: r.id, kind: r.kind, kind_label: 'GitHub Pages', enabled: true, manual: false, project: r.project, has_credential: true };
          const index = targets.findIndex(t => t.id === r.id);
          if (index < 0) targets.push(row); else targets[index] = row;
          return null;
        }
        if (cmd === 'deploy_now') return { release_id: 'fixture-release', pushed_files: 2, all_succeeded: !window.failDeploy, needing_attention: window.failDeploy ? ['github'] : [], targets: [{ target_id: 'github', kind: 'github_pages', status: window.failDeploy ? 'failed' : 'succeeded', main_status: window.failDeploy ? 'failed' : 'succeeded', main_detail: window.failDeploy ? '等待本次提交确认超时；未标记成功' : 'GitHub Pages 已确认本次提交部署成功：https://alice.github.io/' }], seo_state: 'not_requested' };
        return null;
      } };
    });
    await page.goto('http://workbench.test');
    await page.getByRole('button', { name: '设置', exact: true }).click();
    await page.getByRole('button', { name: '部署目标', exact: true }).click();
    const panel = page.locator('.deploy-panel');
    const calls = cmd => page.evaluate(cmd => window.calls.filter(c => c.cmd === cmd), cmd);
    await panel.locator('select').selectOption('github_pages');
    await panel.getByText(/首次自动开启 Pages 还需 Administration/).waitFor();
    const fields = panel.locator('input:not([type=checkbox])');
    await fields.nth(0).fill('github'); await fields.nth(1).fill('alice/blog');
    assert.ok(await fields.nth(2).isDisabled()); assert.ok(await fields.nth(3).isDisabled());
    await panel.getByRole('button', { name: '保存目标', exact: true }).click();
    await page.locator('.toast--error').filter({ hasText: '暂不支持仓库子路径' }).waitFor();
    assert.equal((await calls('save_deploy_target')).length, 0);
    await fields.nth(1).fill('alice/alice.github.io'); await fields.nth(4).fill('fixture-token');
    await panel.getByRole('button', { name: '保存目标', exact: true }).click();
    await page.locator('.toast--success').filter({ hasText: '目标已保存' }).waitFor();
    assert.equal((await calls('deploy_now')).length, 0);
    assert.equal(await fields.nth(4).inputValue(), '');
    await panel.locator('.target-list li').getByRole('button', { name: '编辑', exact: true }).click();
    assert.equal(await panel.locator('select').inputValue(), 'github_pages');
    assert.equal(await fields.nth(4).inputValue(), '');
    await panel.getByRole('button', { name: '部署当前构建', exact: true }).click();
    await page.locator('.toast--success').filter({ hasText: '所有已启用目标部署成功' }).waitFor();
    await page.evaluate(() => { window.failDeploy = true; });
    await panel.getByRole('button', { name: '部署当前构建', exact: true }).click();
    await page.locator('.toast').filter({ hasText: '部分目标未成功' }).waitFor();
    await panel.getByText('等待本次提交确认超时；未标记成功', { exact: false }).waitFor();
    assert.equal((await calls('deploy_now')).length, 2);
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({ width, githubSelectable: true, rootRepositoryValidated: true, worksDisabled: true, explicitUploadOnly: true, tokenCleared: true, editRoundtrip: true, uncertainDeploymentNotSuccessful: true, pageErrors: errors }));
    await page.close();
  }
} finally { await browser.close(); }
