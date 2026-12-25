import type { DeployOutcomeView } from './api';

export function isEdgeOneKind(kind: string): boolean {
  return ['edgeone_mainland', 'edgeone_cn', 'edgeone_international', 'edgeone_global'].includes(kind);
}

export function deployFormKind(kind: string): string {
  return kind === 'edgeone_cn' ? 'edgeone_mainland' : kind === 'edgeone_global' ? 'edgeone_international' : kind;
}

export function validateEdgeOneProjects(project: string, worksProject: string): string | null {
  const valid = (value: string) => /^[A-Za-z0-9_-]{1,128}$/.test(value);
  if (!valid(project.trim())) return 'EdgeOne 需要主站项目 ID，不是项目名称或网址。';
  if (worksProject.trim() && !valid(worksProject.trim())) return '作品站需要有效的 EdgeOne 项目 ID。';
  if (worksProject.trim() && project.trim() === worksProject.trim()) return '主站与作品站必须使用不同的项目 ID，避免互相覆盖。';
  return null;
}

export function validateCloudflareTarget(accountId: string, project: string, worksProject = ''): string | null {
  // The Pages API path is /accounts/{account id}/pages/projects/{project name}. One value for both
  // is what made a real deployment answer HTTP 404/10404, so each is checked on its own.
  if (!/^[0-9a-f]{32}$/i.test(accountId.trim())) {
    return 'Cloudflare 需要 32 位十六进制的账号 ID（控制台右侧 API 区域可复制），不能填项目名。';
  }
  const validProject = (value: string) => /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,56}[A-Za-z0-9])?$/.test(value);
  if (!validProject(project.trim())) {
    return 'Cloudflare 需要项目名称（Workers & Pages 项目列表），不是账号 ID 或网址。';
  }
  if (worksProject.trim() && !validProject(worksProject.trim())) {
    return 'Cloudflare 作品站需要有效的项目名称。';
  }
  if (worksProject.trim() && project.trim() === worksProject.trim()) {
    return '主站与作品站必须使用不同的 Cloudflare 项目，避免互相覆盖。';
  }
  return null;
}

export function validateGitHubPagesRepository(project: string, worksProject = '', worksOrigin = ''): string | null {
  const [owner, repo, extra] = project.trim().split('/');
  if (!owner || !/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/.test(owner)
      || extra !== undefined || repo?.toLowerCase() !== `${owner.toLowerCase()}.github.io`) {
    return 'GitHub Pages 仓库格式为 用户名/用户名.github.io；暂不支持仓库子路径站点。';
  }
  if (worksProject.trim() || worksOrigin.trim()) return 'GitHub Pages 自动目标当前仅部署主站；作品站请使用独立部署目标。';
  return null;
}

export function deployOutcomeNotice(outcome: DeployOutcomeView): string {
  if (outcome.targets.length === 0) return '未推送任何目标：请检查部署开关和目标配置。';
  if (missingCloudflareProjects(outcome).length > 0) {
    return 'Cloudflare 上没有配置的项目，确认创建后可以重试部署。';
  }
  if (outcome.all_succeeded) return '所有已启用目标部署成功。';
  return '部署检查已结束，部分目标未成功或需要手动上传；请查看下方结果。';
}

/** The marker the Cloudflare adapter puts in front of a missing project's name. */
const CLOUDFLARE_PROJECT_MISSING = 'cloudflare-project-missing:';

/**
 * The Cloudflare Pages projects this deploy says the account does not have.
 *
 * The adapter reports the missing project with a stable prefix instead of a bare sentence, so the
 * window can offer to create exactly those projects rather than guessing from prose.
 */
export function missingCloudflareProjects(outcome: DeployOutcomeView): string[] {
  const found = new Set<string>();
  for (const target of outcome.targets) {
    for (const detail of [target.main_detail, target.works_detail]) {
      if (!detail) continue;
      let index = detail.indexOf(CLOUDFLARE_PROJECT_MISSING);
      while (index !== -1) {
        const rest = detail.slice(index + CLOUDFLARE_PROJECT_MISSING.length);
        const end = rest.search(/[|\s]/);
        const name = (end === -1 ? rest : rest.slice(0, end)).trim();
        if (name) found.add(name);
        index = detail.indexOf(CLOUDFLARE_PROJECT_MISSING, index + CLOUDFLARE_PROJECT_MISSING.length);
      }
    }
  }
  return [...found];
}
