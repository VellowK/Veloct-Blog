import { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  FormControlLabel,
  LinearProgress,
  MenuItem,
  Paper,
  Stack,
  Switch,
  TextField,
  Typography,
} from '@mui/material';
import { Pencil, RefreshCw, Trash2, UploadCloud } from 'lucide-react';
import { Feedback } from './components/Notifications';
import { Card, PageHeader, StateBlock } from './components/ui';
import {
  api,
  describeError,
  type DeployOutcomeView,
  type TargetListView,
  type TargetResultView,
} from './lib/api';
import {
  deployFormKind,
  deployOutcomeNotice,
  isEdgeOneKind,
  missingCloudflareProjects,
  validateCloudflareTarget,
  validateEdgeOneProjects,
  validateGitHubPagesRepository,
} from './lib/deployForm';

const KIND_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'github_pages', label: 'GitHub Pages（自动部署主站）' },
  { value: 'cloudflare_pages', label: 'Cloudflare Pages（自动）' },
  { value: 'edgeone_mainland', label: 'EdgeOne 中国大陆（自动直传）' },
  { value: 'edgeone_international', label: 'EdgeOne 国际（自动直传）' },
  { value: 'onepanel', label: '1Panel（手动上传）' },
];

const STATUS_LABEL: Record<string, { label: string; color: 'success' | 'warning' | 'error' | 'default' }> = {
  succeeded: { label: '成功', color: 'success' },
  partial: { label: '部分成功', color: 'warning' },
  failed: { label: '失败', color: 'error' },
  skipped: { label: '已跳过', color: 'default' },
};

const SUB_STATUS_LABEL: Record<string, string> = {
  succeeded: '成功',
  failed: '失败',
  skipped: '跳过',
  pending: '进行中',
};

function TargetResult({ result }: { result: TargetResultView }) {
  const st = STATUS_LABEL[result.status] ?? { label: result.status, color: 'default' as const };
  return (
    <Paper variant="outlined" sx={(theme) => ({ p: 1.5, borderRadius: 3, bgcolor: theme.md3.surfaceContainerLow })}>
      <Stack spacing={0.5}>
        <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: "center", flexWrap: "wrap" }}>
          <Typography variant="subtitle2">{result.kind || result.target_id}</Typography>
          <Chip size="small" color={st.color} label={st.label} sx={{ height: 22 }} />
          {result.works_origin && (
            <Typography variant="caption" color="text.secondary">
              {result.works_origin}
            </Typography>
          )}
        </Stack>
        <Typography variant="caption" color="text.secondary">
          主站：{SUB_STATUS_LABEL[result.main_status] ?? result.main_status}
          {result.main_detail ? ` · ${result.main_detail}` : ''}
        </Typography>
        {result.works_status && (
          <Typography variant="caption" color="text.secondary">
            作品：{SUB_STATUS_LABEL[result.works_status] ?? result.works_status}
            {result.works_detail ? ` · ${result.works_detail}` : ''}
          </Typography>
        )}
      </Stack>
    </Paper>
  );
}

export default function DeployPanel({ enabled }: { enabled: boolean }) {
  const [targets, setTargets] = useState<TargetListView | null>(null);
  const [outcome, setOutcome] = useState<DeployOutcomeView | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [missingProjects, setMissingProjects] = useState<string[]>([]);

  const [id, setId] = useState('');
  const [kind, setKind] = useState('cloudflare_pages');
  const [accountId, setAccountId] = useState('');
  const [projectName, setProjectName] = useState('');
  const [worksProject, setWorksProject] = useState('');
  const [worksOrigin, setWorksOrigin] = useState('');
  const [credential, setCredential] = useState('');

  const reload = useCallback(async () => {
    if (!enabled) return;
    try {
      setTargets(await api.deployTargets());
    } catch (caught) {
      setError(describeError(caught));
    }
  }, [enabled]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const run = useCallback(
    async (action: () => Promise<void | string>, done: string) => {
      setBusy(true);
      setError(null);
      setNotice(null);
      try {
        const result = await action();
        await reload();
        setNotice(result ?? done);
      } catch (caught) {
        setError(describeError(caught));
      } finally {
        setBusy(false);
      }
    },
    [reload],
  );

  if (!enabled) {
    return <StateBlock tone="empty" title="未打开项目" description="打开一个项目后可以配置部署目标。" />;
  }

  return (
    <Box>
      <PageHeader
        level={2}
        title="部署目标"
        description="将已构建的发布推送到启用的目标。保存配置、发布和构建均不会自动上传。"
        actions={
          <>
            <FormControlLabel
              sx={{ mr: 0.5 }}
              control={
                <Switch
                  checked={targets?.enabled ?? true}
                  disabled={busy}
                  onChange={(event) =>
                    void run(
                      () => api.setDeployEnabled(event.target.checked),
                      event.target.checked ? '已开启部署。' : '已关闭部署：点击部署也不会推送。',
                    )
                  }
                />
              }
              label="启用部署"
            />
            <Button
              variant="contained"
              startIcon={<UploadCloud size={16} />}
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  setOutcome(null);
                  setMissingProjects([]);
                  const result = await api.deployNow();
                  setOutcome(result);
                  setMissingProjects(missingCloudflareProjects(result));
                  return deployOutcomeNotice(result);
                }, '')
              }
            >
              {busy ? '推送中…' : '部署当前构建'}
            </Button>
            <Button variant="outlined" startIcon={<RefreshCw size={15} />} onClick={() => void reload()} disabled={busy}>
              刷新
            </Button>
          </>
        }
      />

      {busy && <LinearProgress sx={{ mb: 2 }} />}
      <Feedback message={error} tone="error" />
      <Feedback message={notice} tone="success" />

      {outcome && (
        <Card
          title={`部署结果 · ${outcome.release_id}`}
          description={`推送 ${outcome.pushed_files} 个文件。各目标结果独立保留，便于检查与重试。`}
        >
          <Stack spacing={1.5}>
            {!outcome.all_succeeded && outcome.needing_attention.length === 0 && (
              <Typography variant="body2" color="text.secondary">
                没有任何目标被推送（可能未配置目标或已关闭部署）。
              </Typography>
            )}
            {outcome.targets.map((result) => (
              <TargetResult key={result.target_id} result={result} />
            ))}
            {outcome.needing_attention.length > 0 && (
              <Alert severity="warning">需要重发的目标：{outcome.needing_attention.join('、')}</Alert>
            )}
            <Typography variant="caption" color="text.secondary">
              SEO 推送：{outcome.seo_state === 'not_requested' ? '未请求' : outcome.seo_state}
            </Typography>
          </Stack>
        </Card>
      )}

      {missingProjects.length > 0 && (
        <Card
          title="Cloudflare 上没有这个项目"
          description={`缺少 ${missingProjects.join('、')}。确认后会先在账号里创建项目，再推送本次构建。`}
        >
          <Stack spacing={1.5}>
            <Typography variant="body2" color="text.secondary">
              创建是账号级操作，会出现在 Cloudflare 控制台的 Workers &amp; Pages 列表里。不确认就不会创建任何东西。
            </Typography>
            <Stack direction="row" spacing={1}>
              <Button
                variant="contained"
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    setOutcome(null);
                    const result = await api.deployNow(undefined, { createMissingProjects: true });
                    setOutcome(result);
                    setMissingProjects(missingCloudflareProjects(result));
                    return deployOutcomeNotice(result);
                  }, '')
                }
              >
                创建并部署
              </Button>
              <Button variant="text" disabled={busy} onClick={() => setMissingProjects([])}>
                取消
              </Button>
            </Stack>
          </Stack>
        </Card>
      )}

      <Card title={`已配置的目标 (${targets?.targets.length ?? 0})`} description="每个目标独立记录凭据与推送结果。">
        {(targets?.targets.length ?? 0) === 0 ? (
          <StateBlock tone="empty" inline title="还没有配置任何部署目标" description="添加目标后，仍需点击「部署当前构建」才会上传。" />
        ) : (
          <Stack spacing={1.25}>
            {targets?.targets.map((target) => (
              <Paper
                key={target.id}
                variant="outlined"
                sx={(theme) => ({
                  p: 1.75,
                  borderRadius: 3,
                  bgcolor: theme.md3.surfaceContainerLow,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 1.5,
                  flexWrap: 'wrap',
                })}
              >
                <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: "center", flexWrap: "wrap" }}>
                  <Typography variant="subtitle2" sx={{ fontFamily: 'monospace' }}>
                    {target.id}
                  </Typography>
                  <Chip size="small" variant="outlined" label={target.kind_label} sx={{ height: 22 }} />
                  {target.manual && <Chip size="small" variant="outlined" label="手动" sx={{ height: 22 }} />}
                  {!target.manual && (
                    <Chip
                      size="small"
                      color={target.has_credential ? 'success' : 'error'}
                      variant="outlined"
                      label={target.has_credential ? '已保存凭据' : '缺少凭据'}
                      sx={{ height: 22 }}
                    />
                  )}
                  {target.works_origin && (
                    <Typography variant="caption" color="text.secondary">
                      {target.works_origin}
                    </Typography>
                  )}
                </Stack>
                <Stack direction="row" spacing={0.75}>
                  <Button
                    size="small"
                    variant="outlined"
                    startIcon={<Pencil size={14} />}
                    disabled={busy}
                    onClick={() => {
                      setId(target.id);
                      setKind(deployFormKind(target.kind));
                      setAccountId(target.account_id ?? '');
                      setProjectName(target.project ?? '');
                      setWorksProject(target.works_project ?? '');
                      setWorksOrigin(target.works_origin ?? '');
                      setCredential('');
                      setNotice('已载入目标。凭据不会回显；留空保留已保存的 Token。');
                    }}
                  >
                    编辑
                  </Button>
                  <Button
                    size="small"
                    variant="outlined"
                    color="error"
                    startIcon={<Trash2 size={14} />}
                    disabled={busy}
                    onClick={() => void run(() => api.deleteDeployTarget(target.id), '目标已删除，凭据一并移除。')}
                  >
                    删除
                  </Button>
                </Stack>
              </Paper>
            ))}
          </Stack>
        )}
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 2 }}>
          仅点击「部署当前构建」才上传，不上传源码、密钥或本地缓存。1Panel 为手动导出。
        </Typography>
      </Card>

      <Card title="添加 / 更新目标" description="凭据仅保存到操作系统凭据库，留空保留已有凭据。">
        <Stack spacing={2}>
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 1.75 }}>
            <TextField
              label="目标标识 (id)"
              placeholder="例如 github-home"
              helperText="保存相同 id 会更新已有目标。"
              value={id}
              onChange={(event) => setId(event.target.value)}
            />
            <TextField
              select
              label="部署平台"
              helperText="EdgeOne 国内与国际是不同区域。"
              value={kind}
              onChange={(event) => {
                setKind(event.target.value);
                if (event.target.value === 'github_pages') {
                  setWorksProject('');
                  setWorksOrigin('');
                }
              }}
            >
              {KIND_OPTIONS.map((option) => (
                <MenuItem key={option.value} value={option.value}>
                  {option.label}
                </MenuItem>
              ))}
            </TextField>
          </Box>

          {kind === 'github_pages' && (
            <Alert severity="info">
              请填写公开仓库 <code>owner/owner.github.io</code>。Fine-grained Token 需对该仓库开放 Contents 与 Pages 读写权限（首次自动开启 Pages 需 Administration 写权限）。仅更新专用 gh-pages 分支。
            </Alert>
          )}
          {isEdgeOneKind(kind) && (
            <Alert severity="info">
              在所选区域 EdgeOne Pages 控制台创建「直接上传」项目，填写项目 ID（ProjectId）与该区域 API Token（非腾讯云 SecretId/SecretKey）。
            </Alert>
          )}

          {kind === 'cloudflare_pages' && (
            <TextField
              label="Cloudflare 账号 ID"
              placeholder="32 位十六进制字符"
              helperText="Cloudflare 控制台右侧「API」区域 →「账户 ID」。"
              value={accountId}
              onChange={(event) => setAccountId(event.target.value)}
            />
          )}

          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 1.75 }}>
            <TextField
              label={
                kind === 'github_pages'
                  ? 'GitHub 网站仓库 (owner/repository)'
                  : isEdgeOneKind(kind)
                    ? '主站项目 ID'
                    : kind === 'cloudflare_pages'
                      ? '主站项目名称'
                      : '主站项目 / 账号'
              }
              placeholder={
                kind === 'github_pages'
                  ? 'yourname/yourname.github.io'
                  : isEdgeOneKind(kind)
                    ? 'EdgeOne 主站 ProjectId'
                    : kind === 'cloudflare_pages'
                      ? 'my-site'
                      : '可留空'
              }
              value={projectName}
              onChange={(event) => setProjectName(event.target.value)}
            />
            <TextField
              disabled={kind === 'github_pages'}
              label={isEdgeOneKind(kind) ? '作品站项目 ID（留空则跳过）' : '作品项目（留空则跳过）'}
              value={worksProject}
              onChange={(event) => setWorksProject(event.target.value)}
            />
            <TextField
              disabled={kind === 'github_pages'}
              label="作品源（独立 origin）"
              placeholder="https://works.example.com"
              value={worksOrigin}
              onChange={(event) => setWorksOrigin(event.target.value)}
            />
            <TextField
              type="password"
              autoComplete="off"
              label={
                kind === 'github_pages'
                  ? 'GitHub Token（留空保留原凭据）'
                  : isEdgeOneKind(kind)
                    ? 'EdgeOne API Token（留空保留原凭据）'
                    : '凭据（留空保留原凭据）'
              }
              value={credential}
              onChange={(event) => setCredential(event.target.value)}
            />
          </Box>

          <Box>
            <Button
              variant="contained"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  if (!id.trim()) throw new Error('目标需要一个 id。');
                  if (isEdgeOneKind(kind)) {
                    const invalid = validateEdgeOneProjects(projectName, worksProject);
                    if (invalid) throw new Error(invalid);
                  }
                  if (kind === 'github_pages') {
                    const invalid = validateGitHubPagesRepository(projectName, worksProject, worksOrigin);
                    if (invalid) throw new Error(invalid);
                  }
                  if (kind === 'cloudflare_pages') {
                    const invalid = validateCloudflareTarget(accountId, projectName, worksProject);
                    if (invalid) throw new Error(invalid);
                  }
                  await api.saveDeployTarget({
                    id: id.trim(),
                    kind,
                    enabled: true,
                    accountId: accountId.trim() || undefined,
                    project: projectName.trim() || undefined,
                    worksProject: worksProject.trim() || undefined,
                    worksOrigin: worksOrigin.trim() || undefined,
                    credential: credential.trim() || undefined,
                  });
                  setCredential('');
                }, '目标已保存。凭据存放在系统凭据库中，不会写入配置文件。')
              }
            >
              保存目标
            </Button>
          </Box>
        </Stack>
      </Card>
    </Box>
  );
}
