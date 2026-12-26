/**
 * The shell's shared surfaces.
 *
 * `DESIGN.md` (repository root) is the token document these components render. Every colour, radius, shadow
 * and type step used here is a CSS custom property defined ONCE in `styles.css`; no hex value appears in this
 * file, and none should appear in any component that uses it.
 *
 * There are deliberately only a handful of pieces, because the point of this sample is that STRUCTURE does
 * the work rather than a component library (this repository adds no dependencies):
 *
 *  * `PageHeader` — one shape for a page: serif display title, a description line, the page's own actions.
 *  * `Card` — one shape for a block of content, so a page is a single scrollable column of cards rather
 *    than a wall of raw form controls.
 *  * `Field` — label above the control, guidance beneath it. The old panels interleaved labels, controls
 *    and hints in one wrapping flex row, which is the single most common readability defect they had.
 *  * `StateBlock` — ONE treatment for empty, loading, error, success, warning and info. This is the part
 *    the Halo console does best and this application did worst: an error used to be a line of text at the
 *    top of a panel, or a `title` tooltip on a badge, neither of which is where the user is looking.
 *  * `Chip` — a small status token for the top bar (save state, backup state, index issues).
 *  * `Icon` / `SpikeMark` — inline SVG only. No icon package is installed, and `DESIGN.md`'s
 *    radial-spike mark is described there as an inline SVG brand glyph rather than a token.
 */

import type { ReactNode } from 'react';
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

export function Icon({ name }: { name: IconName }) {
  const Glyph = LUCIDE_ICONS[name];
  return <Glyph className="icon" size={17} strokeWidth={1.75} aria-hidden="true" />;
}

/** The Anthropic radial-spike mark, as `DESIGN.md`'s "Decorative Depth" section describes it. */
export function SpikeMark({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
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
// Page header
// ---------------------------------------------------------------------------------------------------

export function PageHeader({
  title,
  description,
  actions,
  level = 1,
}: {
  /** Usually a string. The editor passes the read-only title input so its copy behaviour is unchanged. */
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  /** Embedded settings panels are sections of the page, not a second page heading. */
  level?: 1 | 2;
}) {
  const Heading = level === 1 ? 'h1' : 'h2';
  return (
    <header className={`page-header${level === 2 ? ' page-header--section' : ''}`}>
      <div className="page-header-text">
        <Heading className="page-title">{title}</Heading>
        {description !== undefined && <p className="page-lede">{description}</p>}
      </div>
      {actions && <div className="page-header-actions">{actions}</div>}
    </header>
  );
}

// ---------------------------------------------------------------------------------------------------
// Card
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
  const head = title !== undefined || actions !== undefined;
  return (
    <section className={`card ${className}`.trim()} id={id}>
      {head && (
        <header className="card-head">
          <div className="card-head-text">
            {title !== undefined && <h2 className="card-title">{title}</h2>}
            {description !== undefined && <p className="card-desc">{description}</p>}
          </div>
          {actions && <div className="card-head-actions">{actions}</div>}
        </header>
      )}
      <div className="card-body">{children}</div>
    </section>
  );
}

// ---------------------------------------------------------------------------------------------------
// Field: label above, control, guidance beneath.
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
  /** A wider column, for a path or a URL. */
  grow?: boolean;
}) {
  return (
    <label className={`field${grow ? ' field--grow' : ''}`}>
      <span className="field-label">{label}</span>
      {children}
      {hint !== undefined && <span className="field-hint">{hint}</span>}
    </label>
  );
}

// ---------------------------------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------------------------------

export type StateTone = 'empty' | 'loading' | 'error' | 'success' | 'warning' | 'info';

/** The default ARIA role per tone. An error is announced; a settled state is only reported. */
const STATE_ROLE: Record<StateTone, 'alert' | 'status' | undefined> = {
  empty: undefined,
  loading: 'status',
  error: 'alert',
  success: 'status',
  warning: 'alert',
  info: 'status',
};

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
  /** Optional: a notice that is a single sentence reads better without a heading. */
  title?: string;
  description?: ReactNode;
  actions?: ReactNode;
  onDismiss?: () => void;
  dismissLabel?: string;
  /** Overrides the tone's default role, for the few places the old markup was explicit about it. */
  role?: 'alert' | 'status' | 'none';
  /** A block inside a card rather than a page-level statement. */
  inline?: boolean;
}) {
  // Only ephemeral success / dismissible info banners route to the 5-second toast.
  // Errors and warnings ALWAYS stay visible inline on the page until resolved or dismissed.
  if (!inline && (tone === 'success' || (onDismiss && tone === 'info'))) {
    return <Feedback tone={tone} title={title} message={description ?? title} actions={actions} />;
  }
  const resolved = role === 'none' ? undefined : (role ?? STATE_ROLE[tone]);
  return (
    <div className={`state state--${tone}${inline ? ' state--inline' : ''}`} role={resolved}>
      <span className="state-icon" aria-hidden="true">
        {tone === 'loading' ? <span className="spinner" /> : tone === 'empty' ? <SpikeMark /> : STATE_GLYPH[tone]}
      </span>
      <div className="state-body">
        {title !== undefined && <p className="state-title">{title}</p>}
        {description !== undefined && <div className="state-desc">{description}</div>}
        {actions && <div className="state-actions">{actions}</div>}
      </div>
      {onDismiss && (
        <button
          type="button"
          className="state-dismiss"
          onClick={onDismiss}
          aria-label={dismissLabel}
          title={dismissLabel}
        >
          {dismissLabel}
        </button>
      )}
    </div>
  );
}

const STATE_GLYPH: Record<Exclude<StateTone, 'empty' | 'loading'>, string> = {
  error: '!',
  success: '✓',
  warning: '!',
  info: 'i',
};

// ---------------------------------------------------------------------------------------------------
// Chip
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
  return (
    <span className={`chip chip--${tone}`} title={title}>
      {children}
    </span>
  );
}
