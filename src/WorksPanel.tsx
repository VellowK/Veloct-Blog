import { useCallback, useEffect, useMemo, useState } from 'react';
import { open } from '@tauri-apps/plugin-dialog';
import {
  Alert,
  Box,
  Button,
  Chip,
  Collapse,
  Divider,
  Paper,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { Download, FolderOpen, Image as ImageIcon, Pencil, RefreshCw, Trash2, Upload } from 'lucide-react';
import { Feedback } from './components/Notifications';
import { ConfirmDialog } from './components/ActionDialogs';
import { Card, PageHeader, StateBlock } from './components/ui';
import {
  api,
  describeError,
  type WorkImportOutcomeView,
  type WorkImportPlanView,
  type WorkView,
} from './lib/api';
import {
  DEFAULT_SCREENSHOT_LIMIT,
  draftFromWork,
  draftIsDirty,
  formatBytes,
  importReadiness,
  metadataFromDraft,
  planKey,
  posterReadiness,
  servableReason,
  skippedNote,
  validateScreenshotChoice,
  validateWorkDraft,
  type WorkDraft,
} from './lib/workForm';

interface Props {
  enabled: boolean;
}

function posterUrl(work: WorkView): string | null {
  return work.screenshot_url;
}

export default function WorksPanel({ enabled }: Props) {
  const [works, setWorks] = useState<WorkView[]>([]);
  const [servable, setServable] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [sourcePath, setSourcePath] = useState('');
  const [sourceKind, setSourceKind] = useState<'zip' | 'folder'>('folder');
  const [importTitle, setImportTitle] = useState('');
  const [importAuthor, setImportAuthor] = useState('');
  const [plan, setPlan] = useState<{ key: string; value: WorkImportPlanView } | null>(null);
  const [lastImport, setLastImport] = useState<WorkImportOutcomeView | null>(null);

  const [editing, setEditing] = useState<{ id: string; draft: WorkDraft } | null>(null);
  const [saveReason, setSaveReason] = useState<string | null>(null);

  const [posterTarget, setPosterTarget] = useState<string | null>(null);
  const [posterPath, setPosterPath] = useState('');
  const [posterProblem, setPosterProblem] = useState<string | null>(null);
  const [posterLimit, setPosterLimit] = useState(DEFAULT_SCREENSHOT_LIMIT);
  const [posterChosen, setPosterChosen] = useState(false);
  const [pendingRemove, setPendingRemove] = useState<WorkView | null>(null);

  const reload = useCallback(async () => {
    if (!enabled) return;
    try {
      const list = await api.listWorks();
      setWorks(list.works);
      setServable(list.servable);
    } catch (caught) {
      setError(describeError(caught));
    }
  }, [enabled]);

  useEffect(() => {
    void reload();
  }, [reload]);

  useEffect(() => {
    if (!enabled) return;
    void (async () => {
      try {
        setPosterLimit(await api.workScreenshotLimit());
      } catch {
        setPosterLimit(DEFAULT_SCREENSHOT_LIMIT);
      }
    })();
  }, [enabled]);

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

  const currentPlanKey = useMemo(
    () => planKey({ path: sourcePath, kind: sourceKind, title: importTitle }),
    [sourcePath, sourceKind, importTitle],
  );
  const seenPlan = plan && plan.key === currentPlanKey ? plan.value : null;

  const inspect = useCallback(
    async (path: string, kind: 'zip' | 'folder') => {
      if (!importTitle.trim()) {
        setError('请先填写作品名称，预览需要一个标题来计算地址片段。');
        setPlan(null);
        return;
      }
      setBusy(true);
      setError(null);
      setNotice(null);
      try {
        const value = await api.planWorkImport({
          sourcePath: path,
          sourceKind: kind,
          title: importTitle.trim(),
          author: importAuthor.trim(),
        });
        setPlan({ key: planKey({ path, kind, title: importTitle }), value });
        if (!importAuthor.trim() && value.metadata.author) {
          setImportAuthor(value.metadata.author);
        }
      } catch (caught) {
        setPlan(null);
        setError(describeError(caught));
      } finally {
        setBusy(false);
      }
    },
    [importTitle, importAuthor],
  );

  const chooseSource = useCallback(
    async (kind: 'zip' | 'folder') => {
      setError(null);
      try {
        const chosen = await open(
          kind === 'folder'
            ? { directory: true, multiple: false, title: '选择作品文件夹' }
            : {
                directory: false,
                multiple: false,
                title: '选择作品 ZIP',
                filters: [{ name: 'ZIP', extensions: ['zip'] }],
              },
        );
        const path = typeof chosen === 'string' ? chosen : Array.isArray(chosen) ? chosen[0] : null;
        if (!path) return;
        const described = await api.describeWorkSource(path);
        setSourcePath(described.path);
        setSourceKind(described.kind);
        await inspect(described.path, described.kind);
      } catch (caught) {
        setError(describeError(caught));
      }
    },
    [inspect],
  );

  const readiness = importReadiness({
    sourcePath,
    title: importTitle,
    planned: seenPlan !== null,
    blockedReason: seenPlan?.blocked_reason ?? null,
    busy,
  });

  const doImport = () =>
    run(async () => {
      const outcome = await api.importWork({
        sourcePath,
        sourceKind,
        title: importTitle.trim(),
        author: importAuthor.trim(),
      });
      setLastImport(outcome);
      setPlan(null);
      setSourcePath('');
      setImportTitle('');
    }, '作品已导入。作品本体是真相源，会随 Git 一起提交；构建时进入 dist/works。');

  const beginEdit = (work: WorkView) => {
    setError(null);
    setNotice(null);
    setEditing({ id: work.metadata.id, draft: draftFromWork(work) });
  };

  const setDraftField = (key: keyof WorkDraft, value: string) => {
    setEditing((current) => (current ? { ...current, draft: { ...current.draft, [key]: value } } : current));
  };

  const currentWork = useMemo(
    () => (editing ? works.find((work) => work.metadata.id === editing.id) ?? null : null),
    [editing, works],
  );
  const dirty = editing && currentWork ? draftIsDirty(editing.draft, currentWork) : false;

  useEffect(() => {
    if (!editing || !currentWork) {
      setSaveReason(null);
      return;
    }
    let live = true;
    setSaveReason(null);
    const handle = window.setTimeout(() => {
      void validateWorkDraft(editing.draft, currentWork.metadata, api.validateWorkMetadata).then((reason) => {
        if (live) setSaveReason(reason);
      });
    }, 250);
    return () => {
      live = false;
      window.clearTimeout(handle);
    };
  }, [editing, currentWork]);

  const saveMetadata = () =>
    run(async () => {
      if (!editing) return;
      if (!currentWork) throw new Error('这个作品已经不在列表里了，请刷新后重试。');
      const reason = await validateWorkDraft(editing.draft, currentWork.metadata, api.validateWorkMetadata);
      if (reason) throw new Error(reason);
      await api.updateWork(editing.id, metadataFromDraft(editing.draft, currentWork.metadata));
      setEditing(null);
    }, '作品元数据已保存。稳定 ID 与导入来源不会被改动。');

  const choosePoster = useCallback(async () => {
    setError(null);
    setPosterProblem(null);
    try {
      const chosen = await open({
        directory: false,
        multiple: false,
        title: '选择封面截图',
        filters: [{ name: '图片', extensions: ['webp', 'png', 'jpg', 'jpeg'] }],
      });
      const path = typeof chosen === 'string' ? chosen : Array.isArray(chosen) ? chosen[0] : null;
      if (!path) return;
      setPosterPath(path);
      setPosterProblem(null);
      setPosterChosen(false);
    } catch (caught) {
      setError(describeError(caught));
    }
  }, []);

  const posterState = posterReadiness({
    screenshotPath: posterPath,
    hasFile: posterChosen,
    fileProblem: posterProblem,
  });

  const savePoster = () =>
    run(async () => {
      if (!posterTarget) return;
      if (posterPath.trim() === '') throw new Error('请先选择一个图片文件。');
      const problem = posterReadiness({
        screenshotPath: posterPath,
        hasFile: posterChosen,
        fileProblem: posterProblem,
      }).reason;
      if (problem) throw new Error(problem);
      await api.setWorkScreenshot(posterTarget, posterPath.trim());
      setPosterPath('');
      setPosterChosen(false);
      setPosterTarget(null);
    }, '封面截图已保存到作品的 preview/ 目录，构建时会输出到 /work-previews/<地址>/screenshot.webp。');

  const checkPosterFile = useCallback(
    (name: string, bytes: number) => {
      setPosterChosen(true);
      setPosterProblem(validateScreenshotChoice({ fileName: name, bytes, limit: posterLimit }));
    },
    [posterLimit],
  );

  const doExport = (work: WorkView) =>
    run(async () => {
      const chosen = await open({ directory: true, multiple: false, title: '选择导出目录' });
      const directory = typeof chosen === 'string' ? chosen : Array.isArray(chosen) ? chosen[0] : null;
      if (!directory) return;
      const separator = directory.includes('\\') ? '\\' : '/';
      const destination = `${directory}${directory.endsWith(separator) ? '' : separator}${work.metadata.slug}.zip`;
      const written = await api.exportWork(work.metadata.id, destination);
      setNotice(`已导出 ${written} 个文件到 ${destination}，导出包可重新导入。`);
    }, '导出完成。');

  const doRemove = (work: WorkView) =>
    run(async () => {
      await api.removeWork(work.metadata.id);
      setPendingRemove(null);
      if (editing?.id === work.metadata.id) setEditing(null);
    }, '作品已删除。作品本体属于 Git，请提交这次删除。');

  if (!enabled) {
    return <StateBlock tone="empty" title="未打开项目" description="打开一个项目后可以管理作品。" />;
  }

  return (
    <Box>
      <PageHeader
        title="作品管理"
        description={`收集与展示你的作品。共 ${works.length} 个，其中 ${servable} 个会进入构建。`}
        actions={
          <Button size="small" variant="outlined" startIcon={<RefreshCw size={15} />} onClick={() => void reload()} disabled={busy}>
            刷新
          </Button>
        }
      />

      <Feedback message={error} tone="error" />
      <Feedback message={notice} tone="success" />

      <Card title="导入作品" description="从文件夹或 ZIP 导入。先预览待导入的内容，再确认写入。">
        <Stack spacing={2}>
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 1.75 }}>
            <TextField
              label="作品名称"
              placeholder="Demo Counter"
              value={importTitle}
              slotProps={{ htmlInput: { spellCheck: false } }}
              onChange={(event) => {
                setImportTitle(event.target.value);
                setPlan(null);
              }}
            />
            <TextField
              label="作者"
              placeholder="留空则使用项目默认作者"
              value={importAuthor}
              slotProps={{ htmlInput: { spellCheck: false } }}
              onChange={(event) => setImportAuthor(event.target.value)}
            />
          </Box>

          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.25} sx={{ alignItems: { xs: 'stretch', sm: 'center' } }}>
            <TextField
              label={`来源路径（${sourceKind === 'zip' ? 'ZIP 文件' : '文件夹'}）`}
              placeholder="D:/作品/demo-counter"
              value={sourcePath}
              slotProps={{ htmlInput: { spellCheck: false } }}
              onChange={(event) => {
                setSourcePath(event.target.value);
                setPlan(null);
              }}
            />
            <Button variant="outlined" startIcon={<FolderOpen size={15} />} onClick={() => void chooseSource('folder')} disabled={busy} sx={{ flexShrink: 0 }}>
              选文件夹
            </Button>
            <Button variant="outlined" startIcon={<Upload size={15} />} onClick={() => void chooseSource('zip')} disabled={busy} sx={{ flexShrink: 0 }}>
              选 ZIP
            </Button>
            <Button
              variant="outlined"
              onClick={() => void inspect(sourcePath.trim(), sourceKind)}
              disabled={busy || sourcePath.trim() === '' || importTitle.trim() === ''}
              sx={{ flexShrink: 0 }}
            >
              预览导入
            </Button>
          </Stack>

          {seenPlan && (
            <Paper variant="outlined" sx={(theme) => ({ p: 2, borderRadius: 3, bgcolor: theme.md3.surfaceContainerLow })}>
              <Stack spacing={1}>
                <Typography variant="body2">
                  将导入 <strong>{seenPlan.title}</strong>，地址片段 <code>{seenPlan.slug}</code>，入口{' '}
                  <code>{seenPlan.entry}</code>，{seenPlan.file_count} 个文件，共 {formatBytes(seenPlan.total_bytes)}。
                </Typography>
                {seenPlan.stripped_prefix && (
                  <Typography variant="caption" color="text.secondary">
                    已识别并会剥离外层目录 <code>{seenPlan.stripped_prefix}</code>，让作品本体在根路径提供。
                  </Typography>
                )}
                {skippedNote(seenPlan.skipped_directories) && (
                  <Typography variant="caption" color="text.secondary">
                    {skippedNote(seenPlan.skipped_directories)}
                  </Typography>
                )}
                {seenPlan.unused_images.length > 0 && (
                  <Typography variant="caption" color="text.secondary">
                    这些图片不会被当作封面截图：{seenPlan.unused_images.join(', ')}。导入后可用「设置封面」保存为 preview/screenshot.webp。
                  </Typography>
                )}
                {seenPlan.warning && <Alert severity="warning">{seenPlan.warning.message}</Alert>}
                {seenPlan.blocked_reason && <Alert severity="error">{seenPlan.blocked_reason}</Alert>}
              </Stack>
            </Paper>
          )}

          {readiness.reason && (
            <Typography variant="caption" color="text.secondary">
              {readiness.reason}
            </Typography>
          )}

          <Box>
            <Button variant="contained" onClick={() => void doImport()} disabled={!readiness.ready}>
              导入作品
            </Button>
          </Box>

          {lastImport && (
            <Alert severity="success">
              已导入 <strong>{lastImport.work.metadata.title}</strong>（{lastImport.files_written} 个文件，
              {formatBytes(lastImport.total_bytes)}）到 <code>{lastImport.directory}</code>。
              {lastImport.warning ? ` ${lastImport.warning.message}` : ''}
            </Alert>
          )}
        </Stack>
      </Card>

      <Card title="作品列表" description="管理作品信息、封面与发布状态。">
        {works.length === 0 ? (
          <StateBlock tone="empty" title="还没有导入作品" description="从文件夹或 ZIP 导入第一个作品，预览后再确认。" />
        ) : (
          <Stack spacing={2}>
            {works.map((work) => {
              const blocked = servableReason(work);
              const poster = posterUrl(work);
              return (
                <Paper
                  key={work.metadata.id}
                  data-work={work.metadata.id}
                  variant="outlined"
                  sx={(theme) => ({ p: 2, borderRadius: 3, bgcolor: theme.md3.surfaceContainerLow })}
                >
                  <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} sx={{ alignItems: { xs: 'stretch', md: 'flex-start' } }}>
                    <Box
                      sx={(theme) => ({
                        width: { xs: '100%', md: 168 },
                        height: 108,
                        borderRadius: 2.5,
                        overflow: 'hidden',
                        flexShrink: 0,
                        bgcolor: theme.md3.surfaceContainerLowest,
                        border: `1px solid ${theme.md3.outlineVariant}`,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      })}
                    >
                      {poster ? (
                        <Box
                          component="img"
                          src={poster}
                          alt={`${work.metadata.title} 截图`}
                          loading="lazy"
                          sx={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                        />
                      ) : (
                        <Typography variant="caption" color="text.secondary">
                          暂无截图
                        </Typography>
                      )}
                    </Box>

                    <Stack spacing={0.75} sx={{ flex: 1, minWidth: 0 }}>
                      <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: "center", flexWrap: "wrap" }}>
                        <Typography variant="subtitle1">{work.metadata.title}</Typography>
                        <Chip size="small" variant="outlined" label={work.metadata.slug} sx={{ fontFamily: 'monospace' }} />
                      </Stack>
                      <Typography variant="caption" color="text.secondary">
                        {work.metadata.author || '（未填写作者）'} · {work.file_count} 个文件 ·{' '}
                        {formatBytes(work.metadata.size_bytes)} · 入口 <code>{work.metadata.entry}</code>
                      </Typography>
                      {work.metadata.completed_at && (
                        <Typography variant="caption" color="text.secondary">
                          完成于 {work.metadata.completed_at}
                        </Typography>
                      )}
                      {work.metadata.tags.length > 0 && (
                        <Stack direction="row" spacing={0.5} useFlexGap sx={{ flexWrap: "wrap" }}>
                          {work.metadata.tags.map((tag) => (
                            <Chip key={tag} size="small" variant="outlined" label={`#${tag}`} sx={{ height: 22 }} />
                          ))}
                        </Stack>
                      )}
                      {blocked && <Alert severity="warning" sx={{ py: 0.25 }}>{blocked}</Alert>}
                      {work.screenshot_drift && (
                        <Alert severity="warning" sx={{ py: 0.25 }}>
                          封面文件存在，但 work.json 指向的路径不是 preview/screenshot.webp，构建只会输出该固定路径。
                        </Alert>
                      )}
                    </Stack>

                    <Stack direction="row" spacing={0.75} useFlexGap sx={{ flexShrink: 0, flexWrap: "wrap" }}>
                      <Button size="small" variant="outlined" startIcon={<Pencil size={14} />} onClick={() => beginEdit(work)} disabled={busy}>
                        编辑
                      </Button>
                      <Button
                        size="small"
                        variant="outlined"
                        startIcon={<ImageIcon size={14} />}
                        onClick={() => {
                          setPosterTarget(work.metadata.id);
                          setPosterPath('');
                          setPosterChosen(false);
                          setPosterProblem(null);
                        }}
                        disabled={busy}
                      >
                        封面
                      </Button>
                      <Button size="small" variant="outlined" startIcon={<Download size={14} />} onClick={() => void doExport(work)} disabled={busy}>
                        导出
                      </Button>
                      <Button size="small" variant="outlined" color="error" startIcon={<Trash2 size={14} />} onClick={() => setPendingRemove(work)} disabled={busy}>
                        删除
                      </Button>
                    </Stack>
                  </Stack>

                  <Collapse in={posterTarget === work.metadata.id}>
                    <Divider sx={{ my: 2 }} />
                    <Stack spacing={1.5}>
                      <Typography variant="body2" color="text.secondary">
                        选择一个图片文件作为封面截图，将复制到 <code>preview/screenshot.webp</code>（上限{' '}
                        {formatBytes(posterLimit)}，支持 webp / png / jpg）。
                      </Typography>
                      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.25}>
                        <TextField
                          label="图片路径"
                          placeholder="D:/截图/screenshot.webp"
                          value={posterPath}
                          slotProps={{ htmlInput: { spellCheck: false } }}
                          onChange={(event) => {
                            setPosterPath(event.target.value);
                            setPosterProblem(null);
                          }}
                        />
                        <Button variant="outlined" onClick={() => void choosePoster()} disabled={busy} sx={{ flexShrink: 0 }}>
                          选择图片…
                        </Button>
                      </Stack>
                      <input
                        type="file"
                        accept=".webp,.png,.jpg,.jpeg"
                        onChange={(event) => {
                          const file = event.target.files?.[0];
                          if (file) checkPosterFile(file.name, file.size);
                        }}
                      />
                      {posterProblem && <Alert severity="warning">{posterProblem}</Alert>}
                      {posterState.reason && (
                        <Typography variant="caption" color="text.secondary">
                          {posterState.reason}
                        </Typography>
                      )}
                      <Stack direction="row" spacing={1}>
                        <Button size="small" variant="contained" onClick={() => void savePoster()} disabled={busy || posterPath.trim() === ''}>
                          保存封面
                        </Button>
                        <Button
                          size="small"
                          variant="text"
                          onClick={() => {
                            setPosterTarget(null);
                            setPosterPath('');
                            setPosterChosen(false);
                            setPosterProblem(null);
                          }}
                          disabled={busy}
                        >
                          取消
                        </Button>
                      </Stack>
                    </Stack>
                  </Collapse>

                  <Collapse in={editing?.id === work.metadata.id}>
                    {editing?.id === work.metadata.id && (
                      <>
                        <Divider sx={{ my: 2 }} />
                        <Stack spacing={1.75}>
                          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(3, 1fr)' }, gap: 1.5 }}>
                            <TextField label="名称" value={editing.draft.title} onChange={(e) => setDraftField('title', e.target.value)} />
                            <TextField label="作者" value={editing.draft.author} onChange={(e) => setDraftField('author', e.target.value)} />
                            <TextField label="地址片段" value={editing.draft.slug} slotProps={{ htmlInput: { spellCheck: false } }} onChange={(e) => setDraftField('slug', e.target.value)} />
                          </Box>
                          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '2fr 1fr' }, gap: 1.5 }}>
                            <TextField label="简介" value={editing.draft.summary} onChange={(e) => setDraftField('summary', e.target.value)} />
                            <TextField label="入口文件" value={editing.draft.entry} slotProps={{ htmlInput: { spellCheck: false } }} onChange={(e) => setDraftField('entry', e.target.value)} />
                          </Box>
                          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 1.5 }}>
                            <TextField label="完成时间（RFC 3339）" placeholder="2026-02-14T00:00:00Z" value={editing.draft.completedAt} slotProps={{ htmlInput: { spellCheck: false } }} onChange={(e) => setDraftField('completedAt', e.target.value)} />
                            <TextField label="封面路径（作品目录内）" placeholder="preview/cover.webp" value={editing.draft.cover} slotProps={{ htmlInput: { spellCheck: false } }} onChange={(e) => setDraftField('cover', e.target.value)} />
                          </Box>
                          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 1.5 }}>
                            <TextField label="标签（每行一个）" multiline minRows={2} value={editing.draft.tags} onChange={(e) => setDraftField('tags', e.target.value)} />
                            <TextField label="备注" multiline minRows={2} value={editing.draft.notes} onChange={(e) => setDraftField('notes', e.target.value)} />
                          </Box>
                          <Typography variant="caption" color="text.secondary">
                            稳定 ID <code>{work.metadata.id}</code> 与导入来源不会被修改。
                          </Typography>
                          {saveReason && <Alert severity="warning">{saveReason}</Alert>}
                          <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
                            <Button size="small" variant="contained" onClick={() => void saveMetadata()} disabled={busy || saveReason !== null || !dirty}>
                              保存元数据
                            </Button>
                            <Button size="small" variant="text" onClick={() => setEditing(null)} disabled={busy}>
                              取消
                            </Button>
                            {!dirty && (
                              <Typography variant="caption" color="text.secondary">
                                没有改动。
                              </Typography>
                            )}
                          </Stack>
                        </Stack>
                      </>
                    )}
                  </Collapse>
                </Paper>
              );
            })}
          </Stack>
        )}
      </Card>

      <ConfirmDialog
        open={pendingRemove !== null}
        title="确认删除作品本体"
        description={`确定要永久删除作品「${pendingRemove?.metadata.title ?? ''}」吗？作品本体属于 Git，删除后请提交此次改动。`}
        confirmLabel="确认删除"
        danger
        onCancel={() => setPendingRemove(null)}
        onConfirm={() => {
          if (pendingRemove) void doRemove(pendingRemove);
        }}
      />
    </Box>
  );
}
