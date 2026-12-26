import { useEffect, useRef, useState, type CSSProperties } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  Divider,
  IconButton,
  MenuItem,
  Paper,
  Select,
  Stack,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
} from '@mui/material';
import { Monitor, RefreshCw, Smartphone } from 'lucide-react';
import type { PreviewView, SiteSettings } from './lib/api';
import { StateBlock } from './components/ui';

type Device = 'desktop' | 'mobile';
const ZOOM_LEVELS = [50, 75, 100, 125, 150] as const;

interface PreviewPanelProps {
  enabled: boolean;
  preview: PreviewView | null;
  busy: boolean;
  error: string | null;
  revision: number;
  onRetry: () => void;
  editorMode?: boolean;
  draftSettings?: SiteSettings | null;
}

export default function PreviewPanel({
  enabled,
  preview,
  busy,
  error,
  revision,
  onRetry,
  editorMode = false,
  draftSettings = null,
}: PreviewPanelProps) {
  const [device, setDevice] = useState<Device>('desktop');
  const [zoom, setZoom] = useState(100);
  const [reload, setReload] = useState(0);
  const [frameError, setFrameError] = useState<string | null>(null);
  const [bounds, setBounds] = useState({ width: 0, height: 0 });
  const viewportRef = useRef<HTMLDivElement>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const state = preview?.site.state ?? 'stopped';
  const siteUrl =
    state === 'running'
      ? editorMode
        ? `${preview?.site_url ?? ''}${preview?.site_url?.includes('?') ? '&' : '?'}veloct_editor=1`
        : preview?.site_url
      : null;

  const sendEditorHandshake = () => {
    if (!iframeRef.current || !siteUrl) return;
    iframeRef.current.contentWindow?.postMessage({ type: 'veloct-site-editor-init' }, new URL(siteUrl).origin);
  };

  const sendDraft = () => {
    if (!iframeRef.current?.contentWindow || !draftSettings || !siteUrl) return;
    iframeRef.current.contentWindow.postMessage(
      { type: 'veloct-site-draft', settings: draftSettings },
      new URL(siteUrl).origin,
    );
  };

  useEffect(() => {
    sendDraft();
  }, [draftSettings]);

  const starting = enabled && (busy || state === 'starting');
  const failure = error ?? (preview?.site.state === 'crashed' ? preview.site.reason : null) ?? frameError;
  const retrying = preview?.site.state === 'crashed' && preview.site.will_retry;

  useEffect(() => {
    const element = viewportRef.current;
    if (!element) return;
    const measure = () => {
      const width = element.clientWidth;
      const height = element.clientHeight;
      setBounds((previous) => (previous.width === width && previous.height === height ? previous : { width, height }));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => setFrameError(null), [siteUrl, revision, reload]);

  const scale = zoom / 100;
  const width = device === 'mobile' ? 390 : Math.max(1, bounds.width / scale);
  const height = Math.max(1, bounds.height / scale);
  const frameStyle = {
    width,
    height,
    transform: `scale(${scale})`,
    transformOrigin: 'top left',
    border: 0,
    display: 'block',
    backgroundColor: '#fff',
  } satisfies CSSProperties;
  const footprintStyle = {
    width: width * scale,
    height: height * scale,
  } satisfies CSSProperties;

  return (
    <Box
      component="section"
      aria-label="页面预览"
      sx={(theme) => ({
        position: 'relative',
        flex: 1,
        minHeight: 0,
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        bgcolor: theme.md3.surfaceContainerLowest,
        borderRadius: editorMode ? 4 : 0,
        border: editorMode ? `1px solid ${theme.md3.outlineVariant}` : 'none',
        overflow: 'hidden',
      })}
    >
      {/* Top Preview Toolbar */}
      <Paper
        square
        sx={(theme) => ({
          px: 2,
          py: 1,
          borderBottom: `1px solid ${theme.md3.outlineVariant}`,
          bgcolor: theme.md3.surfaceContainerLow,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 1.5,
          flexWrap: 'wrap',
        })}
        role="toolbar"
        aria-label="预览设备与缩放"
      >
        <Stack direction="row" spacing={1.25} sx={{ alignItems: "center" }}>
          <ToggleButtonGroup
            exclusive
            size="small"
            value={device}
            onChange={(_, next) => {
              if (next) setDevice(next);
            }}
            aria-label="预览设备"
          >
            <ToggleButton value="desktop" aria-label="桌面端预览">
              <Monitor size={15} style={{ marginRight: 6 }} /> 桌面
            </ToggleButton>
            <ToggleButton value="mobile" aria-label="移动端预览">
              <Smartphone size={15} style={{ marginRight: 6 }} /> 移动端
            </ToggleButton>
          </ToggleButtonGroup>

          <Divider orientation="vertical" flexItem />

          <Select
            size="small"
            value={zoom}
            aria-label="预览缩放"
            onChange={(event) => setZoom(Number(event.target.value))}
            sx={{ minWidth: 88, borderRadius: 9999 }}
          >
            {ZOOM_LEVELS.map((value) => (
              <MenuItem key={value} value={value}>
                {value}%
              </MenuItem>
            ))}
          </Select>

          <Tooltip title="刷新预览">
            <span>
              <IconButton
                size="small"
                aria-label="刷新预览"
                disabled={!siteUrl}
                onClick={() => setReload((value) => value + 1)}
              >
                <RefreshCw size={16} />
              </IconButton>
            </span>
          </Tooltip>
        </Stack>

        <Chip
          size="small"
          color={state === 'running' ? 'success' : starting || retrying ? 'warning' : 'default'}
          variant={state === 'running' ? 'filled' : 'outlined'}
          label={state === 'running' ? '运行中' : starting || retrying ? '启动中' : '未就绪'}
          title={
            state === 'running'
              ? '预览使用中，不会自动停止；离开后空闲 5 分钟自动停止'
              : starting
                ? '正在自动启动预览'
                : '预览尚未就绪'
          }
        />
      </Paper>

      {siteUrl && failure && (
        <Alert
          severity="error"
          sx={{ m: 1.5 }}
          action={
            <Button
              size="small"
              color="inherit"
              onClick={() => {
                setFrameError(null);
                setReload((value) => value + 1);
              }}
            >
              刷新预览
            </Button>
          }
        >
          {failure}
        </Alert>
      )}

      {/* Viewport */}
      <Box
        ref={viewportRef}
        sx={{
          flex: 1,
          minHeight: 0,
          overflow: 'auto',
          display: 'flex',
          justifyContent: device === 'mobile' ? 'center' : 'flex-start',
          alignItems: siteUrl ? 'flex-start' : 'center',
          p: device === 'mobile' && siteUrl ? 2 : 0,
        }}
      >
        {siteUrl ? (
          <Box
            style={footprintStyle}
            sx={(theme) => ({
              overflow: 'hidden',
              borderRadius: device === 'mobile' ? 4 : 0,
              boxShadow: device === 'mobile' ? 6 : 0,
              border: device === 'mobile' ? `1px solid ${theme.md3.outlineVariant}` : 'none',
              flexShrink: 0,
            })}
          >
            <iframe
              key={`${siteUrl}:${revision}:${reload}`}
              title={device === 'mobile' ? '站点移动端预览' : '站点桌面端预览'}
              src={siteUrl}
              style={frameStyle}
              ref={iframeRef}
              onLoad={() => {
                sendEditorHandshake();
                window.setTimeout(sendDraft, 0);
              }}
              sandbox="allow-same-origin allow-scripts allow-modals"
              onError={() => setFrameError('无法载入站点预览，请刷新重试或查看运行日志。')}
            />
          </Box>
        ) : (
          <Box sx={{ maxWidth: 460, width: '100%', mx: 'auto', p: 3 }} aria-live="polite">
            <StateBlock
              tone={failure ? 'error' : starting || retrying ? 'loading' : 'empty'}
              title={
                !enabled
                  ? '还没有打开项目'
                  : failure
                    ? '预览暂时不可用'
                    : starting || retrying
                      ? '正在启动站点预览…'
                      : '正在准备预览'
              }
              description={
                !enabled
                  ? '先打开一个项目，进入此页面后会自动启动站点。'
                  : (failure ?? '无需手动启动，站点就绪后会自动显示在这里。')
              }
              actions={
                enabled && failure && !starting && !retrying ? (
                  <Button size="small" variant="contained" onClick={onRetry}>
                    重试预览
                  </Button>
                ) : undefined
              }
            />
          </Box>
        )}
      </Box>
    </Box>
  );
}
