import { useCallback, useEffect, useState } from 'react';
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Alert,
  Box,
  Button,
  Checkbox,
  Chip,
  Divider,
  FormControlLabel,
  MenuItem,
  Paper,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { Archive, ChevronDown, CloudUpload, RefreshCw, RotateCcw, Trash2 } from 'lucide-react';
import { Feedback } from './components/Notifications';
import { Card, PageHeader, StateBlock } from './components/ui';
import {
  api,
  describeError,
  type BackupArchiveView,
  type BackupOutcomeView,
  type CloudBackupResultView,
  type CloudBackupRunView,
  type CloudBackupTargetView,
  type RestoreAppliedView,
  type StagedRestoreView,
} from './lib/api';

type Mode = 'full' | 'content_only';

const MODE_LABEL: Record<Mode, string> = {
  full: '完整恢复（内容、配置、作品）',
  content_only: '仅内容恢复（保留配置与凭据）',
};

function CloudRunReport({ run }: { run: CloudBackupRunView }) {
  return (
    <Paper variant="outlined" sx={(theme) => ({ p: 2, borderRadius: 3, bgcolor: theme.md3.surfaceContainerLow })}>
      <Stack spacing={1.25}>
        <Typography variant="subtitle2">{run.summary}</Typography>
        <Stack divider={<Divider />} spacing={0.75}>
          {run.targets.map((target) => (
            <Stack key={target.target_id} direction="row" spacing={1} useFlexGap sx={{ alignItems: "center", flexWrap: "wrap" }}>
              <Chip
                size="small"
                color={target.succeeded ? 'success' : target.skipped ? 'default' : 'error'}
                label={target.succeeded ? '成功' : target.skipped ? '跳过' : '失败'}
                sx={{ height: 22 }}
              />
              <Typography variant="body2" sx={{ fontFamily: 'monospace' }}>
                {target.target_id}
              </Typography>
              {target.succeeded && (
                <Typography variant="caption" color="text.secondary">
                  该目标现保留 {target.kept} 份
                </Typography>
              )}
              {!target.succeeded && target.error && (
                <Typography variant="caption" color="error">
                  {target.error}
                </Typography>
              )}
              {target.skipped && (
                <Typography variant="caption" color="text.secondary">
                  未执行（无需重试）
                </Typography>
              )}
            </Stack>
          ))}
        </Stack>
        {!run.all_succeeded && run.nothing_stored && (
          <Alert severity="warning">没有任何云端目标保存了本次备份；本地备份仍然有效。</Alert>
        )}
        {run.index_note && <Alert severity="info">{run.index_note}</Alert>}
      </Stack>
    </Paper>
  );
}

const EMPTY_TARGET = {
  id: '',
  kind: 'github' as 'github' | 's3',
  location: '',
  prefix: '',
  retention: 3,
  privateConfirmed: false,
  credential: '',
  accessKey: '',
  endpoint: '',
  region: '',
};

export default function BackupPanel({
  enabled,
  mode: panelMode = 'manage',
}: {
  enabled: boolean;
  mode?: 'manage' | 'settings';
}) {
  const [archives, setArchives] = useState<BackupArchiveView[]>([]);
  const [directory, setDirectory] = useState('');
  const [exportDirectory, setExportDirectory] = useState('');
  const [lastBackup, setLastBackup] = useState<BackupOutcomeView | null>(null);
  const [staged, setStaged] = useState<StagedRestoreView | null>(null);
  const [mode, setMode] = useState<Mode>('full');
  const [applied, setApplied] = useState<RestoreAppliedView | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [expirationDays, setExpirationDays] = useState(7);

  const [cloudTargets, setCloudTargets] = useState<CloudBackupTargetView[]>([]);
  const [targetForm, setTargetForm] = useState({ ...EMPTY_TARGET });
  const [selectedTargets, setSelectedTargets] = useState<string[]>([]);
  const [cloudResult, setCloudResult] = useState<CloudBackupResultView | null>(null);
  const [cloudRun, setCloudRun] = useState<CloudBackupRunView | null>(null);
  const [connectionReport, setConnectionReport] = useState<Record<string, string>>({});
  const [acknowledged, setAcknowledged] = useState(false);

  const reload = useCallback(async () => {
    if (!enabled) return;
    try {
      const [list, dir, targets] = await Promise.all([
        api.listBackups(),
        api.backupDirectory(),
        api.cloudBackupTargets(),
      ]);
      setArchives(list);
      setDirectory(dir);
      setExportDirectory((current) => current || dir);
      setCloudTargets(targets);
      setSelectedTargets((current) => current.filter((id) => targets.some((target) => target.id === id)));
    } catch (caught) {
      setError(describeError(caught));
    }
  }, [enabled]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const run = useCallback(
    async (action: () => Promise<void>, done: string) => {
      setBusy(true);
      setError(null);
      setNotice(null);
      try {
        await action();
        await reload();
        setNotice(done);
      } catch (caught) {
        setError(describeError(caught));
      } finally {
        setBusy(false);
      }
    },
    [reload],
  );

  if (!enabled) {
    return <StateBlock tone="empty" title="未打开项目" description="打开一个项目后可以管理备份与恢复。" />;
  }

  return (
    <Box>
      <PageHeader
        level={panelMode === 'settings' ? 2 : 1}
        title={panelMode === 'settings' ? '云端备份' : '备份与恢复'}
        description={
          panelMode === 'settings'
            ? '管理私有备份目标与凭据，按需上传已有备份。'
            : '保存创作的每一步。恢复前先检查计划，确认后才替换文件。'
        }
        actions={
          <Button size="small" variant="outlined" startIcon={<RefreshCw size={15} />} onClick={() => void reload()} disabled={busy}>
            刷新
          </Button>
        }
      />

      <Feedback message={error} tone="error" />
      <Feedback message={notice} tone="success" />

      {panelMode === 'manage' && (
        <Card title="立即备份" description="手动备份、导出或设置自动过期清理。备份文件只在你选择时上传。">
          <Stack spacing={2}>
            <Box>
              <Button
                variant="contained"
                startIcon={<Archive size={16} />}
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    setStaged(null);
                    setApplied(null);
                    setLastBackup(await api.manualBackup());
                  }, '备份已写入项目自己的备份目录。')
                }
              >
                立即手动备份
              </Button>
            </Box>

            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.25} sx={{ alignItems: { xs: 'stretch', sm: 'center' } }}>
              <TextField
                label="导出目录"
                value={exportDirectory}
                slotProps={{ htmlInput: { spellCheck: false } }}
                onChange={(event) => setExportDirectory(event.target.value)}
              />
              <Button
                variant="outlined"
                disabled={busy}
                sx={{ flexShrink: 0 }}
                onClick={() =>
                  void run(async () => {
                    setLastBackup(await api.exportBackup(exportDirectory.trim()));
                  }, '已导出到指定目录。')
                }
              >
                导出备份
              </Button>
            </Stack>

            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.25} sx={{ alignItems: { xs: 'stretch', sm: 'center' } }}>
              <TextField
                type="number"
                label="自动过期天数"
                slotProps={{ htmlInput: { min: 1, max: 3650 } }}
                value={expirationDays}
                onChange={(event) => setExpirationDays(Math.max(1, Number(event.target.value) || 1))}
                sx={{ maxWidth: 220 }}
              />
              <Button
                variant="outlined"
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    const removed = await api.pruneBackups({ expiresAfterDays: expirationDays });
                    setNotice(`已删除 ${removed} 个超过 ${expirationDays} 天的旧备份。`);
                  }, '自动过期清理已应用。')
                }
              >
                清理过期备份
              </Button>
            </Stack>

            <Typography variant="caption" color="text.secondary">
              备份目录：<code>{directory || '（未知）'}</code>
            </Typography>

            {lastBackup && (
              <Paper variant="outlined" sx={(theme) => ({ p: 2, borderRadius: 3, bgcolor: theme.md3.surfaceContainerLow })}>
                <Stack spacing={1.25}>
                  <Typography variant="body2">
                    <strong>{lastBackup.file_count}</strong> 个文件 · {(lastBackup.archive_bytes / 1024).toFixed(1)} KB · 指纹{' '}
                    <code>{lastBackup.archive_sha256.slice(0, 12)}…</code>
                  </Typography>
                  {lastBackup.secret_findings.length > 0 ? (
                    <Alert severity="warning">
                      <strong>发现 {lastBackup.secret_findings.length} 处疑似凭据。</strong>本地备份已写入，但自动上传会被阻止，直到你确认：
                      <Box component="ul" sx={{ m: 0, mt: 0.5, pl: 2 }}>
                        {lastBackup.secret_findings.map((finding) => (
                          <li key={finding}>{finding}</li>
                        ))}
                      </Box>
                    </Alert>
                  ) : (
                    <Typography variant="caption" color="text.secondary">
                      未发现凭据。{lastBackup.history_note ? `（${lastBackup.history_note}）` : 'Git 历史也已扫描。'}
                    </Typography>
                  )}
                  {lastBackup.skipped.length > 0 && (
                    <Accordion>
                      <AccordionSummary expandIcon={<ChevronDown size={15} />}>
                        <Typography variant="caption">{lastBackup.skipped.length} 个路径未包含（点击查看原因）</Typography>
                      </AccordionSummary>
                      <AccordionDetails>
                        <Stack spacing={0.5}>
                          {lastBackup.skipped.map((skip) => (
                            <Typography key={skip.path} variant="caption">
                              <code>{skip.path}</code> — {skip.reason}
                            </Typography>
                          ))}
                        </Stack>
                      </AccordionDetails>
                    </Accordion>
                  )}
                </Stack>
              </Paper>
            )}
          </Stack>
        </Card>
      )}

      {panelMode === 'settings' && (
        <Card title={`云端备份目标 (${cloudTargets.length}/3 默认保留)`}>
          <Stack spacing={2.5}>
            <Typography variant="body2" color="text.secondary">
              支持 GitHub 与 S3 兼容存储。由于备份包未加密，目标仓库或存储桶必须是<strong>私有</strong>的；凭据仅保存在操作系统凭据库中。
            </Typography>

            {cloudTargets.length === 0 ? (
              <Typography variant="body2" color="text.secondary">
                还没有配置云端目标，备份只写在本机。
              </Typography>
            ) : (
              <Stack spacing={1.25}>
                {cloudTargets.map((target) => (
                  <Paper
                    key={target.id}
                    variant="outlined"
                    sx={(theme) => ({ p: 1.75, borderRadius: 3, bgcolor: theme.md3.surfaceContainerLow })}
                  >
                    <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.25} sx={{ justifyContent: "space-between" }}>
                      <Box>
                        <Stack direction="row" spacing={0.75} useFlexGap sx={{ alignItems: "center", flexWrap: "wrap" }}>
                          <FormControlLabel
                            sx={{ m: 0 }}
                            control={
                              <Checkbox
                                size="small"
                                checked={selectedTargets.includes(target.id)}
                                onChange={(event) =>
                                  setSelectedTargets((current) =>
                                    event.target.checked
                                      ? [...current, target.id]
                                      : current.filter((id) => id !== target.id),
                                  )
                                }
                              />
                            }
                            label={
                              <Typography variant="subtitle2" sx={{ fontFamily: 'monospace' }}>
                                {target.id}
                              </Typography>
                            }
                          />
                          <Chip size="small" variant="outlined" label={target.label} sx={{ height: 22 }} />
                          <Chip size="small" variant="outlined" label={`保留 ${target.retention} 份`} sx={{ height: 22 }} />
                          {!target.has_credential && <Chip size="small" color="error" label="缺少凭据" sx={{ height: 22 }} />}
                          {!target.implemented && <Chip size="small" color="error" label="无适配器" sx={{ height: 22 }} />}
                        </Stack>
                        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.5 }}>
                          {target.location}
                          {target.access_key ? ` · ID ${target.access_key}` : ''}
                          {target.endpoint ? ` · ${target.endpoint}` : ''}
                          {target.kind === 's3' && target.region ? ` · ${target.region}` : ''}
                        </Typography>
                      </Box>
                      <Stack direction="row" spacing={0.75} sx={{ alignItems: "center", flexShrink: 0 }}>
                        <Button
                          size="small"
                          variant="outlined"
                          disabled={busy}
                          onClick={() =>
                            void run(async () => {
                              const said = await api.testCloudBackupTarget(target.id);
                              setConnectionReport((current) => ({ ...current, [target.id]: said }));
                            }, '连接测试已完成。')
                          }
                        >
                          测试连接
                        </Button>
                        <Button
                          size="small"
                          variant="outlined"
                          color="error"
                          startIcon={<Trash2 size={14} />}
                          disabled={busy}
                          onClick={() =>
                            void run(async () => {
                              await api.deleteCloudBackupTarget(target.id);
                              setConnectionReport((current) =>
                                Object.fromEntries(Object.entries(current).filter(([key]) => key !== target.id)),
                              );
                            }, '目标已删除（它的历史备份记录会保留）。')
                          }
                        >
                          删除
                        </Button>
                      </Stack>
                    </Stack>
                    {target.unimplemented_reason && (
                      <Alert severity="warning" sx={{ mt: 1 }}>
                        {target.unimplemented_reason}
                      </Alert>
                    )}
                    {target.refusal_reason && (
                      <Alert severity="error" sx={{ mt: 1 }}>
                        {target.refusal_reason}
                      </Alert>
                    )}
                    {connectionReport[target.id] && (
                      <Alert severity="info" sx={{ mt: 1 }}>
                        {connectionReport[target.id]}
                      </Alert>
                    )}
                  </Paper>
                ))}
              </Stack>
            )}

            <Divider />

            <Stack spacing={1.75}>
              <Typography variant="subtitle1">添加 / 修改目标</Typography>
              <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(3, 1fr)' }, gap: 1.5 }}>
                <TextField
                  label="标识"
                  value={targetForm.id}
                  slotProps={{ htmlInput: { spellCheck: false } }}
                  onChange={(event) => setTargetForm({ ...targetForm, id: event.target.value })}
                />
                <TextField
                  select
                  label="类型"
                  value={targetForm.kind}
                  onChange={(event) => setTargetForm({ ...targetForm, kind: event.target.value as 'github' | 's3' })}
                >
                  <MenuItem value="github">GitHub（私有仓库）</MenuItem>
                  <MenuItem value="s3">S3 / S3-compatible</MenuItem>
                </TextField>
                <TextField
                  label={targetForm.kind === 'github' ? 'owner/repo' : 'Bucket'}
                  value={targetForm.location}
                  slotProps={{ htmlInput: { spellCheck: false } }}
                  onChange={(event) => setTargetForm({ ...targetForm, location: event.target.value })}
                />
                <TextField
                  label="路径前缀"
                  value={targetForm.prefix}
                  slotProps={{ htmlInput: { spellCheck: false } }}
                  onChange={(event) => setTargetForm({ ...targetForm, prefix: event.target.value })}
                />
                <TextField
                  type="number"
                  label="保留份数"
                  slotProps={{ htmlInput: { min: 1 } }}
                  value={targetForm.retention}
                  onChange={(event) => setTargetForm({ ...targetForm, retention: Number(event.target.value) || 3 })}
                />
                <TextField
                  type="password"
                  autoComplete="off"
                  label={targetForm.kind === 's3' ? 'Secret Access Key' : 'GitHub Token'}
                  value={targetForm.credential}
                  onChange={(event) => setTargetForm({ ...targetForm, credential: event.target.value })}
                />
              </Box>

              {targetForm.kind === 's3' && (
                <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(3, 1fr)' }, gap: 1.5 }}>
                  <TextField
                    label="Access Key ID"
                    value={targetForm.accessKey}
                    slotProps={{ htmlInput: { spellCheck: false } }}
                    onChange={(event) => setTargetForm({ ...targetForm, accessKey: event.target.value })}
                  />
                  <TextField
                    label="Endpoint（留空则用 AWS）"
                    placeholder="http://127.0.0.1:9000"
                    value={targetForm.endpoint}
                    slotProps={{ htmlInput: { spellCheck: false } }}
                    onChange={(event) => setTargetForm({ ...targetForm, endpoint: event.target.value })}
                  />
                  <TextField
                    label="Region"
                    placeholder="us-east-1"
                    value={targetForm.region}
                    slotProps={{ htmlInput: { spellCheck: false } }}
                    onChange={(event) => setTargetForm({ ...targetForm, region: event.target.value })}
                  />
                </Box>
              )}

              <FormControlLabel
                control={
                  <Checkbox
                    checked={targetForm.privateConfirmed}
                    onChange={(event) => setTargetForm({ ...targetForm, privateConfirmed: event.target.checked })}
                  />
                }
                label="我确认该目标是私有仓库 / 私有存储桶"
              />

              <Box>
                <Button
                  variant="contained"
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      await api.saveCloudBackupTarget({
                        id: targetForm.id.trim(),
                        kind: targetForm.kind,
                        location: targetForm.location.trim(),
                        prefix: targetForm.prefix.trim() || null,
                        retention: targetForm.retention,
                        privateConfirmed: targetForm.privateConfirmed,
                        credential: targetForm.credential.trim() || null,
                        accessKey: targetForm.accessKey.trim() || null,
                        endpoint: targetForm.endpoint.trim() || null,
                        region: targetForm.region.trim() || null,
                      });
                      setTargetForm({ ...EMPTY_TARGET });
                    }, '目标已保存。')
                  }
                >
                  保存目标
                </Button>
              </Box>
            </Stack>

            <Divider />

            <Stack spacing={1.25}>
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} sx={{ alignItems: { xs: 'flex-start', sm: 'center' } }}>
                <Button
                  variant="contained"
                  startIcon={<CloudUpload size={16} />}
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      setCloudRun(null);
                      setAcknowledged(false);
                      setCloudResult(
                        await api.backupToCloud({
                          targetIds: selectedTargets.length > 0 ? selectedTargets : null,
                          acknowledgedFindings: acknowledged,
                        }),
                      );
                    }, '备份已完成。')
                  }
                >
                  备份并上传到云端
                </Button>
                <FormControlLabel
                  control={
                    <Checkbox checked={acknowledged} onChange={(event) => setAcknowledged(event.target.checked)} />
                  }
                  label="我已查看敏感信息扫描结果，仍要上传本次备份"
                />
              </Stack>
              <Typography variant="caption" color="text.secondary">
                {selectedTargets.length > 0
                  ? `本次只上传勾选的 ${selectedTargets.length} 个目标。`
                  : '未勾选任何目标：本次会上传全部已启用目标。'}
              </Typography>
            </Stack>

            {cloudResult?.blocked_by_finding && (
              <Alert severity="warning">
                {cloudResult.blocked_reason} 确认后可重新执行「备份并上传到云端」，或对已有备份使用「重发到云端」。
              </Alert>
            )}

            {cloudResult?.run && <CloudRunReport run={cloudResult.run} />}
            {cloudRun && <CloudRunReport run={cloudRun} />}
          </Stack>
        </Card>
      )}

      {panelMode === 'manage' && (
        <Card title="备份历史">
          {archives.length === 0 ? (
            <StateBlock tone="empty" inline title="还没有备份" description="创建第一份备份后，可在这里查看、重发或暂存恢复。" />
          ) : (
            <Stack divider={<Divider />} spacing={1}>
              {archives.map((archive) => (
                <Stack
                  key={archive.path}
                  direction={{ xs: 'column', sm: 'row' }}
                  spacing={1}
                  sx={{ py: 0.75, alignItems: { xs: 'flex-start', sm: 'center' }, justifyContent: "space-between" }}
                >
                  <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: "center", flexWrap: "wrap" }}>
                    <Typography variant="subtitle2" sx={{ fontFamily: 'monospace' }}>
                      {archive.file_name}
                    </Typography>
                    <Chip size="small" variant="outlined" label={`${archive.file_count} 文件`} sx={{ height: 22 }} />
                    <Chip size="small" variant="outlined" label={`${(archive.bytes / 1024).toFixed(1)} KB`} sx={{ height: 22 }} />
                    <Chip size="small" variant="outlined" label={archive.trigger} sx={{ height: 22 }} />
                    {archive.secret_findings > 0 && (
                      <Chip size="small" color="warning" label={`${archive.secret_findings} 处凭据`} sx={{ height: 22 }} />
                    )}
                  </Stack>
                  <Stack direction="row" spacing={0.75}>
                    <Button
                      size="small"
                      variant="outlined"
                      startIcon={<RotateCcw size={14} />}
                      disabled={busy}
                      onClick={() =>
                        void run(async () => {
                          setApplied(null);
                          setStaged(await api.stageRestore(archive.path, mode));
                        }, '恢复已暂存并通过校验。请检查下面的计划，然后确认。')
                      }
                    >
                      暂存恢复
                    </Button>
                    <Button
                      size="small"
                      variant="outlined"
                      startIcon={<CloudUpload size={14} />}
                      disabled={busy || cloudTargets.length === 0}
                      onClick={() =>
                        void run(async () => {
                          setCloudResult(null);
                          setCloudRun(
                            await api.resendBackupToCloud({
                              archivePath: archive.path,
                              targetIds: selectedTargets.length > 0 ? selectedTargets : null,
                            }),
                          );
                        }, '已重新发送到云端目标。')
                      }
                    >
                      重发云端
                    </Button>
                  </Stack>
                </Stack>
              ))}
            </Stack>
          )}
        </Card>
      )}

      {staged && (
        <Card title="恢复计划" description="尚未改动任何文件。请检查计划，确认后才替换文件。">
          <Stack spacing={2}>
            <TextField
              select
              label="恢复模式"
              value={mode}
              onChange={(event) => setMode(event.target.value as Mode)}
              sx={{ maxWidth: 360 }}
            >
              {(['full', 'content_only'] as Mode[]).map((option) => (
                <MenuItem key={option} value={option}>
                  {MODE_LABEL[option]}
                </MenuItem>
              ))}
            </TextField>

            <Typography variant="body2">{staged.plan.summary}</Typography>
            <Typography variant="caption" color="text.secondary">
              将替换 {staged.plan.file_count} 个文件；保留 {staged.plan.will_preserve.length} 个。
            </Typography>

            {staged.plan.needs_publish_afterwards && (
              <Alert severity="info">恢复后需要重新发布，线上站点不会自动更新。</Alert>
            )}

            {staged.plan.credentials_to_rebind.length > 0 && (
              <Alert severity="warning">
                以下凭据需要重新绑定（仅显示句柄，不显示值）：{staged.plan.credentials_to_rebind.join('、')}
              </Alert>
            )}

            <Accordion>
              <AccordionSummary expandIcon={<ChevronDown size={15} />}>
                <Typography variant="caption">保留的路径与原因 ({staged.plan.will_preserve.length})</Typography>
              </AccordionSummary>
              <AccordionDetails>
                <Stack spacing={0.5}>
                  {staged.plan.will_preserve.map((preserved) => (
                    <Typography key={preserved.path} variant="caption">
                      <code>{preserved.path}</code> — {preserved.reason}
                    </Typography>
                  ))}
                </Stack>
              </AccordionDetails>
            </Accordion>

            <Stack direction="row" spacing={1}>
              <Button variant="text" onClick={() => setStaged(null)} disabled={busy}>
                取消
              </Button>
              <Button
                variant="contained"
                color="error"
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    const result = await api.confirmRestore(staged.plan.archive_path, staged.plan.mode);
                    setApplied(result);
                    setStaged(null);
                  }, '恢复已完成。')
                }
              >
                确认恢复（会替换文件）
              </Button>
            </Stack>
          </Stack>
        </Card>
      )}

      {applied && (
        <Card title="恢复结果">
          <Stack spacing={1}>
            <Typography variant="body2">{applied.summary}</Typography>
            <Typography variant="caption" color="text.secondary">
              写入 {applied.files_written} 个文件；保留 {applied.preserved.length} 个。
            </Typography>
            {applied.working_tree_changed && <Alert severity="info">工作区已变更，需要重新发布。</Alert>}
            {applied.needs_index_rebuild && <Alert severity="warning">内容索引需要重建。</Alert>}
          </Stack>
        </Card>
      )}
    </Box>
  );
}
