import type { ReactNode } from 'react';
import {
  Alert,
  AlertTitle,
  Box,
  Card as MuiCard,
  CardContent,
  Chip as MuiChip,
  CircularProgress,
  IconButton,
  Paper,
  Stack,
  Typography,
} from '@mui/material';
import {
  Archive,
  BookOpen,
  Briefcase,
  ChevronLeft,
  ChevronRight,
  Eye,
  FileText,
  Files,
  Image,
  LayoutDashboard,
  ListTree,
  Palette,
  Paperclip,
  PenLine,
  Rocket,
  ScrollText,
  Settings,
  SlidersHorizontal,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { Feedback } from './Notifications';

const LUCIDE_ICONS = {
  edit: PenLine,
  articles: FileText,
  pages: Files,
  knowledge: BookOpen,
  preview: Eye,
  works: Briefcase,
  logs: ScrollText,
  clip: Paperclip,
  image: Image,
  grid: LayoutDashboard,
  tag: Rocket,
  deploy: Upload,
  archive: Archive,
  sparkle: Sparkles,
  palette: Palette,
  menu: ListTree,
  sliders: SlidersHorizontal,
  settings: Settings,
  collapse: ChevronLeft,
  expand: ChevronRight,
} as const;

export type IconName = keyof typeof LUCIDE_ICONS;

export function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  const Glyph = LUCIDE_ICONS[name];
  return <Glyph size={size} strokeWidth={1.8} aria-hidden="true" style={{ flexShrink: 0 }} />;
}

export function SpikeMark({ className }: { className?: string }) {
  return (
    <svg className={className} width={22} height={22} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path
        d="M12 3v18M4.2 7.5l15.6 9M19.8 7.5l-15.6 9"
        stroke="currentColor"
        strokeWidth={2.2}
        strokeLinecap="round"
      />
    </svg>
  );
}

// ---------------------------------------------------------------------------------------------------
// Page header (MD3 Page Header)
// ---------------------------------------------------------------------------------------------------

export function PageHeader({
  title,
  description,
  actions,
  level = 1,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  level?: 1 | 2;
}) {
  return (
    <Stack
      component="header"
      direction={{ xs: 'column', sm: 'row' }}
      spacing={2}
      sx={{ mb: level === 1 ? 2.5 : 2, alignItems: { xs: 'flex-start', sm: 'center' }, justifyContent: "space-between" }}
    >
      <Box sx={{ minWidth: 0, flex: 1 }}>
        <Typography variant={level === 1 ? 'h4' : 'h5'} component={level === 1 ? 'h1' : 'h2'} sx={{ color: 'text.primary' }}>
          {title}
        </Typography>
        {description !== undefined && (
          <Typography variant="body2" sx={{ color: 'text.secondary', mt: 0.5 }}>
            {description}
          </Typography>
        )}
      </Box>
      {actions && (
        <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: "center", flexWrap: "wrap" }}>
          {actions}
        </Stack>
      )}
    </Stack>
  );
}

// ---------------------------------------------------------------------------------------------------
// Card (MD3 Tonal Outlined Card)
// ---------------------------------------------------------------------------------------------------

export function Card({
  title,
  description,
  actions,
  children,
  className = '',
  id,
}: {
  title?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  id?: string;
}) {
  const hasHead = title !== undefined || actions !== undefined;
  return (
    <MuiCard className={className || undefined} id={id} sx={{ mb: 2.5 }}>
      <CardContent sx={{ p: 2.5, '&:last-child': { pb: 2.5 } }}>
        {hasHead && (
          <Stack
            direction={{ xs: 'column', sm: 'row' }}
            spacing={1.5}
            sx={{ mb: 2, alignItems: { xs: 'flex-start', sm: 'center' }, justifyContent: "space-between" }}
          >
            <Box sx={{ minWidth: 0, flex: 1 }}>
              {title !== undefined && (
                <Typography variant="h6" component="h2">
                  {title}
                </Typography>
              )}
              {description !== undefined && (
                <Typography variant="body2" color="text.secondary" sx={{ mt: 0.25 }}>
                  {description}
                </Typography>
              )}
            </Box>
            {actions && (
              <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: "center", flexWrap: "wrap" }}>
                {actions}
              </Stack>
            )}
          </Stack>
        )}
        {children}
      </CardContent>
    </MuiCard>
  );
}

// ---------------------------------------------------------------------------------------------------
// Field wrapper (for custom / non-TextField controls)
// ---------------------------------------------------------------------------------------------------

export function Field({
  label,
  hint,
  children,
  grow = false,
}: {
  label: ReactNode;
  hint?: ReactNode;
  children: ReactNode;
  grow?: boolean;
}) {
  return (
    <Box
      component="label"
      sx={{
        display: 'flex',
        flexDirection: 'column',
        gap: 0.75,
        flex: grow ? '2 1 280px' : '1 1 220px',
        minWidth: 0,
      }}
    >
      <Typography variant="subtitle2" component="span" color="text.primary">
        {label}
      </Typography>
      {children}
      {hint !== undefined && (
        <Typography variant="caption" component="span" color="text.secondary">
          {hint}
        </Typography>
      )}
    </Box>
  );
}

// ---------------------------------------------------------------------------------------------------
// StateBlock (MD3 Alert / Loading / Empty State)
// ---------------------------------------------------------------------------------------------------

export type StateTone = 'empty' | 'loading' | 'error' | 'success' | 'warning' | 'info';

export function StateBlock({
  tone,
  title,
  description,
  actions,
  onDismiss,
  dismissLabel = '关闭',
  role,
  inline = false,
}: {
  tone: StateTone;
  title?: string;
  description?: ReactNode;
  actions?: ReactNode;
  onDismiss?: () => void;
  dismissLabel?: string;
  role?: 'alert' | 'status' | 'none';
  inline?: boolean;
}) {
  if (!inline && (tone === 'success' || (onDismiss && tone === 'info'))) {
    return <Feedback tone={tone} title={title} message={description ?? title} actions={actions} />;
  }

  if (tone === 'empty') {
    return (
      <Paper
        variant="outlined"
        role={role === 'none' ? undefined : role}
        sx={{
          p: inline ? 3 : 4.5,
          textAlign: 'center',
          borderRadius: 4,
          borderStyle: 'dashed',
          bgcolor: (theme) => theme.md3.surfaceContainerLow,
          mb: inline ? 0 : 2,
        }}
      >
        <Stack spacing={1.25} sx={{ alignItems: "center" }}>
          <Box sx={{ color: 'primary.main', display: 'inline-flex' }}>
            <SpikeMark />
          </Box>
          {title && <Typography variant="subtitle1">{title}</Typography>}
          {description && (
            <Typography variant="body2" color="text.secondary" sx={{ maxWidth: 460 }}>
              {description}
            </Typography>
          )}
          {actions && (
            <Stack direction="row" spacing={1} sx={{ pt: 1 }}>
              {actions}
            </Stack>
          )}
        </Stack>
      </Paper>
    );
  }

  if (tone === 'loading') {
    return (
      <Paper
        variant="outlined"
        role={role === 'none' ? undefined : (role ?? 'status')}
        sx={{
          p: 2.5,
          borderRadius: 3,
          bgcolor: (theme) => theme.md3.surfaceContainerLow,
          mb: inline ? 0 : 2,
        }}
      >
        <Stack direction="row" spacing={1.5} sx={{ alignItems: "center" }}>
          <CircularProgress size={20} />
          <Box sx={{ minWidth: 0, flex: 1 }}>
            {title && <Typography variant="subtitle2">{title}</Typography>}
            {description && (
              <Typography variant="body2" color="text.secondary">
                {description}
              </Typography>
            )}
          </Box>
          {actions}
        </Stack>
      </Paper>
    );
  }

  return (
    <Alert
      severity={tone}
      role={role === 'none' ? undefined : role}
      sx={{ mb: inline ? 0 : 2, alignItems: 'flex-start' }}
      action={
        onDismiss ? (
          <IconButton size="small" color="inherit" aria-label={dismissLabel} onClick={onDismiss}>
            <X size={16} />
          </IconButton>
        ) : undefined
      }
    >
      {title && <AlertTitle>{title}</AlertTitle>}
      {description && <Box sx={{ wordBreak: 'break-word' }}>{description}</Box>}
      {actions && (
        <Stack direction="row" spacing={1} sx={{ mt: 1, flexWrap: "wrap" }} useFlexGap>
          {actions}
        </Stack>
      )}
    </Alert>
  );
}

// ---------------------------------------------------------------------------------------------------
// Chip (MD3 Status Chip)
// ---------------------------------------------------------------------------------------------------

export function Chip({
  tone = 'neutral',
  title,
  children,
}: {
  tone?: 'neutral' | 'success' | 'warning' | 'error' | 'primary';
  title?: string;
  children: ReactNode;
}) {
  const colorMap = {
    neutral: 'default',
    success: 'success',
    warning: 'warning',
    error: 'error',
    primary: 'primary',
  } as const;

  return (
    <MuiChip
      size="small"
      variant={tone === 'neutral' ? 'outlined' : 'filled'}
      color={colorMap[tone]}
      label={children}
      title={title}
    />
  );
}
