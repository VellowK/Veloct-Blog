import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  Slider,
  Stack,
  Typography,
} from '@mui/material';
import { X, ZoomIn } from 'lucide-react';

const FRAME = 288;
const OUTPUT_SIZE = 512;
const MIN_ZOOM = 1;
const MAX_ZOOM = 4;

interface AvatarCropDialogProps {
  file: File;
  onCancel: () => void;
  onConfirm: (dataBase64: string) => void;
  busy?: boolean;
}

interface Point {
  x: number;
  y: number;
}

export default function AvatarCropDialog({ file, onCancel, onConfirm, busy = false }: AvatarCropDialogProps) {
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [loadError, setLoadError] = useState('');
  const [zoom, setZoom] = useState(MIN_ZOOM);
  const [offset, setOffset] = useState<Point>({ x: 0, y: 0 });
  const dragRef = useRef<{ pointerId: number; start: Point; origin: Point } | null>(null);

  useEffect(() => {
    let cancelled = false;
    setImage(null);
    setLoadError('');
    setZoom(MIN_ZOOM);
    setOffset({ x: 0, y: 0 });
    const reader = new FileReader();
    reader.onerror = () => {
      if (!cancelled) setLoadError('无法读取这个文件。');
    };
    reader.onload = () => {
      const source = String(reader.result ?? '');
      const decoded = new Image();
      decoded.onload = () => {
        if (cancelled) return;
        if (decoded.naturalWidth === 0 || decoded.naturalHeight === 0) {
          setLoadError('这张图片没有可用的像素，可能已损坏。');
          return;
        }
        setImage(decoded);
      };
      decoded.onerror = () => {
        if (!cancelled) setLoadError('这个文件不是浏览器能解码的图片。');
      };
      decoded.src = source;
    };
    reader.readAsDataURL(file);
    return () => {
      cancelled = true;
    };
  }, [file]);

  const coverScale = image ? FRAME / Math.min(image.naturalWidth, image.naturalHeight) : 0;
  const scale = coverScale * zoom;
  const displayWidth = image ? image.naturalWidth * scale : 0;
  const displayHeight = image ? image.naturalHeight * scale : 0;

  const clamp = useCallback(
    (next: Point, width: number, height: number): Point => ({
      x: Math.min(Math.max(next.x, -(width - FRAME) / 2), (width - FRAME) / 2),
      y: Math.min(Math.max(next.y, -(height - FRAME) / 2), (height - FRAME) / 2),
    }),
    [],
  );

  useEffect(() => {
    if (!image) return;
    setOffset((current) => clamp(current, displayWidth, displayHeight));
  }, [image, displayWidth, displayHeight, clamp]);

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!image || busy) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      pointerId: event.pointerId,
      start: { x: event.clientX, y: event.clientY },
      origin: offset,
    };
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    setOffset(
      clamp(
        { x: drag.origin.x + (event.clientX - drag.start.x), y: drag.origin.y + (event.clientY - drag.start.y) },
        displayWidth,
        displayHeight,
      ),
    );
  };

  const endDrag = () => {
    dragRef.current = null;
  };

  const confirm = () => {
    if (!image || busy) return;
    const canvas = document.createElement('canvas');
    canvas.width = OUTPUT_SIZE;
    canvas.height = OUTPUT_SIZE;
    const context = canvas.getContext('2d');
    if (!context) {
      setLoadError('这个环境无法创建画布，因此不能裁切图片。');
      return;
    }
    const left = (FRAME - displayWidth) / 2 + offset.x;
    const top = (FRAME - displayHeight) / 2 + offset.y;
    const sourceSize = FRAME / scale;
    context.drawImage(image, -left / scale, -top / scale, sourceSize, sourceSize, 0, 0, OUTPUT_SIZE, OUTPUT_SIZE);
    const dataUrl = canvas.toDataURL('image/png');
    const marker = 'base64,';
    const index = dataUrl.indexOf(marker);
    if (index < 0) {
      setLoadError('画布没有生成 PNG 数据。');
      return;
    }
    onConfirm(dataUrl.slice(index + marker.length));
  };

  const source = `${file.name}${image ? ` · ${image.naturalWidth}×${image.naturalHeight}` : ''}`;

  return (
    <Dialog open onClose={() => { if (!busy) onCancel(); }} maxWidth="xs" fullWidth aria-label="裁切首页头像">
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <span>裁切首页头像</span>
        <IconButton size="small" onClick={onCancel} disabled={busy} aria-label="关闭">
          <X size={18} />
        </IconButton>
      </DialogTitle>
      <DialogContent>
        {loadError ? (
          <Alert severity="error">{loadError}</Alert>
        ) : (
          <Stack spacing={2} sx={{ alignItems: "center" }}>
            <Typography variant="caption" color="text.secondary" noWrap sx={{ maxWidth: '100%' }}>
              {source}
            </Typography>
            <Box
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
              sx={(theme) => ({
                position: 'relative',
                width: FRAME,
                height: FRAME,
                borderRadius: 4,
                overflow: 'hidden',
                cursor: 'grab',
                touchAction: 'none',
                userSelect: 'none',
                bgcolor: theme.md3.surfaceContainerLowest,
                border: `2px solid ${theme.md3.primary}`,
                '&:active': { cursor: 'grabbing' },
              })}
            >
              {image && (
                <img
                  src={image.src}
                  alt=""
                  draggable={false}
                  style={{
                    position: 'absolute',
                    top: '50%',
                    left: '50%',
                    maxWidth: 'none',
                    width: displayWidth,
                    height: displayHeight,
                    transform: `translate(-50%, -50%) translate(${offset.x}px, ${offset.y}px)`,
                    pointerEvents: 'none',
                  }}
                />
              )}
            </Box>
            <Stack direction="row" spacing={1.5} sx={{ width: '100%', px: 1, alignItems: "center" }}>
              <ZoomIn size={16} style={{ flexShrink: 0, opacity: 0.7 }} />
              <Slider
                aria-label="缩放"
                min={MIN_ZOOM}
                max={MAX_ZOOM}
                step={0.01}
                value={zoom}
                disabled={!image || busy}
                onChange={(_, value) => setZoom(typeof value === 'number' ? value : value[0] ?? MIN_ZOOM)}
              />
            </Stack>
            <Typography variant="caption" color="text.secondary" sx={{ textAlign: 'center' }}>
              拖动图片调整位置，用滑块缩放。确认后将裁成正方形加入附件池，并上传至首选附件目标。
            </Typography>
          </Stack>
        )}
      </DialogContent>
      <DialogActions>
        <Button variant="text" onClick={onCancel} disabled={busy}>
          取消
        </Button>
        <Button variant="contained" onClick={confirm} disabled={!image || busy || Boolean(loadError)}>
          {busy ? '正在保存…' : '使用这张头像'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
