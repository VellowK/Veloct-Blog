import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  IconButton,
  MenuItem,
  Paper,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import { ArrowDown, ArrowUp, ChevronDown, RefreshCw, Settings, Trash2, Upload } from 'lucide-react';
import { attachmentIssueCount, isImageAttachment, moveSyncTarget, syncUploadControl } from './lib/attachmentSync';
import type { AttachmentSyncSettings, AttachmentMessages } from './lib/api';
import {
  api,
  describeError,
  type AddAttachmentView,
  type AttachmentOrphans,
  type AttachmentView,
  type ObjectView,
  type StorageKindView,
  type StorageTargetView,
  type UploadEligibility,
} from './lib/api';
import {
  buildSaveRequest,
  changeKind,
  deletionWarning,
  draftFromTarget,
  eligibilityFallback,
  emptyDraft,
  fieldsForKind,
  hiddenFieldsNote,
  kindGapSummary,
  kindNotice,
  normaliseKind,
  remoteCleanup,
  storageKindOptions,
  validateDraft,
  type StorageFieldKey,
  type StorageTargetDraft,
} from './lib/storageTargetForm';
import { Card, PageHeader, StateBlock } from './components/ui';
import { ConfirmDialog } from './components/ActionDialogs';
import S3ConfigFields from './S3ConfigFields';
import { s3Defaults, uploadTargets, storageThumbnail } from './lib/s3Form';
import AttachmentFilePicker, { fileAsDataUrl, type PendingFile } from './AttachmentFilePicker';

const AXES: Array<{ key: keyof AttachmentView; label: string; values: Record<string, string> }> = [
  {
    key: 'upload_status',
    label: '上传',
    values: { PENDING: '未上传', UPLOADING: '上传中', SUCCEEDED: '已上传', FAILED: '上传失败' },
  },
  {
    key: 'reference_status',
    label: '引用',
    values: { NOT_APPLIED: '未被引用', APPLYING: '写入中', APPLIED: '已被引用', FAILED: '引用失败' },
  },
  {
    key: 'cache_status',
    label: '缓存',
    values: { PRESENT: '已缓存', CLEANED: '已清理' },
  },
];

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function AttachmentPanel({
  enabled,
  onInsertMarkdown,
  mode = 'manage',
  onOpenSettings,
}: {
  enabled: boolean;
  mode?: 'manage' | 'settings';
  onOpenSettings?: () => void;
  onInsertMarkdown?: (markdown: string) => void;
}) {
  const live = useRef(false);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);

  const [attachments, setAttachments] = useState<AttachmentView[]>([]);
  const [orphans, setOrphans] = useState<AttachmentOrphans | null>(null);
  const [targets, setTargets] = useState<StorageTargetView[]>([]);
  const [kindReport, setKindReport] = useState<StorageKindView[] | null>(null);
  const [objects, setObjects] = useState<ObjectView[]>([]);
  const [syncSettings, setSyncSettings] = useState<AttachmentSyncSettings>({ target_ids: [] });
  const [messages, setMessages] = useState<AttachmentMessages>({ upload_errors: [], health_errors: [], checked_at: null });
  const [uploadTarget, setUploadTarget] = useState('');
  const [cacheDirectory, setCacheDirectory] = useState<string>('');
  const [pendingFiles, setPendingFiles] = useState<PendingFile[]>([]);
  const [fileReading, setFileReading] = useState(false);
  const [target, setTarget] = useState('local');
  const [namespace, setNamespace] = useState('default');
  const [lastAdd, setLastAdd] = useState<AddAttachmentView | null>(null);
  const [busy, setBusy] = useState(false);
  const [pendingConfirm, setPendingConfirm] = useState<{
    title: string;
    description: string;
    danger?: boolean;
    onConfirm: () => void;
  } | null>(null);
  const [reading, setReading] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [eligibility, setEligibility] = useState<Record<string, UploadEligibility>>({});
  const [draft, setDraft] = useState<StorageTargetDraft>(() => emptyDraft());
  const [editingId, setEditingId] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saveReason, setSaveReason] = useState<string | null>(null);
  const [hiddenFilled, setHiddenFilled] = useState<StorageFieldKey[]>([]);

  const reload = useCallback(async () => {
    if (!enabled) return;
    setReading(true);
    try {
      const [list, found, directory, storage, remote, sync, report] = await Promise.all([
        api.listAttachments(),
        api.attachmentOrphans(),
        api.attachmentCacheDirectory(),
        api.storageTargets(),
        api.attachmentObjects(),
        api.attachmentSyncSettings(),
        api.attachmentMessages(),
      ]);
      setAttachments(list);
      setOrphans(found);
      setCacheDirectory(directory);
      setTargets(storage);
      setObjects(remote);
      setSyncSettings(sync);
      setMessages(report);
      setUploadTarget((current) =>
        uploadTargets(storage).some((t) => t.id === current && t.implemented)
          ? current
          : uploadTargets(storage).find((candidate) => candidate.implemented)?.id || '',
      );

      try {
        setKindReport(await api.storageKinds());
      } catch {
        setKindReport(null);
      }

      const reasons = await Promise.all(
        list.map(async (attachment) => {
          try {
            return [attachment.id, await api.uploadEligibility(attachment.id)] as const;
          } catch {
            return [attachment.id, eligibilityFallback(attachment.upload_status)] as const;
          }
        }),
      );
      setEligibility(Object.fromEntries(reasons));
      setLoaded(true);
      setError(null);
    } catch (caught) {
      setError(describeError(caught));
    } finally {
      setReading(false);
    }
  }, [enabled]);

  useEffect(() => {
    void reload();
    const refreshMessages = () => {
      void api.attachmentMessages().then(setMessages).catch(() => undefined);
    };
    window.addEventListener('veloct-attachment-messages', refreshMessages);
    return () => window.removeEventListener('veloct-attachment-messages', refreshMessages);
  }, [reload]);

  const run = useCallback(
    async (action: () => Promise<void>, done: string) => {
      setBusy(true);
      setError(null);
      setNotice(null);
      try {
        await action();
        await reload();
        window.dispatchEvent(new Event('veloct-attachment-messages'));
        setNotice(done);
      } catch (caught) {
        setError(describeError(caught));
      } finally {
        setBusy(false);
      }
    },
    [reload],
  );

  const add = () =>
    run(async () => {
      if (!pendingFiles.length) throw new Error('请先选择文件并确认预览。');
      const options = { storageTargetId: target || 'local', namespace: namespace.trim() || 'default' };
      for (const file of pendingFiles) {
        const dataBase64 = file.file ? (await fileAsDataUrl(file.file)).split(',')[1]! : null;
        if (!live.current) return;
        const result = file.path
          ? await api.addAttachment({ ...options, sourcePath: file.path })
          : await api.addAttachmentBytes({ ...options, name: file.name, dataBase64: dataBase64! });
        setLastAdd(result);
        setPendingFiles((current) => current.filter((candidate) => candidate.id !== file.id));
      }
    }, '已加入附件池。添加不会修改任何文章，请自己决定何时插入 Markdown。');

  const syncIndex = () =>
    run(async () => {
      await api.syncAttachmentIndex();
    }, '附件索引已同步。');

  const kindOptions = useMemo(() => storageKindOptions(targets, kindReport), [targets, kindReport]);
  const chosenKind = kindOptions.find((option) => option.kind === normaliseKind(draft.kind));
  const noticeForKind = kindNotice(chosenKind);
  const gapSummary = kindGapSummary(kindOptions);
  const formFields = fieldsForKind(draft.kind);
  const hiddenNote = hiddenFieldsNote(hiddenFilled, draft.kind);

  useEffect(() => {
    let active = true;
    setSaveReason(null);
    const handle = window.setTimeout(() => {
      void validateDraft(draft, api.validateStorageTarget).then((reason) => {
        if (active) setSaveReason(reason);
      });
    }, 250);
    return () => {
      active = false;
      window.clearTimeout(handle);
    };
  }, [draft]);

  const setField = (key: StorageFieldKey, value: string) => {
    setDirty(true);
    setDraft((current) => ({ ...current, [key]: value }));
  };

  const startEdit = (view: StorageTargetView) => {
    setDraft(draftFromTarget(view));
    setEditingId(view.id);
    setDirty(false);
    setHiddenFilled([]);
  };

  const cancelEdit = () => {
    setDraft(emptyDraft());
    setEditingId(null);
    setDirty(false);
    setHiddenFilled([]);
  };

  const saveTarget = () =>
    run(async () => {
      const reason = await validateDraft(draft, api.validateStorageTarget);
      if (reason) throw new Error(reason);
      await api.saveStorageTarget(buildSaveRequest(draft));
      setDraft(emptyDraft());
      setEditingId(null);
      setDirty(false);
      setHiddenFilled([]);
    }, '存储目标已保存。留空的凭据字段保持原值，新的凭据仅写入操作系统凭据库。');

  const removeTarget = (id: string) =>
    run(async () => {
      await api.deleteStorageTarget(id);
      if (editingId === id) cancelEdit();
    }, '存储目标已删除，凭据也已从操作系统凭据库移除；远程已上传文件不会被自动删除。');

  if (!enabled) {
    return (
      <Box>
        <PageHeader
          level={mode === 'settings' ? 2 : 1}
          title={mode === 'settings' ? '附件存储设置' : '附件管理'}
          description="附件池、存储目标与远程对象。加入附件只写入缓存池，不会改动任何文章。"
        />
        <StateBlock
          tone="empty"
          title="还没有打开项目"
          description="打开一个项目之后才能管理附件：缓存池、存储目标和远程对象记录都写在这个项目里。"
        />
      </Box>
    );
  }

  return (
    <Box>
      <PageHeader
        level={mode === 'settings' ? 2 : 1}
        title={mode === 'settings' ? '附件存储设置' : '附件管理'}
        description={
          mode === 'settings'
            ? '管理附件存储目标和系统凭据。'
            : '集中管理已添加的图片与文件。上传不改动文章；备份失效只提示，不自动切换。'
        }
        actions={
          <>
            {mode === 'manage' && onOpenSettings && (
              <Button size="small" variant="outlined" startIcon={<Settings size={15} />} onClick={onOpenSettings}>
                存储设置
              </Button>
            )}
            <Button size="small" variant="outlined" startIcon={<RefreshCw size={15} />} onClick={() => void reload()} disabled={busy || reading}>
              刷新
            </Button>
            {mode === 'manage' && (
              <Button size="small" variant="contained" onClick={() => void syncIndex()} disabled={busy || reading}>
                同步索引
              </Button>
            )}
            {mode === 'manage' && (
              <Button
                size="small"
                variant="outlined"
                disabled={busy || reading}
                onClick={() =>
                  void run(async () => {
                    setMessages(await api.checkAttachmentImages());
                  }, '图片检测完成，未切换任何地址。')
                }
              >
                检测图片
              </Button>
            )}
          </>
        }
      />

      {!loaded && !error && (
        <StateBlock tone="loading" title="正在读取附件池…" description="附件、存储目标与远程对象三份列表会一起读取。" />
      )}

      {!loaded && error && (
        <StateBlock
          tone="error"
          title="读取附件池失败"
          description={error}
          actions={
            <Button size="small" variant="outlined" onClick={() => void reload()} disabled={reading}>
              重试
            </Button>
          }
          onDismiss={() => setError(null)}
        />
      )}

      {loaded && (
        <>
          {error && (
            <StateBlock
              tone="error"
              title="操作没有完成"
              description={error}
              actions={
                <Button size="small" variant="outlined" onClick={() => void reload()} disabled={reading}>
                  重试读取
                </Button>
              }
              onDismiss={() => setError(null)}
            />
          )}
          {notice && <StateBlock tone="success" title="已完成" description={notice} onDismiss={() => setNotice(null)} />}

          {mode === 'manage' && (
            <>
              {attachmentIssueCount(messages) > 0 && (
                <Card
                  title={`附件消息 (${attachmentIssueCount(messages)})`}
                  description="图片失效、连接检测失败或备份上传失败会在这里提示，不会自动替换主地址。"
                >
                  <Stack spacing={1} role="alert">
                    {[...messages.health_errors, ...messages.upload_errors].map((message, index) => (
                      <Alert key={`${message.attachment_id}-${message.target_id}-${index}`} severity="warning">
                        <strong>{attachments.find((a) => a.id === message.attachment_id)?.original_name ?? message.attachment_id}</strong>{' '}
                        · {targets.find((t) => t.id === message.target_id)?.name ?? message.target_id}: {message.message}
                      </Alert>
                    ))}
                  </Stack>
                </Card>
              )}

              <Card
                title="上传目标"
                description={
                  syncSettings.target_ids.length
                    ? '图片按设置中的排序同步上传；此处的单目标用于其他文件。已有主地址不随排序或检测结果改变。'
                    : '未启用多图床同步，上传到下方选择的目标。多图床和存储目标在设置中管理。'
                }
              >
                <Stack spacing={2}>
                  <TextField
                    select
                    label="上传到"
                    helperText="每个附件的「上传」按钮都写进这个目标。没有适配器的目标不可选。"
                    value={uploadTarget}
                    onChange={(event) => setUploadTarget(event.target.value)}
                    sx={{ maxWidth: 420 }}
                  >
                    <MenuItem value="">（选择目标）</MenuItem>
                    {uploadTargets(targets).map((view) => (
                      <MenuItem key={view.id} value={view.id} disabled={!view.implemented}>
                        {view.name}
                        {view.implemented ? '' : '（无适配器）'}
                      </MenuItem>
                    ))}
                  </TextField>

                  {objects.length > 0 && (
                    <Accordion>
                      <AccordionSummary expandIcon={<ChevronDown size={16} />}>
                        <Typography variant="subtitle2">已上传 {objects.length} 个远程对象</Typography>
                      </AccordionSummary>
                      <AccordionDetails>
                        <Stack spacing={0.75}>
                          {objects.map((object) => (
                            <Typography key={object.dedup_key} variant="caption" sx={{ wordBreak: 'break-all' }}>
                              <code>{object.key}</code> — {object.url}（目标：{object.storage_target_id}）
                            </Typography>
                          ))}
                        </Stack>
                      </AccordionDetails>
                    </Accordion>
                  )}
                </Stack>
              </Card>

              <Card title="添加文件" description="把本地文件复制进缓存池。这一步不会修改任何文章。">
                <Stack spacing={2}>
                  <AttachmentFilePicker
                    files={pendingFiles}
                    onChange={setPendingFiles}
                    disabled={busy}
                    onReadingChange={setFileReading}
                  />
                  <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 1.75 }}>
                    <TextField
                      select
                      label="存储目标"
                      helperText="只加入本地缓存，不会立即上传。"
                      value={target}
                      disabled={busy}
                      onChange={(event) => setTarget(event.target.value)}
                    >
                      <MenuItem value="local">仅本地缓存</MenuItem>
                      {uploadTargets(targets)
                        .filter((view) => view.id !== 'local')
                        .map((view) => (
                          <MenuItem key={view.id} value={view.id} disabled={!view.implemented}>
                            {view.name}
                            {view.implemented ? '' : '（无适配器）'}
                          </MenuItem>
                        ))}
                    </TextField>
                    <TextField
                      label="命名空间"
                      helperText="同一个目标下再分一层；留空按 default 处理。"
                      value={namespace}
                      onChange={(event) => setNamespace(event.target.value)}
                    />
                  </Box>

                  <Box>
                    <Button
                      variant="contained"
                      onClick={() => void add()}
                      disabled={busy || fileReading || pendingFiles.length === 0}
                    >
                      加入附件池
                    </Button>
                  </Box>

                  {lastAdd && (
                    <Alert
                      severity="success"
                      action={
                        onInsertMarkdown ? (
                          <Button size="small" color="inherit" onClick={() => onInsertMarkdown(lastAdd.markdown)}>
                            插入到文章
                          </Button>
                        ) : undefined
                      }
                    >
                      <strong>{lastAdd.outcome === 'reused' ? '相同内容已存在，复用了原记录：' : '已添加：'}</strong>
                      <code>{lastAdd.markdown}</code>
                    </Alert>
                  )}

                  <Typography variant="caption" color="text.secondary">
                    缓存目录：<code>{cacheDirectory || '（未知）'}</code>
                  </Typography>
                </Stack>
              </Card>

              <Card
                title={`附件池 (${attachments.length})`}
                description="上传状态、文章引用与本地缓存相互独立，便于分别查看与排查。"
              >
                {attachments.length === 0 ? (
                  <StateBlock
                    tone="empty"
                    title="还没有附件"
                    description="在上面的文件框中选择、拖拽或粘贴文件，确认预览后加入附件池；需要时再单独上传。"
                  />
                ) : (
                  <Stack spacing={1.75}>
                    {attachments.map((attachment) => {
                      const control = syncUploadControl(
                        attachment,
                        syncSettings,
                        uploadTarget,
                        eligibility[attachment.id] ?? null,
                      );
                      const issues = [...messages.upload_errors, ...messages.health_errors].filter(
                        (m) => m.attachment_id === attachment.id,
                      );
                      const replicas = objects.filter((o) => o.content_hash === attachment.content_hash);
                      const cleanup = remoteCleanup(attachment, objects, targets);

                      return (
                        <Paper
                          key={attachment.id}
                          variant="outlined"
                          sx={(theme) => ({
                            p: 2,
                            borderRadius: 3,
                            bgcolor: theme.md3.surfaceContainerLow,
                            borderColor: attachment.last_error ? theme.md3.error : theme.md3.outlineVariant,
                          })}
                        >
                          <Stack spacing={1.5}>
                            <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} sx={{ justifyContent: "space-between", alignItems: { xs: 'stretch', md: 'flex-start' } }}>
                              <Stack direction="row" spacing={1.5} sx={{ minWidth: 0, flex: 1 }}>
                                {isImageAttachment(attachment.original_name) && attachment.remote_url && (
                                  <Box
                                    component="img"
                                    src={
                                      storageThumbnail(
                                        attachment.remote_url,
                                        targets.find((t) => t.id === attachment.storage_target_id),
                                      ) ?? attachment.remote_url
                                    }
                                    alt={attachment.original_name}
                                    loading="lazy"
                                    referrerPolicy="no-referrer"
                                    onError={() => {
                                      setMessages((current) => ({
                                        ...current,
                                        health_errors: current.health_errors.some(
                                          (m) => m.attachment_id === attachment.id && m.url === attachment.remote_url,
                                        )
                                          ? current.health_errors
                                          : [
                                              ...current.health_errors,
                                              {
                                                attachment_id: attachment.id,
                                                target_id: attachment.storage_target_id,
                                                url: attachment.remote_url,
                                                message: '图片/缩略图加载失败，请运行检测确认；原始链接未改写，未切换备份。',
                                              },
                                            ],
                                      }));
                                    }}
                                    sx={{ width: 72, height: 72, objectFit: 'cover', borderRadius: 2, flexShrink: 0 }}
                                  />
                                )}
                                <Box sx={{ minWidth: 0, flex: 1 }}>
                                  <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: "center", flexWrap: "wrap" }}>
                                    <Typography variant="subtitle1" noWrap title={attachment.id}>
                                      {attachment.original_name}
                                    </Typography>
                                    {issues.length > 0 && (
                                      <Chip size="small" color="error" label={`${issues.length} 条告警`} sx={{ height: 22 }} />
                                    )}
                                  </Stack>
                                  <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.25 }}>
                                    {formatBytes(attachment.size_bytes)} · 目标 <code>{attachment.storage_target_id}</code> · 命名空间{' '}
                                    <code>{attachment.storage_namespace}</code>
                                  </Typography>
                                  <Stack direction="row" spacing={0.75} useFlexGap sx={{ mt: 1, flexWrap: "wrap" }}>
                                    {AXES.map((axis) => {
                                      const value = String(attachment[axis.key]);
                                      const color =
                                        value === 'SUCCEEDED' || value === 'APPLIED' || value === 'PRESENT'
                                          ? 'success'
                                          : value === 'FAILED'
                                            ? 'error'
                                            : 'default';
                                      return (
                                        <Chip
                                          key={axis.key}
                                          size="small"
                                          color={color}
                                          variant="outlined"
                                          label={`${axis.label}: ${axis.values[value] ?? value}`}
                                          sx={{ height: 22 }}
                                        />
                                      );
                                    })}
                                    <Chip
                                      size="small"
                                      color={attachment.reference_count > 0 ? 'success' : 'default'}
                                      variant="outlined"
                                      label={`被 ${attachment.reference_count} 篇引用`}
                                      sx={{ height: 22 }}
                                    />
                                  </Stack>
                                </Box>
                              </Stack>

                              <Stack direction="row" spacing={0.75} useFlexGap sx={{ flexShrink: 0, flexWrap: "wrap" }}>
                                <Tooltip title={control.reason ?? '上传到这个目标'}>
                                  <span>
                                    <Button
                                      size="small"
                                      variant="contained"
                                      startIcon={<Upload size={14} />}
                                      disabled={busy || control.disabled}
                                      onClick={() =>
                                        void run(async () => {
                                          const results = await api.syncUploadAttachment(attachment.id, uploadTarget);
                                          const failures = results.filter((r) => r.error);
                                          if (failures.length) {
                                            await reload();
                                            window.dispatchEvent(new Event('veloct-attachment-messages'));
                                            throw new Error(
                                              `${results.length - failures.length}/${results.length} 个目标成功。${failures.map((r) => `${r.target_id}: ${r.error}`).join('；')}。可重试同步，已成功对象会复用，主地址不会切换。`,
                                            );
                                          }
                                        }, '上传完成。已有主地址保持不变，其他副本仅作备份；文章内容未改动。')
                                      }
                                    >
                                      {isImageAttachment(attachment.original_name) && syncSettings.target_ids.length > 0
                                        ? '同步 / 重试'
                                        : '上传'}
                                    </Button>
                                  </span>
                                </Tooltip>
                                <Button
                                  size="small"
                                  variant="outlined"
                                  disabled={busy}
                                  onClick={() =>
                                    void api
                                      .attachmentMarkdown(attachment.id)
                                      .then((markdown) => {
                                        if (onInsertMarkdown) onInsertMarkdown(markdown);
                                        else void navigator.clipboard?.writeText(markdown);
                                        setNotice('Markdown 已就绪。');
                                      })
                                      .catch((caught: unknown) => setError(describeError(caught)))
                                  }
                                >
                                  取 Markdown
                                </Button>
                                <Button
                                  size="small"
                                  variant="outlined"
                                  disabled={busy}
                                  onClick={() => {
                                    const doRemove = () =>
                                      void run(async () => {
                                        await api.removeAttachment(attachment.id);
                                      }, '附件已删除，本地缓存一并移除；远程对象未被删除。');
                                    if (attachment.reference_count > 0) {
                                      setPendingConfirm({
                                        title: '确认删除被引用附件',
                                        description: `这个附件被 ${attachment.reference_count} 篇文章引用，删除后这些引用会失效。确定继续吗？`,
                                        danger: true,
                                        onConfirm: () => {
                                          setPendingConfirm(null);
                                          doRemove();
                                        },
                                      });
                                    } else {
                                      doRemove();
                                    }
                                  }}
                                >
                                  删除
                                </Button>
                                {cleanup.storageTargetId !== null && (
                                  <Button
                                    size="small"
                                    variant="outlined"
                                    color="error"
                                    disabled={busy || cleanup.disabled}
                                    onClick={() => {
                                      const targetId = cleanup.storageTargetId;
                                      if (targetId === null) return;
                                      setPendingConfirm({
                                        title: '确认删除远程对象',
                                        description: cleanup.wording,
                                        danger: true,
                                        onConfirm: () => {
                                          setPendingConfirm(null);
                                          void run(async () => {
                                            await api.deleteRemoteObject(attachment.id, targetId);
                                          }, '远程对象已删除；文章 Markdown 引用、附件记录和本地缓存均未改动。');
                                        },
                                      });
                                    }}
                                  >
                                    仅删远程
                                  </Button>
                                )}
                              </Stack>
                            </Stack>

                            {replicas.length > 0 && (
                              <Accordion>
                                <AccordionSummary expandIcon={<ChevronDown size={15} />}>
                                  <Typography variant="caption">{replicas.length} 个已上传副本（主地址固定）</Typography>
                                </AccordionSummary>
                                <AccordionDetails>
                                  <Stack spacing={0.5}>
                                    {replicas.map((r) => (
                                      <Typography key={r.dedup_key} variant="caption" sx={{ wordBreak: 'break-all' }}>
                                        {r.url === attachment.remote_url ? '主地址' : '备份'} ·{' '}
                                        {targets.find((t) => t.id === r.storage_target_id)?.name ?? r.storage_target_id}:{' '}
                                        <code>{r.url}</code>
                                      </Typography>
                                    ))}
                                  </Stack>
                                </AccordionDetails>
                              </Accordion>
                            )}

                            {attachment.last_error && (
                              <StateBlock tone="error" inline title="最近一次失败" description={attachment.last_error} />
                            )}
                            {control.reason && (
                              <StateBlock tone="info" inline role="status" title="现在不能上传" description={control.reason} />
                            )}
                          </Stack>
                        </Paper>
                      );
                    })}
                  </Stack>
                )}
              </Card>
            </>
          )}

          {mode === 'settings' && (
            <>
              <Card
                title="多图床同步上传"
                description="勾选参与同步的图床，用上移/下移调整优先级。首次上传选最前面的成功地址作为主地址，其他地址仅备份；取消全部勾选则使用单目标上传。"
              >
                {targets.length === 0 ? (
                  <Typography variant="body2" color="text.secondary">
                    请先在下方新建存储目标。
                  </Typography>
                ) : (
                  <Stack divider={<Divider />} spacing={0.5}>
                    {[
                      ...syncSettings.target_ids
                        .map((id) => targets.find((t) => t.id === id))
                        .filter((t): t is StorageTargetView => Boolean(t)),
                      ...targets.filter((t) => !syncSettings.target_ids.includes(t.id)),
                    ].map((t) => {
                      const index = syncSettings.target_ids.indexOf(t.id);
                      const saveOrder = (ids: string[]) =>
                        void run(async () => {
                          await api.saveAttachmentSyncSettings({ target_ids: ids });
                        }, '同步顺序已保存，已有主地址不变。');
                      return (
                        <Stack key={t.id} direction="row" sx={{ py: 0.75, alignItems: "center", justifyContent: "space-between" }}>
                          <FormControlLabel
                            control={
                              <Checkbox
                                checked={index >= 0}
                                disabled={busy || !t.implemented}
                                onChange={(event) =>
                                  saveOrder(
                                    event.target.checked
                                      ? [...syncSettings.target_ids, t.id]
                                      : syncSettings.target_ids.filter((id) => id !== t.id),
                                  )
                                }
                              />
                            }
                            label={
                              <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
                                <Typography variant="body2">{t.name}</Typography>
                                <Chip size="small" variant="outlined" label={t.kind} sx={{ height: 20 }} />
                                {index === 0 && <Chip size="small" color="primary" label="优先主地址" sx={{ height: 20 }} />}
                                {index > 0 && <Chip size="small" variant="outlined" label="备份" sx={{ height: 20 }} />}
                              </Stack>
                            }
                          />
                          <Stack direction="row" spacing={0.5}>
                            <IconButton
                              size="small"
                              aria-label={`上移 ${t.name}`}
                              disabled={busy || index <= 0}
                              onClick={() => saveOrder(moveSyncTarget(syncSettings.target_ids, t.id, -1))}
                            >
                              <ArrowUp size={15} />
                            </IconButton>
                            <IconButton
                              size="small"
                              aria-label={`下移 ${t.name}`}
                              disabled={busy || index < 0 || index === syncSettings.target_ids.length - 1}
                              onClick={() => saveOrder(moveSyncTarget(syncSettings.target_ids, t.id, 1))}
                            >
                              <ArrowDown size={15} />
                            </IconButton>
                          </Stack>
                        </Stack>
                      );
                    })}
                  </Stack>
                )}
              </Card>

              <Card title="存储目标" description="配置附件与图片的云端或本地存储目标。">
                <Stack spacing={2.5}>
                  {targets.length === 0 ? (
                    <StateBlock
                      tone="empty"
                      inline
                      title="还没有存储目标"
                      description="附件会一直留在缓存池里，直到你上传到某个目标。在下面的表单里新建一个。"
                    />
                  ) : (
                    <Stack spacing={1.5}>
                      {targets.map((view) => (
                        <Paper
                          key={view.id}
                          variant="outlined"
                          sx={(theme) => ({ p: 2, borderRadius: 3, bgcolor: theme.md3.surfaceContainerLow })}
                        >
                          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} sx={{ justifyContent: "space-between" }}>
                            <Box sx={{ minWidth: 0, flex: 1 }}>
                              <Stack direction="row" spacing={0.75} useFlexGap sx={{ alignItems: "center", flexWrap: "wrap" }}>
                                <Typography variant="subtitle1">{view.name}</Typography>
                                <Chip size="small" variant="outlined" label={view.kind} sx={{ height: 22 }} />
                                {view.hidden_from_upload && <Chip size="small" variant="outlined" label="上传界面隐藏" sx={{ height: 22 }} />}
                                {Boolean(view.upload_priority) && (
                                  <Chip size="small" variant="outlined" label={`优先级 ${view.upload_priority}`} sx={{ height: 22 }} />
                                )}
                                {!view.implemented && <Chip size="small" color="error" label="无适配器" sx={{ height: 22 }} />}
                                {view.credential_ref && (
                                  <Chip
                                    size="small"
                                    color={view.has_credential ? 'success' : 'error'}
                                    variant="outlined"
                                    label={view.has_credential ? '已保存凭据' : '缺少凭据'}
                                    sx={{ height: 22 }}
                                  />
                                )}
                              </Stack>
                              <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.5, wordBreak: 'break-all' }}>
                                <code>{view.id}</code>
                                {view.endpoint && <> · {view.endpoint}</>}
                                {view.region && <> · {view.region}</>}
                                {view.bucket && <> · Bucket: {view.bucket}</>}
                                {view.repository && (
                                  <>
                                    {' '}
                                    · {view.repository}
                                    {view.branch ? `@${view.branch}` : ''}
                                  </>
                                )}
                                {view.path_prefix && <> · 前缀: {view.path_prefix}</>}
                                {view.public_url_prefix && <> · 公开地址: {view.public_url_prefix}</>}
                              </Typography>
                            </Box>
                            <Stack direction="row" spacing={1} sx={{ alignItems: "center", flexShrink: 0 }}>
                              <Button size="small" variant="outlined" onClick={() => startEdit(view)} disabled={busy}>
                                修改
                              </Button>
                              <Button
                                size="small"
                                variant="outlined"
                                color="error"
                                startIcon={<Trash2 size={14} />}
                                disabled={busy}
                                onClick={() =>
                                  setPendingConfirm({
                                    title: `确认删除存储目标 ${view.id}`,
                                    description: deletionWarning(view),
                                    danger: true,
                                    onConfirm: () => {
                                      setPendingConfirm(null);
                                      void removeTarget(view.id);
                                    },
                                  })
                                }
                              >
                                删除
                              </Button>
                            </Stack>
                          </Stack>
                          {!view.implemented && view.unimplemented_reason && (
                            <Alert severity="warning" sx={{ mt: 1.5 }}>
                              {view.unimplemented_reason}
                            </Alert>
                          )}
                        </Paper>
                      ))}
                    </Stack>
                  )}

                  <Divider />

                  <Stack spacing={2}>
                    <Typography variant="h6">
                      {editingId === null ? '新建存储目标' : `修改存储目标：${editingId}`}
                    </Typography>

                    {gapSummary && <StateBlock tone="warning" inline role="status" description={gapSummary} />}

                    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(3, 1fr)' }, gap: 1.75 }}>
                      <TextField
                        label="标识 (id)"
                        placeholder="assets"
                        helperText={editingId === null ? '保存后不可修改。' : '已写入附件记录，无法修改。'}
                        value={draft.id}
                        slotProps={{ input: { readOnly: editingId !== null }, htmlInput: { spellCheck: false } }}
                        onChange={(event) => {
                          setDirty(true);
                          setDraft((current) => ({ ...current, id: event.target.value }));
                        }}
                      />
                      <TextField
                        label={normaliseKind(draft.kind) === 's3' ? '名称 *' : '名称'}
                        helperText="显示用名称，不影响路径。"
                        value={draft.name}
                        slotProps={{ htmlInput: { spellCheck: false } }}
                        onChange={(event) => {
                          setDirty(true);
                          setDraft((current) => ({ ...current, name: event.target.value }));
                        }}
                      />
                      <TextField
                        select
                        label="类型"
                        value={normaliseKind(draft.kind)}
                        onChange={(event) => {
                          const change = changeKind(draft, event.target.value);
                          setDirty(true);
                          setDraft(
                            normaliseKind(change.draft.kind) === 's3' && !change.draft.s3
                              ? { ...change.draft, region: change.draft.region || 'auto', s3: s3Defaults() }
                              : change.draft,
                          );
                          setHiddenFilled(change.hiddenFilled);
                        }}
                      >
                        {kindOptions.map((option) => (
                          <MenuItem key={option.kind} value={option.kind}>
                            {option.implemented === false ? `${option.label}（本构建无适配器）` : option.label}
                          </MenuItem>
                        ))}
                      </TextField>
                    </Box>

                    {noticeForKind && (
                      <Alert severity={noticeForKind.level === 'warn' ? 'warning' : 'info'}>{noticeForKind.text}</Alert>
                    )}

                    {normaliseKind(draft.kind) === 's3' && (
                      <S3ConfigFields
                        draft={draft}
                        disabled={busy}
                        onChange={(value) => {
                          setDirty(true);
                          setDraft(value);
                        }}
                      />
                    )}

                    {normaliseKind(draft.kind) !== 's3' && formFields.length > 0 && (
                      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 1.75 }}>
                        {formFields.map((field) => (
                          <TextField
                            key={field.key}
                            type={field.secret ? 'password' : 'text'}
                            label={field.label}
                            helperText={field.hint}
                            placeholder={field.placeholder}
                            value={draft[field.key]}
                            autoComplete={field.secret ? 'off' : 'on'}
                            slotProps={{ htmlInput: { spellCheck: false } }}
                            onChange={(event) => setField(field.key, event.target.value)}
                          />
                        ))}
                      </Box>
                    )}

                    {hiddenNote && <Alert severity="info">{hiddenNote}</Alert>}
                    {dirty && saveReason && <Alert severity="warning">还差一步：{saveReason}</Alert>}

                    <Stack direction="row" spacing={1.25} useFlexGap sx={{ flexWrap: "wrap" }}>
                      <Button variant="contained" onClick={() => void saveTarget()} disabled={busy}>
                        {editingId === null ? '创建目标' : '保存修改'}
                      </Button>
                      {normaliseKind(draft.kind) === 's3' && (
                        <Button
                          variant="outlined"
                          disabled={busy}
                          onClick={() =>
                            void run(async () => {
                              const reason = await validateDraft(draft, api.validateStorageTarget);
                              if (reason) throw new Error(reason);
                              await api.testStorageTarget(buildSaveRequest(draft));
                            }, '对象存储验证通过：桶可访问。未保存配置或上传文件。')
                          }
                        >
                          验证对象存储
                        </Button>
                      )}
                      {editingId !== null && (
                        <Button variant="text" onClick={cancelEdit} disabled={busy}>
                          取消修改
                        </Button>
                      )}
                    </Stack>

                    <Typography variant="caption" color="text.secondary">
                      留空凭据字段表示保留已保存凭据；新填写的凭据只写入操作系统凭据库，不会进入项目文件、日志或备份。
                    </Typography>
                  </Stack>
                </Stack>
              </Card>
            </>
          )}

          {mode === 'manage' && orphans && (orphans.safe.length > 0 || orphans.needs_confirmation.length > 0) && (
            <Card title="可以清理的附件" description="分为「可安全删除」与「需确认」两类。">
              <Stack spacing={2}>
                {orphans.safe.length > 0 && (
                  <Stack spacing={1}>
                    <Typography variant="subtitle2">无引用且可安全删除</Typography>
                    {orphans.safe.map((attachment) => (
                      <Stack key={attachment.id} direction="row" sx={{ justifyContent: "space-between", alignItems: "center" }}>
                        <Typography variant="body2">{attachment.original_name}</Typography>
                        <Button
                          size="small"
                          variant="outlined"
                          color="error"
                          onClick={() => void run(() => api.removeAttachment(attachment.id).then(() => undefined), '已删除。')}
                          disabled={busy}
                        >
                          删除
                        </Button>
                      </Stack>
                    ))}
                  </Stack>
                )}

                {orphans.needs_confirmation.length > 0 && (
                  <Stack spacing={1}>
                    <Typography variant="subtitle2">需人工确认（例如正在上传）</Typography>
                    {orphans.needs_confirmation.map((attachment) => (
                      <Stack key={attachment.id} direction="row" sx={{ justifyContent: "space-between", alignItems: "center" }}>
                        <Typography variant="body2">{attachment.original_name}</Typography>
                        <Chip size="small" variant="outlined" label={`上传状态：${attachment.upload_status}`} />
                      </Stack>
                    ))}
                  </Stack>
                )}
              </Stack>
            </Card>
          )}
        </>
      )}

      <ConfirmDialog
        open={pendingConfirm !== null}
        title={pendingConfirm?.title ?? ''}
        description={pendingConfirm?.description ?? ''}
        danger={pendingConfirm?.danger ?? false}
        confirmLabel="确认删除"
        onCancel={() => setPendingConfirm(null)}
        onConfirm={() => pendingConfirm?.onConfirm()}
      />
    </Box>
  );
}
