import { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  Collapse,
  Divider,
  LinearProgress,
  Paper,
  Stack,
  Typography,
} from '@mui/material';
import { RefreshCw, Rocket, RotateCcw } from 'lucide-react';
import { api, describeError, type PublishView, type ReleaseView, type SiteInstallView } from './lib/api';
import { Card, PageHeader, StateBlock } from './components/ui';
import {
  describeSiteInstall,
  npmSourceLabel,
  publishBlockedReason,
  siteInstallStateLabel,
} from './lib/siteInstall';

const INSTALL_POLL_MS = 800;

export default function PublishPanel({
  enabled,
  projectPath,
  onPublished,
  onInitializeProject,
}: {
  enabled: boolean;
  projectPath: string | null;
  onPublished?: () => void;
  onInitializeProject?: () => Promise<void>;
}) {
  const [releases, setReleases] = useState<ReleaseView[]>([]);
  const [result, setResult] = useState<PublishView | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showLog, setShowLog] = useState(false);

  const [install, setInstall] = useState<SiteInstallView | null>(null);
  const [installError, setInstallError] = useState<string | null>(null);
  const [installBusy, setInstallBusy] = useState(false);

  const reload = useCallback(async () => {
    if (!enabled) return;
    try {
      setReleases(await api.listReleases());
    } catch (caught) {
      setError(describeError(caught));
    }
  }, [enabled, projectPath]);

  const loadInstall = useCallback(async () => {
    if (!enabled) return;
    try {
      setInstall(await api.siteInstallStatus());
      setInstallError(null);
    } catch (caught) {
      setInstallError(describeError(caught));
    }
  }, [enabled, projectPath]);

  useEffect(() => {
    void reload();
  }, [reload]);

  useEffect(() => {
    setInstall(null);
    setInstallError(null);
    void loadInstall();
  }, [loadInstall]);

  const installing = install?.state.state === 'running';

  useEffect(() => {
    if (!installing) return undefined;
    const timer = setInterval(() => {
      void loadInstall();
    }, INSTALL_POLL_MS);
    return () => clearInterval(timer);
  }, [installing, loadInstall]);

  const publish = useCallback(
    async (createdFrom?: string) => {
      setBusy(true);
      setError(null);
      setResult(null);
      try {
        const view = await api.publishProject(createdFrom);
        setResult(view);
        setShowLog(!view.anchored);
        await reload();
        await loadInstall();
        onPublished?.();
      } catch (caught) {
        setError(describeError(caught));
      } finally {
        setBusy(false);
      }
    },
    [reload, loadInstall, onPublished],
  );

  const startInstall = useCallback(async () => {
    setInstallBusy(true);
    setInstallError(null);
    try {
      setInstall(await api.installSiteDependencies());
    } catch (caught) {
      setInstallError(describeError(caught));
    } finally {
      setInstallBusy(false);
    }
  }, []);

  const initializeProject = useCallback(async () => {
    if (!onInitializeProject) return;
    setInstallBusy(true);
    setInstallError(null);
    try {
      await onInitializeProject();
      await loadInstall();
    } catch (caught) {
      setInstallError(describeError(caught));
    } finally {
      setInstallBusy(false);
    }
  }, [loadInstall, onInitializeProject]);

  const cancelInstall = useCallback(async () => {
    setInstallBusy(true);
    try {
      setInstall(await api.cancelSiteInstall());
      setInstallError(null);
    } catch (caught) {
      setInstallError(describeError(caught));
    } finally {
      setInstallBusy(false);
    }
  }, []);

  if (!enabled) {
    return <StateBlock tone="empty" title="未打开项目" description="打开一个项目后可以构建与发布。" />;
  }

  const display = install ? describeSiteInstall(install) : null;
  const blocked = install ? publishBlockedReason(install) : null;

  return (
    <Box>
      <PageHeader
        title="构建与发布"
        description="检查当前内容，构建站点并保存发布快照。发布不会自动部署到线上。"
        actions={
          <>
            <Button
              variant="contained"
              startIcon={<Rocket size={16} />}
              onClick={() => void publish()}
              disabled={busy}
              title={blocked ?? '检查改动、构建静态站点并打发布标签'}
            >
              {busy ? '构建中…' : '立即发布'}
            </Button>
            <Button variant="outlined" startIcon={<RefreshCw size={15} />} onClick={() => void reload()} disabled={busy}>
              刷新
            </Button>
          </>
        }
      />

      {busy && <LinearProgress sx={{ mb: 2 }} />}

      {error && (
        <StateBlock tone="error" title="发布没有完成" description={error} onDismiss={() => setError(null)} />
      )}

      {installError && (
        <StateBlock
          tone="error"
          title="依赖安装没有开始"
          description={installError}
          actions={
            <>
              {installError.includes('no site directory') && onInitializeProject && (
                <Button size="small" variant="contained" onClick={() => void initializeProject()} disabled={installBusy}>
                  初始化项目站点模板
                </Button>
              )}
              <Button size="small" variant="text" onClick={() => setInstallError(null)}>
                关闭
              </Button>
            </>
          }
        />
      )}

      {!install && !installError && <StateBlock tone="loading" title="正在读取站点依赖状态…" />}

      {install && display && (
        <Card title={`站点依赖 · ${siteInstallStateLabel(install)}`}>
          {installing && <LinearProgress sx={{ mb: 2 }} />}
          <StateBlock
            inline
            tone={display.tone}
            title={display.title}
            description={
              <Stack spacing={1}>
                <Typography variant="body2">{display.detail}</Typography>
                <Typography variant="caption" color="text.secondary">
                  {npmSourceLabel(install)} · {install.site_dir}
                </Typography>
                {display.showOutput && (
                  <Paper
                    variant="outlined"
                    component="pre"
                    sx={(theme) => ({
                      p: 1.5,
                      m: 0,
                      borderRadius: 2,
                      maxHeight: 220,
                      overflow: 'auto',
                      fontSize: '0.78rem',
                      bgcolor: theme.md3.surfaceContainerLowest,
                    })}
                  >
                    {install.output_tail}
                  </Paper>
                )}
              </Stack>
            }
            actions={
              <>
                {display.canCancel && (
                  <Button size="small" variant="outlined" color="error" onClick={() => void cancelInstall()} disabled={installBusy}>
                    取消安装
                  </Button>
                )}
                <Button
                  size="small"
                  variant={display.canStart ? 'contained' : 'outlined'}
                  onClick={() => void startInstall()}
                  disabled={installBusy || !display.canStart}
                >
                  {display.actionLabel}
                </Button>
                <Button size="small" variant="text" onClick={() => void loadInstall()} disabled={installBusy}>
                  刷新状态
                </Button>
              </>
            }
          />
        </Card>
      )}

      {result && (
        <Card title={`发布结果 · ${result.release_id}`} description={`共生成 ${result.routes} 条路由`}>
          <Stack spacing={1.5}>
            {result.anchored ? (
              <Alert severity="success">
                已提交 {result.committed ? `${result.changed_files} 个文件` : '（无改动，直接打标签）'} · tag{' '}
                <code>{result.tag_name}</code> · <code>{result.commit_sha?.slice(0, 8)}</code>
              </Alert>
            ) : (
              <Alert severity="warning">
                <strong>已构建，但未能锚定到 Git。</strong> 发布产物已写入 <code>.veloct/releases/</code>，但没有 commit 和 tag：
                {result.anchor_error}
              </Alert>
            )}
            {result.fingerprint && (
              <Typography variant="caption" color="text.secondary">
                发布指纹：<code>{result.fingerprint.slice(0, 16)}…</code>
              </Typography>
            )}
            <Box>
              <Button size="small" variant="outlined" onClick={() => setShowLog((showing) => !showing)}>
                {showLog ? '隐藏构建输出' : '查看构建输出'}
              </Button>
            </Box>
            <Collapse in={showLog}>
              <Paper
                variant="outlined"
                component="pre"
                sx={(theme) => ({
                  p: 2,
                  m: 0,
                  borderRadius: 2,
                  maxHeight: 320,
                  overflow: 'auto',
                  fontSize: '0.78rem',
                  bgcolor: theme.md3.surfaceContainerLowest,
                })}
              >
                {result.build_log || '（空）'}
              </Paper>
            </Collapse>
          </Stack>
        </Card>
      )}

      <Card title="历史发布" description="查看已保存的发布版本，按需重发或回滚。">
        {releases.length === 0 ? (
          <StateBlock tone="empty" inline title="还没有发布过" description="完成首次发布后，这里会保存可追溯的版本记录。" />
        ) : (
          <Stack divider={<Divider />} spacing={1}>
            {releases.map((release) => (
              <Stack
                key={release.release_id}
                direction={{ xs: 'column', sm: 'row' }}
                spacing={1}
                sx={{ py: 0.75, alignItems: { xs: 'flex-start', sm: 'center' }, justifyContent: "space-between" }}
              >
                <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: "center", flexWrap: "wrap" }}>
                  <Typography variant="subtitle2" sx={{ fontFamily: 'monospace' }}>
                    {release.release_id}
                  </Typography>
                  <Chip size="small" variant="outlined" label={`${release.routes} 路由`} sx={{ height: 22 }} />
                  {release.tag_name ? (
                    <Chip
                      size="small"
                      color={release.tag_resolves ? 'success' : 'error'}
                      variant="outlined"
                      label={release.tag_resolves ? `tag ${release.tag_name}` : `tag 无法解析: ${release.tag_name}`}
                      sx={{ height: 22 }}
                    />
                  ) : (
                    <Chip size="small" color="warning" variant="outlined" label="未锚定" sx={{ height: 22 }} />
                  )}
                  {release.created_from_release_id && (
                    <Typography variant="caption" color="text.secondary">
                      ← {release.created_from_release_id}
                    </Typography>
                  )}
                </Stack>
                <Button
                  size="small"
                  variant="outlined"
                  startIcon={<RotateCcw size={14} />}
                  onClick={() => void publish(release.release_id)}
                  disabled={busy}
                >
                  重发 / 回滚到此
                </Button>
              </Stack>
            ))}
          </Stack>
        )}
      </Card>
    </Box>
  );
}
