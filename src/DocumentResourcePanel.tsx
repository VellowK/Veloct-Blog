import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { open } from '@tauri-apps/plugin-dialog';
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Box,
  Button,
  Chip,
  Divider,
  IconButton,
  MenuItem,
  Paper,
  Stack,
  Tab,
  Tabs,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import { ChevronDown, Plus, RefreshCw, Search, Upload } from 'lucide-react';
import { Feedback } from './components/Notifications';
import {
  api,
  describeError,
  type AttachmentView,
  type AttachmentSyncSettings,
  type StorageTargetView,
  type UploadEligibility,
} from './lib/api';
import { isImageAttachment, syncUploadControl } from './lib/attachmentSync';
import { eligibilityFallback } from './lib/storageTargetForm';
import {
  attachmentResourceUrls,
  belongsToDocument,
  documentResourceNamespace,
  readDocumentResources,
  remoteImageMarkdown,
  resourceMatchesTab,
  resourceUrl,
  thumbnailUrl,
  type ResourceTab,
} from './lib/documentResources';
import { uploadTargets, storageThumbnail } from './lib/s3Form';

interface Props {
  documentId: string;
  source: string;
  hidden: boolean;
  onInsertMarkdown: (markdown: string) => void;
  onOpenManager: () => void;
}

function ResourceThumbnail({ url, label }: { url: string | null; label: string }) {
  const [failed, setFailed] = useState<string | null>(null);
  const safe = thumbnailUrl(url);
  return (
    <Box
      sx={(theme) => ({
        width: '100%',
        height: 112,
        borderRadius: 2,
        overflow: 'hidden',
        bgcolor: theme.md3.surfaceContainerLowest,
        border: `1px solid ${theme.md3.outlineVariant}`,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        textAlign: 'center',
        p: safe && failed !== safe ? 0 : 1,
        mb: 1,
      })}
    >
      {safe && failed !== safe ? (
        <Box
          component="img"
          src={safe}
          alt={label}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setFailed(safe)}
          sx={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
        />
      ) : (
        <Typography variant="caption" color="text.secondary">
          {safe ? '图片暂不可预览' : url ? '站点相对图片' : '本地图片'}
          <br />
          {safe ? '地址可能失效或不允许外链' : url ? '请在站点预览中查看' : '上传后可显示缩略图'}
        </Typography>
      )}
    </Box>
  );
}

export default function DocumentResourcePanel({
  documentId,
  source,
  hidden,
  onInsertMarkdown,
  onOpenManager,
}: Props) {
  const namespace = documentResourceNamespace('article', documentId);
  const [tab, setTab] = useState<ResourceTab>('attachments');
  const [pool, setPool] = useState<AttachmentView[]>([]);
  const [targets, setTargets] = useState<StorageTargetView[]>([]);
  const [sync, setSync] = useState<AttachmentSyncSettings>({ target_ids: [] });
  const [target, setTarget] = useState('');
  const [eligibility, setEligibility] = useState<Record<string, UploadEligibility>>({});
  const [reading, setReading] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [imageAlt, setImageAlt] = useState('');
  const live = useRef(false);
  const actionLock = useRef(false);
  const readVersion = useRef(0);

  const resources = useMemo(() => readDocumentResources(source), [source]);
  const current = useMemo(
    () => pool.filter((item) => belongsToDocument(item, namespace, resources)),
    [pool, namespace, resources],
  );
  const currentIds = current.map((item) => item.id).join('\0');
  const matchedImageUrls = new Set(
    pool.filter((item) => isImageAttachment(item.original_name)).flatMap(attachmentResourceUrls),
  );
  const externalImages = resources.images.filter((image) => !matchedImageUrls.has(resourceUrl(image.url)));
  const matches = (value: string) => value.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase());
  const visible = current.filter((item) => resourceMatchesTab(item, tab) && matches(item.original_name));
  const available = pool.filter(
    (item) => !current.some((own) => own.id === item.id) && resourceMatchesTab(item, tab) && matches(item.original_name),
  );
  const images = externalImages.filter((image) => matches(image.alt));
  const counts = {
    attachments: current.filter((item) => !isImageAttachment(item.original_name)).length,
    images: current.filter((item) => isImageAttachment(item.original_name)).length + externalImages.length,
  };

  const reload = useCallback(async () => {
    const version = ++readVersion.current;
    if (live.current) setReading(true);
    try {
      const [attachments, storage, settings] = await Promise.all([
        api.listAttachments(),
        api.storageTargets(),
        api.attachmentSyncSettings(),
      ]);
      if (!live.current || version !== readVersion.current) return;
      setPool(attachments);
      setTargets(storage);
      setSync(settings);
      setTarget((previous) =>
        uploadTargets(storage).some((item) => item.id === previous && item.implemented) ? previous : '',
      );
      setLoaded(true);
      setError(null);
    } catch (caught) {
      if (live.current && version === readVersion.current) setError(describeError(caught));
    } finally {
      if (live.current && version === readVersion.current) setReading(false);
    }
  }, []);

  useEffect(() => {
    live.current = true;
    void reload();
    const refresh = () => {
      void reload();
    };
    window.addEventListener('veloct-attachment-messages', refresh);
    return () => {
      live.current = false;
      ++readVersion.current;
      window.removeEventListener('veloct-attachment-messages', refresh);
    };
  }, [reload]);

  useEffect(() => {
    let active = true;
    setEligibility({});
    const ids = currentIds ? currentIds.split('\0') : [];
    void Promise.all(
      ids.map(async (attachmentId) => {
        try {
          return [attachmentId, await api.uploadEligibility(attachmentId)] as const;
        } catch {
          return [
            attachmentId,
            eligibilityFallback(pool.find((item) => item.id === attachmentId)?.upload_status ?? 'UNKNOWN'),
          ] as const;
        }
      }),
    ).then((entries) => {
      if (active && live.current) setEligibility(Object.fromEntries(entries));
    });
    return () => {
      active = false;
    };
  }, [currentIds, pool]);

  const run = async (action: () => Promise<void | boolean>, done: string) => {
    if (actionLock.current || !live.current) return;
    actionLock.current = true;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const changed = await action();
      if (!live.current || changed === false) return;
      await reload();
      if (!live.current) return;
      window.dispatchEvent(new Event('veloct-attachment-messages'));
      setNotice(done);
    } catch (caught) {
      if (!live.current) return;
      await reload();
      if (live.current) setError(describeError(caught));
    } finally {
      actionLock.current = false;
      if (live.current) setBusy(false);
    }
  };

  const insert = async (attachment: AttachmentView) => {
    const markdown = await api.attachmentMarkdown(attachment.id);
    if (live.current) onInsertMarkdown(markdown);
  };

  const addFiles = () =>
    run(async () => {
      const selection = await open({
        multiple: true,
        directory: false,
        title: tab === 'images' ? '加入本文图片池' : '加入本文附件池',
        ...(tab === 'images'
          ? { filters: [{ name: '图片', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'avif', 'svg', 'bmp', 'ico', 'tif', 'tiff'] }] }
          : {}),
      });
      const paths = selection === null ? [] : typeof selection === 'string' ? [selection] : selection;
      if (!paths.length) return false;
      for (const sourcePath of paths) {
        if (!live.current) return;
        await api.addAttachment({ sourcePath, storageTargetId: target || 'local', namespace });
      }
    }, '文件已加入本文资源池，尚未插入正文，也未自动上传。');

  const upload = (attachment: AttachmentView) =>
    run(async () => {
      const results = await api.syncUploadAttachment(attachment.id, target);
      const failures = results.filter((result) => result.error);
      if (failures.length) {
        throw new Error(
          `${results.length - failures.length}/${results.length} 个目标成功。${failures.map((result) => `${result.target_id}: ${result.error}`).join('；')}。可重试，主地址不会自动切换。`,
        );
      }
    }, '上传完成，正文未改动。需要新地址时请点击「插入」。');

  if (hidden) return null;

  return (
    <Paper
      component="aside"
      id="document-resources"
      aria-label="本文资源"
      variant="outlined"
      sx={(theme) => ({
        width: 312,
        flexShrink: 0,
        display: 'flex',
        flexDirection: 'column',
        borderRadius: 4,
        overflow: 'hidden',
        bgcolor: theme.md3.surfaceContainer,
      })}
    >
      <Stack
        direction="row"
        sx={{ px: 2, py: 1.5, borderBottom: 1, borderColor: 'divider', alignItems: "center", justifyContent: "space-between" }}
      >
        <Box>
          <Typography variant="subtitle1">本文资源</Typography>
          <Typography variant="caption" color="text.secondary">
            仅当前文章 · 添加不改正文
          </Typography>
        </Box>
        <Tooltip title="刷新本文资源">
          <span>
            <IconButton size="small" disabled={busy || reading} onClick={() => void reload()} aria-label="刷新本文资源">
              <RefreshCw size={16} />
            </IconButton>
          </span>
        </Tooltip>
      </Stack>

      <Tabs
        value={tab}
        variant="fullWidth"
        onChange={(_, next) => setTab(next)}
        aria-label="本文资源类型"
      >
        <Tab value="attachments" label={`附件池 (${counts.attachments})`} />
        <Tab value="images" label={`图片池 (${counts.images})`} />
      </Tabs>

      <Box sx={{ flex: 1, minHeight: 0, overflowY: 'auto', p: 1.75 }}>
        <Stack spacing={1.25}>
          <Button
            variant="contained"
            size="small"
            startIcon={<Plus size={15} />}
            disabled={busy || !loaded}
            onClick={() => void addFiles()}
            fullWidth
          >
            {busy ? '处理中…' : tab === 'images' ? '添加本地图片' : '添加附件'}
          </Button>

          <TextField
            size="small"
            placeholder="查找本文资源…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            slotProps={{
              input: {
                startAdornment: <Search size={15} style={{ marginRight: 8, opacity: 0.6 }} />,
              },
              htmlInput: { 'aria-label': '查找本文资源' },
            }}
          />

          <TextField
            select
            size="small"
            label="上传目标"
            value={target}
            disabled={busy}
            onChange={(event) => setTarget(event.target.value)}
          >
            <MenuItem value="">仅本地缓存</MenuItem>
            {uploadTargets(targets)
              .filter((item) => item.implemented)
              .map((item) => (
                <MenuItem key={item.id} value={item.id}>
                  {item.name}
                </MenuItem>
              ))}
          </TextField>

          <Feedback
            message={error}
            tone="error"
            actions={
              <Button size="small" variant="outlined" disabled={reading || busy} onClick={() => void reload()}>
                重试读取
              </Button>
            }
          />
          <Feedback message={notice} tone="success" />

          {!loaded && reading && (
            <Typography variant="caption" color="text.secondary" role="status" sx={{ textAlign: 'center', py: 2 }}>
              正在读取本文资源…
            </Typography>
          )}

          {loaded && visible.length === 0 && (tab !== 'images' || images.length === 0) && (
            <Typography variant="caption" color="text.secondary" sx={{ textAlign: 'center', py: 2.5 }}>
              {query.trim()
                ? '没有匹配的本文资源。'
                : tab === 'images'
                  ? '本文还没有图片。添加本地图片，或插入网络图片。'
                  : '本文还没有附件。添加文件后，可在这里上传和插入。'}
            </Typography>
          )}

          {visible.map((attachment) => {
            const control = syncUploadControl(attachment, sync, target, eligibility[attachment.id] ?? null);
            const inBody = attachmentResourceUrls(attachment).some((url) => resources.urls.has(url));
            return (
              <Paper
                key={attachment.id}
                variant="outlined"
                sx={(theme) => ({ p: 1.25, borderRadius: 3, bgcolor: theme.md3.surfaceContainerLow })}
              >
                {tab === 'images' && (
                  <ResourceThumbnail
                    url={storageThumbnail(
                      attachment.remote_url,
                      targets.find((t) => t.id === attachment.storage_target_id),
                    )}
                    label={attachment.original_name}
                  />
                )}
                <Typography variant="subtitle2" noWrap title={attachment.original_name}>
                  {attachment.original_name}
                </Typography>
                <Stack direction="row" spacing={0.5} useFlexGap sx={{ my: 0.5, alignItems: "center", flexWrap: "wrap" }}>
                  <Typography variant="caption" color="text.secondary">
                    {(attachment.size_bytes / 1024).toFixed(1)} KB
                  </Typography>
                  <Chip size="small" variant="outlined" label={inBody ? '已引用' : '待插入'} sx={{ height: 20, fontSize: '0.68rem' }} />
                  <Chip
                    size="small"
                    color={attachment.remote_url ? 'success' : 'default'}
                    variant="outlined"
                    label={attachment.remote_url ? '已上传' : '本地'}
                    sx={{ height: 20, fontSize: '0.68rem' }}
                  />
                </Stack>
                <Stack direction="row" spacing={1} sx={{ mt: 1 }}>
                  <Button
                    size="small"
                    variant="outlined"
                    disabled={busy}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => void run(() => insert(attachment), '已插入编辑位置，沿用文章自动保存。')}
                    sx={{ flex: 1 }}
                  >
                    插入
                  </Button>
                  <Tooltip title={control.reason ?? ''}>
                    <span style={{ flex: 1, display: 'flex' }}>
                      <Button
                        size="small"
                        variant="contained"
                        color="secondary"
                        startIcon={<Upload size={13} />}
                        disabled={busy || control.disabled}
                        onClick={() => void upload(attachment)}
                        fullWidth
                      >
                        {isImageAttachment(attachment.original_name) && sync.target_ids.length > 0 ? '同步' : '上传'}
                      </Button>
                    </span>
                  </Tooltip>
                </Stack>
                {control.reason && (
                  <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.75 }}>
                    {control.reason}
                  </Typography>
                )}
                {attachment.last_error && (
                  <Typography variant="caption" color="error" role="alert" sx={{ display: 'block', mt: 0.5 }}>
                    {attachment.last_error}
                  </Typography>
                )}
              </Paper>
            );
          })}

          {tab === 'images' &&
            images.map((image) => (
              <Paper
                key={image.url}
                variant="outlined"
                sx={(theme) => ({ p: 1.25, borderRadius: 3, bgcolor: theme.md3.surfaceContainerLow })}
              >
                <ResourceThumbnail url={image.url} label={image.alt} />
                <Typography variant="subtitle2" noWrap title={image.url}>
                  {image.alt}
                </Typography>
                <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                  正文已引用 · 非附件池图片（不下载、不重新上传）
                </Typography>
              </Paper>
            ))}

          {tab === 'images' && (
            <Accordion>
              <AccordionSummary expandIcon={<ChevronDown size={16} />}>
                <Typography variant="subtitle2">插入网络图片</Typography>
              </AccordionSummary>
              <AccordionDetails>
                <Stack
                  component="form"
                  spacing={1.25}
                  onSubmit={(event) => {
                    event.preventDefault();
                    try {
                      const markdown = remoteImageMarkdown(imageUrl, imageAlt);
                      onInsertMarkdown(markdown);
                      setImageUrl('');
                      setImageAlt('');
                      setError(null);
                      setNotice('已插入远程地址，不下载、不进入附件缓存。');
                    } catch (caught) {
                      setError(describeError(caught));
                    }
                  }}
                >
                  <TextField
                    size="small"
                    type="url"
                    required
                    label="图片地址"
                    placeholder="https://…"
                    value={imageUrl}
                    onChange={(event) => setImageUrl(event.target.value)}
                  />
                  <TextField
                    size="small"
                    label="图片描述"
                    value={imageAlt}
                    onChange={(event) => setImageAlt(event.target.value)}
                  />
                  <Button type="submit" size="small" variant="contained" disabled={busy}>
                    插入网络图片
                  </Button>
                </Stack>
              </AccordionDetails>
            </Accordion>
          )}

          <Accordion>
            <AccordionSummary expandIcon={<ChevronDown size={16} />}>
              <Typography variant="subtitle2">从项目资源池选用 ({available.length})</Typography>
            </AccordionSummary>
            <AccordionDetails>
              <Stack spacing={1}>
                <Typography variant="caption" color="text.secondary">
                  选用前不会计入本文。删除和远程清理请到全局管理。
                </Typography>
                {available.map((attachment) => (
                  <Stack key={attachment.id} direction="row" spacing={1} sx={{ alignItems: "center", justifyContent: "space-between" }}>
                    <Typography variant="caption" noWrap title={attachment.original_name} sx={{ flex: 1, minWidth: 0 }}>
                      {attachment.original_name}
                    </Typography>
                    <Button
                      size="small"
                      variant="text"
                      disabled={busy}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => void run(() => insert(attachment), '已选用并插入本文，其他文章的引用保持不变。')}
                    >
                      选用
                    </Button>
                  </Stack>
                ))}
              </Stack>
            </AccordionDetails>
          </Accordion>
        </Stack>
      </Box>

      <Divider />
      <Stack spacing={0.5} sx={{ p: 1.5 }}>
        <Button size="small" variant="outlined" fullWidth onClick={onOpenManager}>
          全局附件管理
        </Button>
        <Typography variant="caption" color="text.secondary" sx={{ textAlign: 'center', fontSize: '0.7rem' }}>
          删除 / 远程清理在全局管理中操作
        </Typography>
      </Stack>
    </Paper>
  );
}
