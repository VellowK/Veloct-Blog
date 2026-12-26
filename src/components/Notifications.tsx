import { isValidElement, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import {
  Alert,
  AlertTitle,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  Stack,
} from '@mui/material';
import { X } from 'lucide-react';

export type NoticeTone = 'success' | 'error' | 'warning' | 'info';
type Notice = {
  id: string;
  tone: NoticeTone;
  title?: string | undefined;
  message: ReactNode;
  actions?: ReactNode;
  created: number;
};

const notices = new Map<string, Notice>();
const listeners = new Set<() => void>();
const publish = () => listeners.forEach((listener) => listener());
export const NOTIFICATION_DURATION = 5000;
let temporaryId = 0;

/** UI keys only: not an attachment identity, credential or cryptographic nonce. */
export function temporaryUiId() {
  return `ui-${Date.now().toString(36)}-${++temporaryId}`;
}

export function dismissNotification(id: string) {
  notices.delete(id);
  publish();
}

export function notify(
  message: ReactNode,
  tone: NoticeTone = 'info',
  id: string = temporaryUiId(),
  title?: string | undefined,
  actions?: ReactNode,
) {
  notices.set(id, { id, tone, message, title, actions, created: Date.now() });
  while (notices.size > 5) notices.delete(notices.keys().next().value!);
  publish();
  return id;
}

function messageText(node: ReactNode): string {
  if (node == null || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number' || typeof node === 'bigint') return String(node);
  if (Array.isArray(node)) return node.map(messageText).join('\n');
  return isValidElement<{ children?: ReactNode }>(node) ? messageText(node.props.children) : '';
}

/** The message remains in the caller's state; dismissing a toast does not turn a failed read into loading. */
export function Feedback({
  message,
  tone = 'info',
  title,
  actions,
}: {
  message?: ReactNode;
  tone?: NoticeTone;
  title?: string | undefined;
  actions?: ReactNode;
}) {
  const id = useId();
  const latest = useRef({ message, actions });
  latest.current = { message, actions };
  const text = messageText(message);
  useEffect(() => {
    if (text) notify(latest.current.message, tone, id, title, latest.current.actions);
    else dismissNotification(id);
  }, [text, tone, title, id]);
  return null;
}

function ToastItem({ notice, onDetails }: { notice: Notice; onDetails: () => void }) {
  useEffect(() => {
    const timer = window.setTimeout(
      () => dismissNotification(notice.id),
      Math.max(0, NOTIFICATION_DURATION - (Date.now() - notice.created)),
    );
    return () => window.clearTimeout(timer);
  }, [notice.id, notice.created]);

  return (
    <Alert
      severity={notice.tone}
      variant="standard"
      sx={{
        boxShadow: 4,
        cursor: 'pointer',
        width: '100%',
        alignItems: 'flex-start',
      }}
      onClick={onDetails}
      action={
        <IconButton
          size="small"
          color="inherit"
          aria-label="关闭通知"
          onClick={(event) => {
            event.stopPropagation();
            dismissNotification(notice.id);
          }}
        >
          <X size={16} />
        </IconButton>
      }
    >
      {notice.title && <AlertTitle sx={{ mb: 0.25, fontSize: '0.875rem' }}>{notice.title}</AlertTitle>}
      <Box
        sx={{
          display: '-webkit-box',
          WebkitLineClamp: 2,
          WebkitBoxOrient: 'vertical',
          overflow: 'hidden',
          wordBreak: 'break-word',
        }}
      >
        {notice.message}
      </Box>
    </Alert>
  );
}

export function NotificationHost() {
  const [items, setItems] = useState(() => [...notices.values()]);
  const [details, setDetails] = useState<Notice | null>(null);

  useEffect(() => {
    const update = () => setItems([...notices.values()]);
    listeners.add(update);
    update();
    return () => {
      listeners.delete(update);
    };
  }, []);

  return (
    <>
      <Stack
        spacing={1}
        aria-label="通知消息"
        sx={{
          position: 'fixed',
          top: 16,
          right: 16,
          zIndex: (theme) => theme.zIndex.snackbar,
          width: 380,
          maxWidth: 'calc(100vw - 32px)',
          pointerEvents: items.length ? 'auto' : 'none',
        }}
      >
        {items.map((notice) => (
          <ToastItem
            key={notice.id}
            notice={notice}
            onDetails={() => {
              setDetails(notice);
              dismissNotification(notice.id);
            }}
          />
        ))}
      </Stack>

      <Dialog open={Boolean(details)} onClose={() => setDetails(null)} maxWidth="sm" fullWidth>
        <DialogTitle sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <span>{details?.title ?? '消息详情'}</span>
          <IconButton size="small" aria-label="关闭消息详情" onClick={() => setDetails(null)}>
            <X size={18} />
          </IconButton>
        </DialogTitle>
        <DialogContent sx={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
          {details?.message}
        </DialogContent>
        <DialogActions>
          {details?.actions}
          <Button variant="contained" onClick={() => setDetails(null)}>
            关闭
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
