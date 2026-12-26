// The typed boundary between the workbench and the Rust command surface.
//
// Every type here mirrors a `#[tauri::command]` in `src-tauri/src/commands.rs`. Keeping them in one
// module means a change to the Rust shape breaks the TypeScript build rather than producing a runtime
// `undefined`, which is the only kind of failure this boundary can actually have.
//
// One thing the types deliberately encode: `SaveView.saved` is false for a conflict. A caller that
// checks `saved` cannot mistake "refused to write" for "saved", which is the worst possible failure
// for an editor.

import { invoke } from '@tauri-apps/api/core';

/** The failing shape every command returns. */
export interface CommandError {
  code: string;
  message: string;
  /** True when the user can resolve it, so the UI offers a fix rather than printing a message. */
  actionable: boolean;
  hint: string | null;
}

export type ContentKind = 'article' | 'page' | 'knowledge';

export type WipState = 'draft' | 'published_wip' | 'finished' | 'finished_with_history';

export type WipTransition = 'save_as_draft' | 'publish_wip' | 'unpublish_wip' | 'finish';

/** The observed state of a file: a content hash and its size. */
export interface FileRevision {
  hash: string;
  size: number;
}

export interface AppInfo {
  name: string;
  version: string;
  site_template_version: string;
}

export type AliasPolicy = 'redirect' | 'canonical_only' | 'disabled';

/**
 * The effect the PUBLISHED SITE uses between two navigations.
 *
 * It is part of the site's configuration rather than of this application's local storage, and that is
 * the point: the thing that animates is the reader's browser, so a value this window kept to itself
 * could never reach it. `rise` settles the new page up into place, `dissolve` cross-fades, `none`
 * switches instantly.
 */
export type PageTransition = 'rise' | 'dissolve' | 'none';

export interface SeoSettings {
  allow_indexing: boolean;
  engines: string[];
  keywords?: string;
  html_injection?: string;
}

export interface FilingSettings {
  icp: string;
  icpUrl: string;
  police: string;
  policeUrl: string;
  moe: string;
  moeUrl: string;
}

export interface AuthorSettings {
  name: string;
  bio: string;
  avatar: string;
  [key: string]: unknown;
}

export interface SocialContact {
  label: string;
  url: string;
  /** Public account/contact ID, not a secret. */
  id?: string;
  /**
   * A platform key from `socialPlatforms.ts`.
   *
   * It is the whole contract between the form and the template: the site looks the key up to decide
   * which glyph to draw. Optional, because a contact typed by hand — or saved by a build that predates
   * the catalogue — has no glyph and must still render as text rather than disappear.
   */
  icon?: string;
  [key: string]: unknown;
}

export interface HeroSettings {
  /** Empty means the homepage title follows the site name. */
  title: string;
  [key: string]: unknown;
}

export interface HomepageSettings {
  cover: string;
  githubUsername: string;
  showBlogHeatmap: boolean;
  showGithubHeatmap: boolean;
  [key: string]: unknown;
}

export interface SiteSettings {
  name: string;
  description: string;
  url: string;
  base: string;
  language: string;
  author: AuthorSettings;
  social: SocialContact[];
  hero: HeroSettings;
  homepage?: HomepageSettings;
  articleDisplayCount: number;
  archiveDisplayCount: number;
  categoryDisplayCount: number;
  tagDisplayCount: number;
  aliasPolicy: AliasPolicy;
  pageTransition: PageTransition;
  seo: SeoSettings;
  filing: FilingSettings;
}

export interface SiteSettingsView {
  settings: SiteSettings;
  revision: FileRevision | null;
}

export interface NavigationItem {
  id: string;
  label: string;
  href: string;
  icon: string;
  visible: boolean;
  builtin: boolean;
}

export interface NavigationView {
  items: NavigationItem[];
  revision: FileRevision | null;
}

export interface SaveSiteSettingsView {
  settings: SiteSettings;
  revision: FileRevision;
  changed: boolean;
}

export interface ProjectView {
  /**
   * Templates the safe upgrade SKIPPED because the user had edited them.
   *
   * The command still reports them and `AppState` still writes each one to the run log — that is
   * where the owner asked for them to be readable, instead of as a banner on the pages. The field is
   * therefore absent from the window's rendering on purpose rather than by oversight, and a caller
   * that needs to surface it has the data here.
   */
  template_warnings?: string[];
  path: string;
  name: string;
  opened_at: string;
  is_veloct_project: boolean;
  has_git: boolean;
}

export interface RibbonEntry {
  created_at?: string;
  kind: ContentKind;
  id: string;
  slug: string;
  title: string;
  summary: string | null;
  wip_state: WipState;
  updated_at: string;
  category: string | null;
  tags: string[];
  is_buildable: boolean;
  route: string;
}

export interface DocumentView {
  kind: ContentKind;
  id: string;
  slug: string;
  title: string;
  summary: string | null;
  wip: boolean;
  wip_publish: boolean;
  wip_ever_published: boolean;
  wip_state: WipState;
  created_at: string;
  updated_at: string;
  /** The whole file, so the editor round-trips unknown frontmatter keys and body formatting. */
  source: string;
  body: string;
  /** The token the next save must present. */
  revision: FileRevision;
  is_buildable: boolean;
  route: string;
  diagnostics: string[];
  matches_disk: boolean;
}

export interface IndexView {
  entries: RibbonEntry[];
  issues: string[];
  is_buildable: boolean;
}

export type SaveStatus = 'saved' | 'unchanged' | 'conflict';

export type ConflictKind =
  | 'external_modification'
  | 'slug_taken'
  | 'identity_changed'
  | 'unparsable';

export interface SaveView {
  status: SaveStatus;
  /** False for a conflict, so a caller cannot mistake a refusal for a save. */
  saved: boolean;
  revision: FileRevision | null;
  source: string | null;
  conflict_kind: ConflictKind | null;
  conflict_message: string | null;
  /** The text currently on disk, so the editor can offer a comparison instead of losing work. */
  disk_source: string | null;
  diagnostics: string[];
}

export type PreviewState =
  | { state: 'stopped' }
  | { state: 'starting'; port: number; pid: number }
  | { state: 'running'; port: number; pid: number; restarts: number }
  | { state: 'crashed'; port: number; reason: string; restarts: number; will_retry: boolean }
  | { state: 'exited'; restarts: number };

export interface PreviewView {
  site: PreviewState;
  works: PreviewState;
  site_url: string | null;
  works_url: string | null;
}

/**
 * Whether an error came from a command or from the transport.
 *
 * A rejected `invoke` with an unrecognised value would otherwise be printed as `[object Object]`, and
 * an error nobody can read is an error nobody can fix.
 */
export function asCommandError(error: unknown): CommandError {
  if (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    'message' in error
  ) {
    const candidate = error as Partial<CommandError>;
    return {
      code: String(candidate.code),
      message: String(candidate.message),
      actionable: Boolean(candidate.actionable),
      hint: candidate.hint ?? null,
    };
  }
  return {
    code: 'UNKNOWN',
    message: error instanceof Error ? error.message : String(error),
    actionable: false,
    hint: null,
  };
}

/** One line an error can be shown as. */
export function describeError(error: unknown): string {
  const command = asCommandError(error);
  return command.hint ? `${command.message} (${command.hint})` : command.message;
}

export interface LogEntryView {
  timestamp: string;
  level: 'info' | 'warning' | 'error';
  category: string;
  /** The category's label, so the page keeps no table of its own in step with the Rust side. */
  category_label: string;
  message: string;
  fields: Record<string, string>;
}

export interface LogPage {
  entries: LogEntryView[];
  total: number;
  info: number;
  warning: number;
  error: number;
  /** Every category present, so the filter is built from what actually happened. */
  categories: string[];
}

/** What a publish produced (handoff.md sections 14 and 19.3). */
export interface PublishView {
  release_id: string;
  /** Whether the release is anchored by a commit and a tag. */
  anchored: boolean;
  /** Why it is not anchored, when it is not. */
  anchor_error: string | null;
  commit_sha: string | null;
  tag_name: string | null;
  /** False when nothing changed and the existing head was tagged. */
  committed: boolean;
  changed_files: number;
  routes: number;
  fingerprint: string | null;
  /** The build's output tail, so a failure is explained rather than just reported. */
  build_log: string;
}

/**
 * How the one-click `npm install` for the project's `site/` is going.
 *
 * Mirrors `SiteInstallState` on the Rust side (`src-tauri/src/state.rs`), tagged by `state` so the
 * window switches on one field rather than on a set of booleans that could disagree.
 */
export type SiteInstallState =
  | { state: 'idle' }
  | { state: 'running'; pid: number; started_at: string }
  | { state: 'succeeded'; exit_code: number; finished_at: string }
  | {
      state: 'failed';
      /** `null` when the code was not reportable, which is NOT the same as 0. */
      exit_code: number | null;
      finished_at: string;
      reason: string;
    }
  | { state: 'cancelled'; finished_at: string };

/** The install's state plus everything the panel needs to show it. */
export interface SiteInstallView {
  state: SiteInstallState;
  /** The installer's output tail. This is what keeps a minutes-long install from being a frozen UI. */
  output_tail: string;
  /**
   * The npm the install uses, or `null` when this machine has none.
   *
   * `null` is why the panel can explain instead of offering a button that cannot work: npm is NOT
   * bundled (Veloct bundles the Node runtime, not npm), so the one-click install needs a system npm.
   */
  npm: string | null;
  /** Where the install runs: the same `<project>/site` the build looks in. */
  site_dir: string;
  /** Whether `site/node_modules/astro` exists — the exact check the build makes. */
  astro_ready: boolean;
}

/** One release on disk. */
export interface ReleaseView {
  release_id: string;
  created_at: string;
  build_fingerprint: string;
  commit_sha: string | null;
  tag_name: string | null;
  /** Whether the tag still resolves to the commit the publish record names. */
  tag_resolves: boolean;
  routes: number;
  created_from_release_id: string | null;
}

/** One attachment (handoff.md section 13). */
export interface AttachmentView {
  id: string;
  original_name: string;
  content_hash: string;
  size_bytes: number;
  cache_path: string;
  storage_target_id: string;
  storage_namespace: string;
  remote_url: string | null;
  remote_key: string | null;
  /** The three independent axes, kept separate (section 13.1). */
  upload_status: string;
  reference_status: string;
  cache_status: string;
  last_error: string | null;
  created_at: string;
  /** How many documents cite it, so the UI can warn before a removal. */
  reference_count: number;
}

export interface AddAttachmentView {
  attachment: AttachmentView;
  /** Whether the bytes were already present for this target and namespace. */
  outcome: 'added' | 'reused';
  /** The Markdown to insert. Built by the Rust side so there is one place that formats the URL. */
  markdown: string;
}

export interface AttachmentOrphans {
  /** Safe to drop: every condition in section 13.2.4 holds. */
  safe: AttachmentView[];
  /** Needs the user to decide, because a condition does not hold. */
  needs_confirmation: AttachmentView[];
}

/** A path left out of an archive, with the reason (handoff.md section 17.1). */
export interface SkippedPathView {
  path: string;
  reason: string;
}

/** What a backup produced. */
export interface BackupOutcomeView {
  archive_path: string;
  archive_bytes: number;
  archive_sha256: string;
  file_count: number;
  total_bytes: number;
  skipped: SkippedPathView[];
  /** Findings by PATH and KIND. The value is never sent, so it cannot be shown by mistake. */
  secret_findings: string[];
  /** Whether a finding blocks an upload (section 17.3). The local archive is still usable. */
  needs_acknowledgement: boolean;
  history_note: string | null;
  created_at: string;
}

export interface BackupArchiveView {
  path: string;
  file_name: string;
  bytes: number;
  created_at: string;
  file_count: number;
  trigger: string;
  secret_findings: number;
}

/** A restore plan. Nothing has been replaced when this exists (section 17.10). */
export interface RestorePlanView {
  mode: string;
  archive_path: string;
  file_count: number;
  total_bytes: number;
  will_apply: string[];
  will_preserve: SkippedPathView[];
  needs_publish_afterwards: boolean;
  credentials_to_rebind: string[];
  history_note: string | null;
  summary: string;
}

export interface StagedRestoreView {
  plan: RestorePlanView;
  staging_directory: string;
}

export interface RestoreAppliedView {
  mode: string;
  files_written: number;
  total_bytes: number;
  preserved: string[];
  replaced: string[];
  needs_index_rebuild: boolean;
  working_tree_changed: boolean;
  credentials_to_rebind: string[];
  summary: string;
}

/** One configured cloud backup target (handoff.md section 17.4). */
export interface CloudBackupTargetView {
  id: string;
  /** `github` or `s3`. */
  kind: string;
  /** The user-facing label for the kind. */
  label: string;
  /** GitHub: `owner/repo`. S3: the bucket. */
  location: string;
  prefix: string | null;
  retention: number;
  /** Whether the user has confirmed the target is private (section 17.2). */
  private_confirmed: boolean;
  enabled: boolean;
  /** The HANDLE, never a value (section 12). */
  credential_ref: string | null;
  has_credential: boolean;
  /** S3: the access key ID, which is an identifier and not a secret. */
  access_key: string | null;
  /** S3: the endpoint, when one is configured. */
  endpoint: string | null;
  /** S3: the region. */
  region: string | null;
  /** Whether this build has an adapter for the kind. */
  implemented: boolean;
  unimplemented_reason: string | null;
  /** Why a run would refuse this target, when it would (section 17.2). */
  refusal_reason: string | null;
}

/** One target's result in a cloud run (section 17.7). */
export interface TargetUploadOutcome {
  target_id: string;
  succeeded: boolean;
  /** Deliberately not attempted — not selected, disabled, or refused. Nothing to retry. */
  skipped: boolean;
  error: string | null;
  /** How many archives the target holds after its retention ran (section 17.6). */
  kept: number;
}

export interface CloudBackupRunView {
  archive_path: string;
  archive_sha256: string;
  archive_bytes: number;
  created_at: string;
  trigger: string;
  targets: TargetUploadOutcome[];
  all_succeeded: boolean;
  /** No target stored the backup, whether they failed or none was attempted. */
  nothing_stored: boolean;
  summary: string;
  /** Whether the run could be recorded in the index, and why not when it could not. */
  index_note: string | null;
}

export interface CloudBackupResultView {
  /** The local archive, which exists whether or not any upload happened (section 17.3). */
  backup: BackupOutcomeView;
  /** Absent when a secret finding blocked the upload. */
  run: CloudBackupRunView | null;
  blocked_by_finding: boolean;
  blocked_reason: string | null;
}

/** One configured deployment target (handoff.md sections 10 and 14). */
export interface TargetView {
  id: string;
  kind: string;
  kind_label: string;
  enabled: boolean;
  /** Whether this kind needs the user to upload by hand (ADR-0012, section 14.11). */
  manual: boolean;
  /** The Cloudflare account id, kept apart from the project name (section 14.2). */
  account_id: string | null;
  project: string | null;
  works_project: string | null;
  works_origin: string | null;
  /** The HANDLE, never a value (section 12). */
  credential_ref: string | null;
  has_credential: boolean;
}

export interface TargetListView {
  enabled: boolean;
  targets: TargetView[];
}

/** One target's outcome. `partial` means one sub-target succeeded and the other did not. */
export interface TargetResultView {
  target_id: string;
  kind: string;
  status: string;
  main_status: string;
  main_detail: string | null;
  works_status: string | null;
  works_detail: string | null;
  needs_attention: boolean;
  works_origin: string | null;
}

export interface DeployOutcomeView {
  release_id: string;
  targets: TargetResultView[];
  all_succeeded: boolean;
  needing_attention: string[];
  pushed_files: number;
  started_at: string;
  finished_at: string | null;
  /** Section 15.2: the SEO push is a separate task with its own state. */
  seo_state: string;
}

/** One configured storage target (handoff.md sections 13.10-13.13). */
export interface S3Policy {
  access_style: 'auto' | 'path' | 'virtual_hosted';
  rename: 'legacy' | 'original' | 'uuid' | 'timestamp' | 'original_random' | 'date_random' | 'date_time_random' | 'random' | 'custom';
  duplicate: 'legacy_reuse' | 'random_alphanumeric' | 'random_alphabetic' | 'error';
  random_length: number;
  filename_template: string;
  url_suffixes: Array<{ extensions: string; suffix: string }>;
  thumbnail: string;
}

export interface StorageTargetView {
  id: string;
  name: string;
  kind: string;
  /** Whether this build has an adapter for the kind. */
  implemented: boolean;
  /** Why not, when it does not, so the window can say what to use instead. */
  unimplemented_reason: string | null;
  path_prefix: string | null;
  public_url_prefix: string;
  repository: string | null;
  branch: string | null;
  /** S3: Endpoint, Region and Bucket, so a form can show what it saved (section 13.11). Blank endpoint means AWS. */
  endpoint: string | null;
  region: string | null;
  bucket: string | null;
  /** S3: the access key ID, which is an identifier and not a secret. */
  access_key: string | null;
  /**
   * Lsky Pro: the instance address (section 13.12).
   *
   * Present for the same reason the S3 fields above are: a form that cannot see what it saved would submit
   * nothing for this field on the next save and silently break a working target.
   */
  instance: string | null;
  /** The HANDLE, never a value (section 12). */
  credential_ref: string | null;
  has_credential: boolean;
  hidden_from_upload?: boolean;
  upload_priority?: number;
  s3_policy?: S3Policy | null;
}

/**
 * One storage KIND's adapter status (handoff.md sections 13.10-13.13).
 *
 * A fact about this build rather than about a project: no target id, no credential handle. This is what lets
 * the window report PROCESSING.md §5.3/§5.4's gap before any target of that kind has been saved.
 */
export interface StorageKindView {
  /** The stored spelling, exactly what `saveStorageTarget` accepts back as `kind`. */
  kind: string;
  /** Whether this build has an adapter for the kind. */
  implemented: boolean;
  /** Why not, in the build's own words, when it does not. Never softened. */
  unimplemented_reason: string | null;
}

/** What an upload produced (section 13.3). */
export interface UploadView {
  attachment: AttachmentView;
  /** Whether the remote object already existed for this dedup key (section 13.4). */
  reused: boolean;
  remote_url: string;
  remote_key: string;
}

/**
 * What an explicit remote cleanup produced (section 13.8).
 *
 * The attachment is still in the pool: section 13.8 removes the REMOTE object, not the user's record of the
 * file, so the cached bytes and the reference records stay and the attachment may be uploaded again.
 */
export interface RemoteDeleteView {
  attachment: AttachmentView;
  /** The target the object was ACTUALLY on, read from its record rather than from the caller's claim. */
  storage_target_id: string;
  key: string;
  public_url: string;
}

export interface UploadEligibility {
  can_upload: boolean;
  upload_status: string;
  reason: string | null;
}

export interface AttachmentSyncSettings { target_ids: string[] }
export interface AttachmentMessage { attachment_id: string; target_id: string; url: string | null; message: string }
export interface AttachmentMessages { upload_errors: AttachmentMessage[]; health_errors: AttachmentMessage[]; checked_at: string | null }
export interface SyncAttempt { target_id: string; url: string | null; reused: boolean; error: string | null }

/** One recorded remote object. */
export interface ObjectView {
  content_hash: string;
  storage_namespace: string;
  dedup_key: string;
  key: string;
  url: string;
  bytes: number;
  /** The target the object is ACTUALLY on, so `deleteRemoteObject` can name it. */
  storage_target_id: string;
}

/** The automatic backup rule's state (handoff.md section 17.5). */
export interface AutoBackupStateView {  tracker: {
    last_change_seconds: number;
    changed_since_backup: boolean;
    idle_seconds: number;
  };
  /** `no_change`, `waiting` or `due`. */
  decision: { decision: string; remaining_seconds?: number };
  /** A phrase for the UI rather than the caller assembling one. */
  description: string;
  idle_seconds: number;
  /** Section 17.6: three per cloud target by default. */
  cloud_retention: number;
  /** Whether a secret finding is waiting for acknowledgement (section 17.3). */
  needs_acknowledgement: boolean;
}

/** How a work's files arrived (handoff.md section 10.2). */
export interface WorkSourceView {
  kind: 'zip' | 'folder';
  original_name: string;
}

/**
 * A work's metadata, verbatim from `work.json` (handoff.md section 10.1).
 *
 * This is the truth source rather than a projection of one, so `updateWork` sends it back whole:
 * a field the window does not understand is still preserved because the window round-trips the
 * object it read.
 */
export interface WorkMetadataView {
  id: string;
  slug: string;
  title: string;
  author: string;
  summary: string;
  completed_at: string | null;
  imported_at: string;
  source: WorkSourceView;
  entry: string;
  tags: string[];
  cover: string | null;
  screenshot: string | null;
  size_bytes: number;
  notes: string;
}

/** One work, as the window sees it. */
export interface WorkView {
  metadata: WorkMetadataView;
  /** Whether `site/` exists at all. */
  has_body: boolean;
  file_count: number;
  /** Whether the build will emit anything for this work. */
  is_servable: boolean;
  /** Whether a poster image exists on disk right now. */
  has_screenshot: boolean;
  /** The poster route the build emits, or null when there is no poster. */
  screenshot_url: string | null;
  /** The poster exists but `work.json` names a different path, so the two disagree. */
  screenshot_drift: boolean;
}

export interface WorksListView {
  works: WorkView[];
  /** How many works the build will actually emit. */
  servable: number;
}

/** Section 10.1's size warning, which never changes the truth source. */
export interface WorkImportWarningView {
  total_bytes: number;
  threshold: number;
  message: string;
}

/** What an import WILL do, produced without writing anything. */
export interface WorkImportPlanView {
  title: string;
  slug: string;
  id: string;
  entry: string;
  file_count: number;
  total_bytes: number;
  metadata: WorkMetadataView;
  skipped_directories: string[];
  stripped_prefix: string | null;
  /** Images the source carries that Veloct will NOT use as the poster. */
  unused_images: string[];
  warning: WorkImportWarningView | null;
  /** Why the import cannot proceed, when it cannot. */
  blocked_reason: string | null;
}

export interface WorkImportOutcomeView {
  work: WorkView;
  files_written: number;
  total_bytes: number;
  directory: string;
  slug: string;
  warning: WorkImportWarningView | null;
}

/** How a chosen file's source reached us, decided by what the path IS. */
export interface WorkImportSourceView {
  kind: 'zip' | 'folder';
  path: string;
  name: string;
}

// ---------------------------------------------------------------------------------------------
// The network image browser (handoff.md section 13.14).
//
// The shape mirrors `veloct-attach::network`. `ImageResultView` round-trips: the window sends a
// chosen result BACK to `chooseNetworkImage`, which is why every field it carries is declared here.
// ---------------------------------------------------------------------------------------------

/** A provider of free network images. */
export type ImageSourceName = 'unsplash' | 'pexels' | 'pixabay';

/** One source as the window sees it (`network_image_sources`). */
export interface NetworkImageSourceView {
  /** The stored spelling, exactly what the commands take back. */
  source: ImageSourceName;
  label: string;
  /** Whether this build can search it. */
  implemented: boolean;
  /** Why not, in the provider's own terms, when it cannot. */
  unimplemented_reason: string | null;
  needs_key: boolean;
  /** Whether a key is STORED. Never the value (section 12.1). */
  has_key: boolean;
  /** What the provider requires of a page that shows its image. */
  attribution_rule: string;
  /** The sentence to show before a search, including what a network image costs the user. */
  notice: string;
  /** `required`, `permitted` or `forbidden`: the provider's stance on embedding its URLs. */
  hotlink: string;
  /**
   * Whether leaving the credit line OUT of the document is the user's choice.
   *
   * Derived in Rust from the provider's own terms, so the window never decides it. False for Unsplash,
   * whose API Guidelines make crediting a condition of use.
   */
  attribution_optional: boolean;
  default_per_page: number;
  max_per_page: number;
}

/** One result from a search. Round-trips back through `chooseNetworkImage`. */
export interface ImageResultView {
  source: ImageSourceName;
  source_id: string;
  url: string;
  thumbnail_url: string;
  width: number;
  height: number;
  author: string;
  licence: string | null;
  source_page: string | null;
  /** The author's own profile page, which Unsplash's attribution rule links to. */
  author_url: string | null;
  /** The provider's OWN description, which is the alt fallback before a generated line. */
  alt: string | null;
  /** Unsplash's download-report endpoint. `null` for a source with no such obligation. */
  download_location: string | null;
}

/** A chosen network image, ready to be written. */
export interface NetworkImageChoiceView {
  source: ImageSourceName;
  source_id: string;
  url: string;
  alt: string | null;
  /** The credit line, when one applies. */
  attribution: string | null;
}

/** One curated Unsplash topic, as the strip shows it (`network_image_topics`). */
export interface NetworkImageTopicView {
  /** Unsplash's stable id, which `browseNetworkTopicPhotos` takes. */
  id: string;
  /** The addressable form, which the same command also accepts. */
  slug: string;
  title: string;
  /** `featured` | `visible` | `hidden` | `removed`. */
  visibility: string;
  /** How many photos the topic holds, as the provider reports it. */
  total_photos: number;
  /** `null` when the provider sent nothing, or only whitespace. */
  description: string | null;
}

/** What a search returned. */
export interface ImageSearchView {
  source: ImageSourceName;
  label: string;
  query: string;
  results: ImageResultView[];
  has_more: boolean;
  /** How many results were dropped as unusable, so a short list is explained. */
  dropped: number;
  attribution_rule: string;
  /** Whether leaving the credit line OUT of the document is the user's choice. */
  attribution_optional: boolean;
}

/** What a choice produced. */
export interface NetworkImageChoiceResultView {
  choice: NetworkImageChoiceView;
  /** The Markdown to insert, credit line included when there is one. */
  markdown: string;
  attribution: string | null;
  /**
   * `true`/`false` for a source that REQUIRES a download report, `null` where the provider states no
   * such obligation. Unsplash requires one; Pexels does not.
   */
  download_reported: boolean | null;
  /** Why the report did not happen, when it did not. The image is still usable. */
  download_note: string | null;
}

/**
 * What a storage target MAY be saved with, as the form holds it.
 *
 * One type for both `saveStorageTarget` and `validateStorageTarget`, because the two must be asked the same
 * question: a validation that judged a different object than the save would be a rule about nothing.
 */
export interface StorageTargetRequestOptions {
  hiddenFromUpload?: boolean;
  uploadPriority?: number;
  s3Policy?: S3Policy;
  id: string;
  name: string;
  kind: string;
  pathPrefix?: string | undefined;
  publicUrlPrefix?: string | undefined;
  repository?: string | undefined;
  branch?: string | undefined;
  /** S3: Endpoint, Region and Bucket (section 13.11). Blank endpoint means AWS. */
  endpoint?: string | undefined;
  region?: string | undefined;
  bucket?: string | undefined;
  /** S3: the access key ID, which is an identifier rather than a secret. */
  accessKey?: string | undefined;
  /** Lsky Pro: the instance address — its host, or the full API address (section 13.12). */
  instance?: string | undefined;
  /** Written to the OS store; omitted or empty leaves the stored one alone. */
  credential?: string | undefined;
}

/** The wire shape of one storage-target request, built ONCE for the validate and the save commands. */
function storageTargetRequest(options: StorageTargetRequestOptions) {
  return {
    id: options.id,
    name: options.name,
    kind: options.kind,
    path_prefix: options.pathPrefix ?? null,
    public_url_prefix: options.publicUrlPrefix ?? null,
    repository: options.repository ?? null,
    branch: options.branch ?? null,
    endpoint: options.endpoint ?? null,
    region: options.region ?? null,
    bucket: options.bucket ?? null,
    access_key: options.accessKey ?? null,
    hidden_from_upload: options.hiddenFromUpload ?? false,
    upload_priority: options.uploadPriority ?? 0,
    s3_policy: options.s3Policy ?? null,
    instance: options.instance ?? null,
    credential: options.credential ?? null,
  };
}

export type KnowledgeProvider = 'yuque' | 'feishu';
export interface KnowledgeOutlineNode { id: string; title: string; url: string | null; children: KnowledgeOutlineNode[] }
export interface LinkedKnowledge { id: string; name: string; provider: KnowledgeProvider; source_url: string; nodes: KnowledgeOutlineNode[]; synced_at: string; has_credential: boolean }
export interface LinkedKnowledgeView { items: LinkedKnowledge[]; revision: FileRevision | null }
export interface LinkKnowledgeInput { name: string; provider: KnowledgeProvider; source_url: string; token?: string; app_id?: string; app_secret?: string }

export const api = {
  linkedKnowledge: () => invoke<LinkedKnowledgeView>('linked_knowledge'),
  linkKnowledge: (input: LinkKnowledgeInput, baseline: FileRevision | null) => invoke<LinkedKnowledgeView>('link_knowledge', { input, baseline }),
  refreshLinkedKnowledge: (id: string, baseline: FileRevision | null) => invoke<LinkedKnowledgeView>('refresh_linked_knowledge', { id, baseline }),
  unlinkKnowledge: (id: string, baseline: FileRevision | null) => invoke<LinkedKnowledgeView>('unlink_knowledge', { id, baseline }),
  openLinkedKnowledge: (id: string, nodeId: string | null = null) => invoke<void>('open_linked_knowledge', { id, nodeId }),
  appInfo: () => invoke<AppInfo>('app_info'),

  nowRfc3339: () => invoke<string>('now_rfc3339'),

  openProject: (path: string) => invoke<ProjectView>('open_project', { path }),

  createProject: (options: {
    path: string;
    name: string;
    defaultAuthor?: string;
    siteTemplate: string;
    siteTemplateVersion: string;
  }) =>
    invoke<ProjectView>('create_project', {
      path: options.path,
      name: options.name,
      defaultAuthor: options.defaultAuthor ?? null,
      siteTemplate: options.siteTemplate,
      siteTemplateVersion: options.siteTemplateVersion,
    }),

  /** Add missing bundled site/config files only. Never replaces project content or identity. */
  initializeCurrentProject: () => invoke<ProjectView>('initialize_current_project'),

  currentProject: () => invoke<ProjectView | null>('current_project'),

  siteSettings: () => invoke<SiteSettingsView>('site_settings'),

  saveSiteSettings: (settings: SiteSettings, baseline: FileRevision | null) =>
    invoke<SaveSiteSettingsView>('save_site_settings', { settings, baseline }),

  /**
   * Cache a cropped PNG in the attachment pool, upload to the preferred attachment target, and
   * return its public URL. Cover follows the same path. Bare base64, never an arbitrary file path.
   * Upload and saving site settings remain separate: a failed upload cannot replace the old URL.
   */
  saveSiteAvatar: (dataBase64: string) => invoke<string>('save_site_avatar', { dataBase64 }),
  saveSiteCover: (dataBase64: string) => invoke<string>('save_site_cover', { dataBase64 }),
  syncGithubActivity: (username: string) => invoke<{ username: string; fetchedAt: string; days: Array<{ date: string; level: number }> }>('sync_github_activity', { username }),

  listDocuments: () => invoke<RibbonEntry[]>('list_documents'),

  contentIndex: () => invoke<IndexView>('content_index'),

  readDocument: (kind: ContentKind, id: string) =>
    invoke<DocumentView>('read_document', { kind, id }),

  createDocument: (options: {
    kind: ContentKind;
    title: string;
    slug?: string;
    body?: string;
    startAsWip?: boolean;
  }) =>
    invoke<{ document: DocumentView }>('create_document', {
      kind: options.kind,
      title: options.title,
      slug: options.slug ?? null,
      body: options.body ?? null,
      startAsWip: options.startAsWip ?? null,
    }),

  /**
   * Save a document.
   *
   * The baseline is the revision the editor READ. Passing a fresh revision here would defeat the
   * external-modification check entirely, which is why it is a required parameter rather than
   * something this layer looks up.
   */
  saveDocument: (options: {
    kind: ContentKind;
    id: string;
    baseline: FileRevision;
    source: string;
  }) =>
    invoke<SaveView>('save_document', {
      kind: options.kind,
      id: options.id,
      baseline: options.baseline,
      source: options.source,
    }),

  transitionWip: (options: {
    id: string;
    baseline: FileRevision;
    source: string;
    transition: WipTransition;
  }) => invoke<SaveView>('transition_wip', { ...options }),

  renameSlug: (options: {
    kind: ContentKind;
    id: string;
    baseline: FileRevision;
    source: string;
    newSlug: string;
  }) => invoke<SaveView>('rename_slug', { ...options }),

  repairReference: (options: {
    documentId: string;
    fromContentId: string;
    fromParagraphId: string;
    toContentId: string;
    toParagraphId: string;
    baseline: FileRevision;
    source: string;
  }) => invoke<SaveView>('repair_reference', { ...options }),

  assignParagraphIds: (options: {
    kind: ContentKind;
    id: string;
    baseline: FileRevision;
    source: string;
  }) => invoke<SaveView>('assign_paragraph_ids', { ...options }),

  deleteDocument: (kind: ContentKind, id: string) =>
    invoke<void>('delete_document', { kind, id }),

  referencingDocuments: (contentId: string) =>
    invoke<RibbonEntry[]>('referencing_documents', { contentId }),

  startPreview: (role?: 'site' | 'works') =>
    invoke<PreviewView>('start_preview', { role: role ?? null }),

  stopPreview: (role?: 'site' | 'works') => invoke<PreviewView>('stop_preview', { role: role ?? null }),

  previewStatus: () => invoke<PreviewView>('preview_status'),

  previewDocumentReady: (kind: ContentKind, id: string, siteUrl: string) =>
    invoke<boolean>('preview_document_ready', { kind, id, siteUrl }),

  navigationSettings: () => invoke<NavigationView>('navigation_settings'),

  saveNavigationSettings: (items: NavigationItem[], baseline: FileRevision | null) =>
    invoke<NavigationView>('save_navigation_settings', { items, baseline }),

  /**
   * Read the project's log.
   *
   * The filtering happens on the Rust side, so the page does not receive the whole log to show part of
   * it. The entries arriving are already redacted either way (handoff.md section 18.1).
   */
  /**
   * Publish the project.
   *
   * `handoff.md` section 19.3 from the window: check what changed, commit only that, build once, tag the
   * commit. The build runs the site's own Astro through the bundled Node.
   */
  publishProject: (createdFromReleaseId?: string) =>
    invoke<PublishView>('publish_project', {
      createdFromReleaseId: createdFromReleaseId ?? null,
    }),

  /**
   * Install the project's `site/` dependencies — the one-click answer to "no Astro CLI in site/".
   *
   * `npm install` is run by the Rust side through the same spawner the previews use, so its output,
   * its process tree and its failures are all supervised. It runs in the background: this call
   * returns as soon as the installer has started, and `siteInstallStatus` reports the progress and
   * the outcome. **Calling it while one is already running does not start a second npm** — it returns
   * the running state, which is what the panel renders.
   */
  installSiteDependencies: () => invoke<SiteInstallView>('install_site_dependencies'),

  /** The install's state, its output tail and whether the build can find its Astro CLI. */
  siteInstallStatus: () => invoke<SiteInstallView>('site_install_status'),

  /**
   * Cancel a running install, killing npm and its children.
   *
   * The state that comes back is `cancelled`, which the panel shows with the honest warning: a
   * cancelled install can leave `node_modules` half written, and running the install again is the
   * repair.
   */
  cancelSiteInstall: () => invoke<SiteInstallView>('cancel_site_install'),

  /** Add a file to the attachment pool. Writes no Markdown; the caller applies it (section 13.3). */
  addAttachment: (options: {
    sourcePath: string;
    storageTargetId: string;
    namespace: string;
  }) =>
    invoke<AddAttachmentView>('add_attachment', {
      sourcePath: options.sourcePath,
      storageTargetId: options.storageTargetId,
      namespace: options.namespace,
    }),

  previewAttachment: (sourcePath: string) =>
    invoke<{ name: string; size: number; data_url: string | null }>('preview_attachment_file', { sourcePath }),

  addAttachmentBytes: (options: {
    name: string;
    dataBase64: string;
    storageTargetId: string;
    namespace: string;
  }) =>
    invoke<AddAttachmentView>('add_attachment_bytes', {
      name: options.name,
      dataBase64: options.dataBase64,
      storageTargetId: options.storageTargetId,
      namespace: options.namespace,
    }),

  listAttachments: () => invoke<AttachmentView[]>('list_attachments'),

  attachmentOrphans: () => invoke<AttachmentOrphans>('attachment_orphans'),

  removeAttachment: (id: string) => invoke<AttachmentView>('remove_attachment', { id }),

  attachmentMarkdown: (id: string) => invoke<string>('attachment_markdown', { id }),

  referenceAttachment: (options: {
    attachmentId: string;
    contentId: string;
    paragraphId?: string;
  }) =>
    invoke<void>('reference_attachment', {
      attachmentId: options.attachmentId,
      contentId: options.contentId,
      paragraphId: options.paragraphId ?? null,
    }),

  forgetAttachmentReferences: (contentId: string) =>
    invoke<number>('forget_attachment_references', { contentId }),

  syncAttachmentIndex: () => invoke<number>('sync_attachment_index'),

  attachmentCacheDirectory: () => invoke<string>('attachment_cache_directory'),

  deployTargets: () => invoke<TargetListView>('deploy_targets'),

  /**
   * Add or update a target.
   *
   * The credential is a separate parameter because it goes to the OS store and the row keeps only a handle
   * (section 12.2).
   */
  saveDeployTarget: (options: {
    id: string;
    kind: string;
    enabled: boolean;
    /** `undefined` is allowed explicitly, because `exactOptionalPropertyTypes` is on. */
    accountId?: string | undefined;
    project?: string | undefined;
    worksProject?: string | undefined;
    worksOrigin?: string | undefined;
    /** Omitted or empty means "leave the stored credential alone". */
    credential?: string | undefined;
  }) =>
    invoke<void>('save_deploy_target', {
      // Tauri matches the command's parameter name, so the fields travel as one `request` object rather than
      // as eight positional arguments.
      request: {
        id: options.id,
        kind: options.kind,
        enabled: options.enabled,
        account_id: options.accountId ?? null,
        project: options.project ?? null,
        works_project: options.worksProject ?? null,
        works_origin: options.worksOrigin ?? null,
        credential: options.credential ?? null,
      },
    }),

  deleteDeployTarget: (id: string) => invoke<void>('delete_deploy_target', { id }),

  setDeployEnabled: (enabled: boolean) => invoke<void>('set_deploy_enabled', { enabled }),

  /**
   * Deploy the CURRENT build.
   *
   * A deploy does not build: section 14.13's re-send pushes an existing dist so the fingerprint that
   * authorised it still describes the bytes. Publishing first is the caller's job.
   */
  /**
   * Deploy the current build.
   *
   * `createMissingProjects` is only true after the window asked about a Cloudflare project the
   * account does not have and the user confirmed creating it.
   */
  deployNow: (releaseId?: string, options?: { createMissingProjects?: boolean }) =>
    invoke<DeployOutcomeView>('deploy_now', {
      releaseId: releaseId ?? null,
      createMissingProjects: options?.createMissingProjects ?? false,
    }),

  /** The sub-targets a deployment can re-send. */
  deployResendable: (releaseId?: string) =>
    invoke<string[]>('deploy_resendable', { releaseId: releaseId ?? null }),

  /** Record that the content changed, which RESTARTS the idle timer (section 17.5). */
  noteContentChange: () => invoke<AutoBackupStateView>('note_content_change'),

  /** Whether an automatic backup is due, and how long is left when it is not. */
  autoBackupState: () => invoke<AutoBackupStateView>('auto_backup_state'),

  /**
   * Run the automatic backup if the rule says it is due.
   *
   * `null` when it is not due, which is the common case and not a failure.
   */
  runAutoBackupIfDue: () => invoke<{
    archive_path: string;
    archive_sha256: string;
    targets: Array<{ target_id: string; succeeded: boolean; error: string | null; kept: number }>;
    needs_acknowledgement: boolean;
  } | null>('run_auto_backup_if_due'),

  /** The configured storage targets. Never carries a credential value (section 12.1). */
  storageTargets: () => invoke<StorageTargetView[]>('storage_targets'),

  /**
   * Every storage kind this build OFFERS, with its adapter status (sections 13.10-13.13).
   *
   * Reads no project state deliberately: whether a KIND has an adapter is a fact about the build, so this
   * answers before a target of that kind exists. `storageTargets` can only report a saved target, and a kind
   * this build cannot use is exactly the kind a user cannot usefully save.
   *
   * **A RETIRED kind is not in this list at all** (ADR-0017 removed §13.10's SSH target), which is a different
   * answer from "listed with a reason" — a kind nothing can configure is not offered, while a target SAVED
   * before the removal still shows up through `storageTargets` with the build's own explanation.
   */
  storageKinds: () => invoke<StorageKindView[]>('storage_kinds'),

  /**
   * Ask the crate whether a storage target may be saved, WITHOUT saving it (PROCESSING.md section 5.10.1).
   *
   * This is the window's only source of storage-form rules. The form used to carry a hand-written copy of
   * `StorageConfig::validate` and held it to the crate with a transcription table; both are gone, and the
   * message this rejects with is the crate's own, shown verbatim. It sends exactly what `saveStorageTarget`
   * would send, so the two cannot disagree about what is being judged.
   *
   * Takes no project state on the Rust side, and writes nothing: a draft that fails here leaves the target
   * list and the OS credential store untouched.
   */
  validateStorageTarget: (options: StorageTargetRequestOptions) =>
    invoke<void>('validate_storage_target', { request: storageTargetRequest(options) }),

  testStorageTarget: (options: StorageTargetRequestOptions) =>
    invoke<string>('test_storage_target', { request: storageTargetRequest(options) }),

  saveStorageTarget: (options: StorageTargetRequestOptions) =>
    invoke<void>('save_storage_target', { request: storageTargetRequest(options) }),

  /**
   * Remove a storage target.
   *
   * This ALSO removes that target's stored credential from the OS store, so the window's confirmation has to
   * say so: recreating the target later means entering the credential again.
   *
   * It does NOT remove anything already uploaded to the target: section 13.8 forbids deleting a remote file as
   * a side effect. Use `deleteRemoteObject` for that, one object at a time.
   */
  deleteStorageTarget: (id: string) => invoke<void>('delete_storage_target', { id }),

  /** Whether an attachment may be uploaded, so the button can be disabled WITH a reason. */
  uploadEligibility: (id: string) => invoke<UploadEligibility>('upload_eligibility', { id }),

  /**
   * Upload an attachment to a target.
   *
   * Section 13.3's second step: the bytes reach the target and the object record is written, and the Markdown is
   * still untouched. The caller applies the URL afterwards.
   */
  attachmentSyncSettings: () => invoke<AttachmentSyncSettings>('attachment_sync_settings'),
  saveAttachmentSyncSettings: (settings: AttachmentSyncSettings) => invoke<void>('save_attachment_sync_settings', { settings }),
  attachmentMessages: () => invoke<AttachmentMessages>('attachment_messages'),
  checkAttachmentImages: () => invoke<AttachmentMessages>('check_attachment_images'),
  syncUploadAttachment: (id: string, storageTargetId: string) => invoke<SyncAttempt[]>('sync_upload_attachment', { id, storageTargetId }),

  uploadAttachment: (id: string, storageTargetId: string) =>
    invoke<UploadView>('upload_attachment', { id, storageTargetId }),

  /**
   * Remove ONE remote object, on the target that actually holds it (section 13.8's explicit cleanup).
   *
   * `removeAttachment` deletes the record and the cached bytes and deliberately leaves the remote file alone;
   * this is the only path that asks for the remote object to go. It is refused — removing nothing — when the
   * target cannot delete remotely (a RETIRED kind reports the removal; Lsky Pro CAN delete) or when
   * `storageTargetId` is not the
   * target the object's record names, so pass the target the object is actually on: the attachment's own
   * `storage_target_id` for the ordinary flow (add and upload to the same target), or the matching
   * `storage_target_id` from `attachmentObjects()` when it is not.
   *
   * The attachment, its cached bytes and its reference records are left alone, and it becomes uploadable again.
   */
  deleteRemoteObject: (id: string, storageTargetId: string) =>
    invoke<RemoteDeleteView>('delete_remote_object', { id, storageTargetId }),

  /** The recorded remote objects. */
  attachmentObjects: () => invoke<ObjectView[]>('attachment_objects'),

  /** Take a manual backup into the project's own backup directory (section 17.8). */
  manualBackup: () => invoke<BackupOutcomeView>('manual_backup'),

  /** Export a backup to a directory the user chose (section 17.9). */
  exportBackup: (destinationDirectory: string) =>
    invoke<BackupOutcomeView>('export_backup', { destinationDirectory }),

  listBackups: (directory?: string) =>
    invoke<BackupArchiveView[]>('list_backups', { directory: directory ?? null }),

  /** Apply the retention policy (section 17.6). */
  pruneBackups: (options?: { directory?: string; keep?: number; expiresAfterDays?: number }) =>
    invoke<number>('prune_backups', {
      directory: options?.directory ?? null,
      keep: options?.keep ?? null,
      expiresAfterDays: options?.expiresAfterDays ?? null,
    }),

  /**
   * Stage a restore and read the plan. NOTHING is replaced (section 17.10).
   *
   * Deliberately a separate call from `confirmRestore`, because a single restore call would make the
   * confirmation a formality.
   */
  stageRestore: (archivePath: string, mode: 'full' | 'content_only') =>
    invoke<StagedRestoreView>('stage_restore', { archivePath, mode }),

  /** Apply a staged restore. The Rust side refuses an unconfirmed apply. */
  confirmRestore: (archivePath: string, mode: string) =>
    invoke<RestoreAppliedView>('confirm_restore', {
      archivePath,
      mode,
      confirmed: true,
    }),

  backupDirectory: () => invoke<string>('backup_directory'),

  /** The configured cloud backup targets (section 17.4). */
  cloudBackupTargets: () => invoke<CloudBackupTargetView[]>('cloud_backup_targets'),

  /** Add or update a cloud backup target. The credential value goes to the OS store, never to SQLite. */
  saveCloudBackupTarget: (request: {
    id: string;
    kind: string;
    location: string;
    prefix?: string | null;
    retention?: number | null;
    privateConfirmed: boolean;
    enabled?: boolean | null;
    /** GitHub: the token. S3: the SECRET access key. Never persisted outside the OS store. */
    credential?: string | null;
    /** S3: the access key ID, which is configuration rather than a secret. */
    accessKey?: string | null;
    /** S3: the endpoint. Left empty, the AWS endpoint for the region is used. */
    endpoint?: string | null;
    /** S3: the region. */
    region?: string | null;
  }) => invoke<void>('save_cloud_backup_target', { request }),

  deleteCloudBackupTarget: (id: string) => invoke<void>('delete_cloud_backup_target', { id }),

  /**
   * Prove a cloud target is reachable, and that it satisfies section 17.2.
   *
   * A public GitHub repository is reachable and still not a usable backup target, so this reports the
   * privacy fact rather than reachability alone.
   */
  testCloudBackupTarget: (id: string) => invoke<string>('test_cloud_backup_target', { id }),

  /**
   * Take a backup AND send it to the cloud targets (sections 17.7, 17.8).
   *
   * `acknowledgedFindings` is the user saying they have seen the scan's finding and still want THIS
   * archive sent. Without it a finding skips the upload and the local archive is kept, which is what
   * section 17.3 requires.
   */
  backupToCloud: (options?: { targetIds?: string[] | null; acknowledgedFindings?: boolean }) =>
    invoke<CloudBackupResultView>('backup_to_cloud', {
      targetIds: options?.targetIds ?? null,
      acknowledgedFindings: options?.acknowledgedFindings ?? false,
    }),

  /** Re-send an existing archive to the cloud targets (section 17.7's retry path). */
  resendBackupToCloud: (options: { archivePath: string; targetIds?: string[] | null }) =>
    invoke<CloudBackupRunView>('resend_backup_to_cloud', {
      archivePath: options.archivePath,
      targetIds: options.targetIds ?? null,
    }),

  /** Every release the project has, newest first. */
  listReleases: () => invoke<ReleaseView[]>('list_releases'),

  readLog: (options?: {
    limit?: number;
    level?: 'info' | 'warning' | 'error';
    category?: string;
    search?: string;
  }) =>
    invoke<LogPage>('read_log', {
      limit: options?.limit ?? null,
      level: options?.level ?? null,
      category: options?.category ?? null,
      search: options?.search ?? null,
    }),

  // -------------------------------------------------------------------------------------------
  // Works (handoff.md section 10). A work's truth source is `works/<stable-id>/work.json` plus the
  // sibling `site/`, so every call here reads or writes FILES and none of them touches SQLite.
  // -------------------------------------------------------------------------------------------

  /** Every work, newest completion first. */
  listWorks: () => invoke<WorksListView>('list_works'),

  /** How a chosen path should be imported, without importing it. */
  describeWorkSource: (path: string) => invoke<WorkImportSourceView>('describe_work_source', { path }),

  /**
   * What an import would do, writing nothing (section 10.2).
   *
   * Shown before anything happens, so the entry file, the file count, the size warning and the
   * skipped directories are the user's decision rather than a surprise after the fact.
   */
  planWorkImport: (options: {
    sourcePath: string;
    sourceKind: 'zip' | 'folder';
    title: string;
    author: string;
  }) =>
    invoke<WorkImportPlanView>('plan_work_import', {
      sourcePath: options.sourcePath,
      sourceKind: options.sourceKind,
      title: options.title,
      author: options.author,
    }),

  /** Import a work from a ZIP archive or a folder (section 10.2). */
  importWork: (options: {
    sourcePath: string;
    sourceKind: 'zip' | 'folder';
    title: string;
    author: string;
  }) =>
    invoke<WorkImportOutcomeView>('import_work', {
      sourcePath: options.sourcePath,
      sourceKind: options.sourceKind,
      title: options.title,
      author: options.author,
    }),

  /** Export a work's body as an archive that re-imports identically (section 10.5). */
  exportWork: (id: string, destination: string) =>
    invoke<number>('export_work', { id, destination }),

  /**
   * Ask the crate whether a work's metadata may be written, WITHOUT writing it (PROCESSING.md section 5.10.1).
   *
   * The window's `validateWorkDraft` used to restate `WorkMetadata::validate` and held the copy to the crate
   * with a transcription table of ten shapes; both are gone, and what this rejects with is the crate's own
   * message, shown verbatim. It is asked the object `updateWork` would be sent, so the two cannot disagree.
   */
  validateWorkMetadata: (metadata: WorkMetadataView) =>
    invoke<void>('validate_work_metadata', { metadata }),

  /**
   * Replace a work's editable metadata.
   *
   * The stable id and the import provenance are the caller's whatever is sent, because section 3.2
   * makes the id the directory name: an edit that could change it would move the body.
   */
  updateWork: (id: string, metadata: WorkMetadataView) =>
    invoke<WorkView>('update_work', { id, metadata }),

  /** Remove a work and its body. */
  removeWork: (id: string) => invoke<void>('remove_work', { id }),

  /** Store a poster image for a work and point its metadata at it (section 10.1's `preview/`). */
  setWorkScreenshot: (id: string, sourcePath: string) =>
    invoke<WorkView>('set_work_screenshot', { id, sourcePath }),

  /** Where a work's files live, so the window can name the directory rather than guess it. */
  workDirectory: (id: string) => invoke<string>('work_directory', { id }),

  /** The largest poster image the crate will store, so the window can say it BEFORE an attempt. */
  workScreenshotLimit: () => invoke<number>('work_screenshot_limit'),

  // -------------------------------------------------------------------------------------------
  // The network image browser (handoff.md section 13.14). A network image is a URL in the Markdown
  // and nothing else: it never enters the attachment cache pool, is never downloaded, and is never
  // re-uploaded. The only local state is the provider's API key, which lives in the OS credential
  // store and is never returned by any of these calls.
  // -------------------------------------------------------------------------------------------

  /**
   * Every source `handoff.md` section 13.1 names, with its state.
   *
   * Takes no project: the answer is a fact about this BUILD, so the window can report a source that
   * is not offered (and why) before anything is configured.
   */
  networkImageSources: () => invoke<NetworkImageSourceView[]>('network_image_sources'),

  /** Store an API key for a source. The value goes to the OS credential store, never to SQLite. */
  saveImageSourceKey: (source: ImageSourceName, apiKey: string) =>
    invoke<void>('save_image_source_key', { source, apiKey }),

  /** Forget a source's stored key. */
  deleteImageSourceKey: (source: ImageSourceName) =>
    invoke<void>('delete_image_source_key', { source }),

  /** Search a provider for a keyword. */
  searchNetworkImages: (options: {
    source: ImageSourceName;
    query: string;
    page?: number;
    perPage?: number;
  }) =>
    invoke<ImageSearchView>('search_network_images', {
      source: options.source,
      query: options.query,
      page: options.page ?? null,
      perPage: options.perPage ?? null,
    }),

  /**
   * The curated topics the strip lists (`network_image_topics`).
   *
   * **An owner-requested enhancement, not §13.14's clause**, which is satisfied by the keyword search
   * above. Unsplash only: the endpoint is Unsplash's, and another source is refused rather than given
   * an empty strip.
   */
  networkImageTopics: (source: ImageSourceName) =>
    invoke<NetworkImageTopicView[]>('network_image_topics', { source }),

  /**
   * Browse ONE topic's photos.
   *
   * Returns the SAME `ImageSearchView` a keyword search returns, so the grid, the paging control and
   * the credit rule are one implementation. `topic` is an id or a slug, exactly as Unsplash accepts in
   * its `topicSlug` path parameter.
   */
  browseNetworkTopicPhotos: (options: {
    source: ImageSourceName;
    topic: string;
    page?: number;
    perPage?: number;
  }) =>
    invoke<ImageSearchView>('browse_network_topic_photos', {
      source: options.source,
      topic: options.topic,
      page: options.page ?? null,
      perPage: options.perPage ?? null,
    }),

  /**
   * Turn a chosen result into Markdown, reporting the download where the provider requires it.
   *
   * The RESULT is sent back rather than an id, because a provider's id alone cannot reconstruct the
   * image URL, the author's profile link or the download endpoint — and those are what the credit
   * line and the compliance step need.
   */
  chooseNetworkImage: (options: {
    source: ImageSourceName;
    result: ImageResultView;
    alt?: string | undefined;
    includeAttribution: boolean;
  }) =>
    invoke<NetworkImageChoiceResultView>('choose_network_image', {
      source: options.source,
      result: options.result,
      alt: options.alt ?? null,
      includeAttribution: options.includeAttribution,
    }),
};
