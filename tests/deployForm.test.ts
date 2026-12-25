import { describe, expect, it } from 'vitest';
import type { DeployOutcomeView, TargetResultView } from '../src/lib/api';
import { deployFormKind, deployOutcomeNotice, isEdgeOneKind, missingCloudflareProjects, validateCloudflareTarget, validateEdgeOneProjects, validateGitHubPagesRepository } from '../src/lib/deployForm';

const outcome: DeployOutcomeView = {
  release_id: 'fixture-release', targets: [], all_succeeded: false, needing_attention: [],
  pushed_files: 0, started_at: '', finished_at: null, seo_state: 'not_requested',
};

describe('GitHub Pages deployment form', () => {
  it('accepts only root-domain website repositories', () => {
    for (const repo of ['alice/alice.github.io', 'A-A/a-a.github.io', ' x/x.github.io ']) expect(validateGitHubPagesRepository(repo)).toBeNull();
    for (const repo of ['', 'alice/blog', 'https://github.com/alice/alice.github.io', 'alice/other.github.io', 'a/a.github.io/extra', '-a/-a.github.io', 'a_/a_.github.io']) expect(validateGitHubPagesRepository(repo)).not.toBeNull();
    expect(deployFormKind('github_pages')).toBe('github_pages');
  });
  it('does not silently deploy works to the main origin', () => {
    expect(validateGitHubPagesRepository('alice/alice.github.io', 'works')).toContain('仅部署主站');
    expect(validateGitHubPagesRepository('alice/alice.github.io', '', 'https://works.example.com')).toContain('仅部署主站');
  });
});

describe('Cloudflare deployment form', () => {
  const account = '0123456789abcdef0123456789abcdef';
  it('keeps the account id and the project name as two different values', () => {
    expect(validateCloudflareTarget(account, 'my-site')).toBeNull();
    // The old form accepted the project name in the account slot, which is the 404 this closes.
    expect(validateCloudflareTarget('my-site', 'my-site')).toContain('账号 ID');
    expect(validateCloudflareTarget('', 'my-site')).toContain('账号 ID');
    expect(validateCloudflareTarget(account, '')).toContain('项目名称');
    expect(validateCloudflareTarget(account, 'https://my-site.pages.dev')).toContain('项目名称');
    expect(validateCloudflareTarget(account, 'my-site', 'my-site')).toContain('不同的');
    expect(validateCloudflareTarget(account, 'my-site', 'my-works')).toBeNull();
  });
  it('finds the projects the account does not have, so the window can offer to create them', () => {
    const failed: TargetResultView = {
      target_id: 'cf', kind: 'cloudflare_pages', status: 'failed', main_status: 'failed',
      main_detail: 'deployment failed for cloudflare/main: cloudflare-project-missing:my-site|Cloudflare 账号里没有名为 my-site 的 Pages 项目（错误码 8000007）。',
      works_status: 'failed',
      works_detail: 'deployment failed for cloudflare/works: cloudflare-project-missing:my-works|Cloudflare 账号里没有名为 my-works 的 Pages 项目。',
      needs_attention: true, works_origin: null,
    };
    const outcome: DeployOutcomeView = {
      release_id: 'r',
      all_succeeded: false,
      needing_attention: ['cf'],
      pushed_files: 0,
      started_at: '',
      finished_at: null,
      seo_state: 'not_requested',
      targets: [failed],
    };
    expect(missingCloudflareProjects(outcome)).toEqual(['my-site', 'my-works']);
    // An ordinary failure names no project, so no create prompt may appear.
    const other: DeployOutcomeView = {
      ...outcome,
      targets: [{ ...failed, main_detail: 'HTTP 500', works_detail: null }],
    };
    expect(missingCloudflareProjects(other)).toEqual([]);
    expect(deployOutcomeNotice(outcome)).toContain('确认创建');
  });
});

describe('explicit EdgeOne deployment form', () => {
  it('recognizes both stored region identifiers and both editable identifiers', () => {
    for (const kind of ['edgeone_cn', 'edgeone_mainland', 'edgeone_global', 'edgeone_international']) expect(isEdgeOneKind(kind)).toBe(true);
    for (const kind of ['cloudflare_pages', 'onepanel', 'edgeone']) expect(isEdgeOneKind(kind)).toBe(false);
    expect(deployFormKind('edgeone_cn')).toBe('edgeone_mainland');
    expect(deployFormKind('edgeone_global')).toBe('edgeone_international');
    expect(deployFormKind('onepanel')).toBe('onepanel');
  });
  it('accepts main-only or separate main and works project IDs', () => {
    expect(validateEdgeOneProjects('proj-123_a', '')).toBeNull();
    expect(validateEdgeOneProjects(' main-123 ', ' works-456 ')).toBeNull();
  });
  it('refuses absent IDs, pasted URLs and unsafe characters', () => {
    for (const project of ['', ' ', 'https://site.edgeone.app', 'proj/name', '../id', '名称', 'a'.repeat(129)]) expect(validateEdgeOneProjects(project, '')).not.toBeNull();
    expect(validateEdgeOneProjects('main', 'https://works.example.com')).not.toBeNull();
  });
  it('refuses using the same project for both roots to avoid overwrites', () => {
    expect(validateEdgeOneProjects('main', ' main ')).toContain('互相覆盖');
  });
  it('does not announce a failed, partial, disabled or empty deployment as success', () => {
    expect(deployOutcomeNotice(outcome)).toContain('未推送');
    const failed = { ...outcome, targets: [{ target_id: 'cn' } as DeployOutcomeView['targets'][number]] };
    expect(deployOutcomeNotice(failed)).toContain('未成功');
    expect(deployOutcomeNotice({ ...failed, all_succeeded: true })).toBe('所有已启用目标部署成功。');
  });
});
