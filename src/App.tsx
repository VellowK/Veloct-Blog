import { open as chooseDirectory } from '@tauri-apps/plugin-dialog';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Badge,
  Box,
  Breadcrumbs,
  Button,
  Card as MuiCard,
  Chip as MuiChip,
  Divider,
  IconButton,
  Link,
  List,
  ListItem,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  ListSubheader,
  Paper,
  Stack,
  Tab,
  Tabs,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import {
  ArrowLeft,
  FolderOpen,
  Monitor,
  Moon,
  Paperclip,
  Plus,
  Sun,
  Trash2,
} from 'lucide-react';

import {
  api,
  asCommandError,
  describeError,
  type ContentKind,
  type DocumentView,
  type AutoBackupStateView,
  type PreviewView,
  type ProjectView,
  type RibbonEntry,
  type SaveView,
  type WipTransition,
  type SiteSettings,
} from './lib/api';
import Editor, { type EditorHandle } from './Editor';
import DocumentResourcePanel from './DocumentResourcePanel';
import AttachmentPanel from './AttachmentPanel';
import BackupPanel from './BackupPanel';
import SiteSettingsPanel from './SiteSettingsPanel';
import NavigationPanel from './NavigationPanel';
import { ConfirmDialog, InputDialog } from './components/ActionDialogs';
import DeployPanel from './DeployPanel';
import LogView from './LogView';
import { useNavigationHistory } from './lib/navigationHistory';
import { Feedback, notify, type NoticeTone } from './components/Notifications';
import PublishPanel from './PublishPanel';
import WorksPanel from './WorksPanel';
import NetworkImagePanel from './NetworkImagePanel';
import Dashboard from './Dashboard';
import PreviewPanel from './PreviewPanel';
import LinkedKnowledgePanel from './LinkedKnowledgePanel';
import brandLogo from '../src-tauri/icons-logo/128x128@2x.png';
import { Chip, Icon, PageHeader, StateBlock, type IconName } from './components/ui';
import { useThemeMode } from './theme/ThemeModeContext';
import {
  dueReason,
  hashText,
  initialAutosaveState,
  markChanged,
  markFailed,
  markSaved,
  markSaving,
  mustSaveNow,
  type AutosaveState,
} from './lib/autosave';

const PREVIEW_POLL_MS = 2_000;
const PREVIEW_IDLE_MS = 5 * 60_000;

type ViewId =
  | 'dashboard'
  | 'articles'
  | 'pages'
  | 'knowledge'
  | 'preview'
  | 'editor'
  | 'logs'
  | 'publish'
  | 'attachments'
  | 'works'
  | 'backups'
  | 'settings'
  | 'appearance'
  | 'navigation';

interface NavEntry {
  id: ViewId;
  label: string;
  icon: IconName;
  title: string;
}

const NAV_GROUPS: Array<{ label: string; entries: NavEntry[] }> = [
  {
    label: '概览',
    entries: [{ id: 'dashboard', label: '仪表盘', icon: 'grid', title: '查看内容概览与近期文档' }],
  },
  {
    label: '内容工作区',
    entries: [
      { id: 'preview', label: '页面预览', icon: 'preview', title: '打开真实 Astro 站点预览' },
      { id: 'articles', label: '文章管理', icon: 'articles', title: '管理和编辑文章' },
      { id: 'pages', label: '页面管理', icon: 'pages', title: '管理和编辑普通页面' },
      { id: 'knowledge', label: '知识库管理', icon: 'knowledge', title: '管理和编辑知识库与外链目录' },
      { id: 'attachments', label: '附件管理', icon: 'clip', title: '管理上传的图片与文件' },
      { id: 'works', label: '作品管理', icon: 'works', title: '导入和管理独立静态作品' },
    ],
  },
  {
    label: '发布与外观',
    entries: [
      { id: 'appearance', label: '外观', icon: 'palette', title: '管理站点信息、动效与备案' },
      { id: 'navigation', label: '菜单管理', icon: 'menu', title: '管理网站左侧导航菜单（写入 data/nav.json）' },
      { id: 'publish', label: '构建与发布', icon: 'tag', title: '检查改动、构建站点并保存发布快照' },
    ],
  },
  {
    label: '系统维护',
    entries: [
      { id: 'backups', label: '备份与恢复', icon: 'archive', title: '本地与云端备份及恢复' },
      { id: 'logs', label: '运行日志', icon: 'logs', title: '查看应用运行与构建日志' },
    ],
  },
];

const ALL_ENTRIES: NavEntry[] = [
  ...NAV_GROUPS.flatMap((group) => group.entries),
  { id: 'editor', label: '编辑器', icon: 'edit', title: '编辑文档' },
  { id: 'settings', label: '设置', icon: 'sliders', title: '应用与站点设置' },
];
const CONTENT_VIEWS: Record<ContentKind, ViewId> = { article: 'articles', page: 'pages', knowledge: 'knowledge' };

const PROJECT_HISTORY_KEY = 'veloct.project-history';
const LAST_PROJECT_KEY = 'veloct.last-project';
const SIDEBAR_COLLAPSED_KEY = 'veloct.sidebar-collapsed';

function readProjectHistory(): Array<{ path: string; name: string }> {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(PROJECT_HISTORY_KEY) ?? '[]');
    return Array.isArray(value)
      ? value
          .filter(
            (item): item is { path: string; name: string } =>
              typeof item?.path === 'string' && typeof item?.name === 'string',
          )
          .slice(0, 8)
      : [];
  } catch {
    return [];
  }
}

function rememberProject(path: string, name: string) {
  const history = [{ path, name }, ...readProjectHistory().filter((item) => item.path !== path)].slice(0, 8);
  localStorage.setItem(PROJECT_HISTORY_KEY, JSON.stringify(history));
  localStorage.setItem(LAST_PROJECT_KEY, path);
  return history;
}

const KIND_LABEL: Record<ContentKind | 'all', string> = {
  all: '全部',
  article: '文章',
  page: '页面',
  knowledge: '知识库',
};

const WIP_LABEL: Record<string, { label: string; color: 'default' | 'primary' | 'success' | 'warning' }> = {
  draft: { label: '草稿', color: 'default' },
  published_wip: { label: 'WIP 初稿', color: 'warning' },
  finished: { label: '已发布', color: 'success' },
  finished_with_history: { label: '已发布（含重定向）', color: 'success' },
};

function useAutosave(
  document: DocumentView | null,
  source: string,
  onSaved: (view: SaveView) => void,
  onError: (message: string) => void,
) {
  const hash = useMemo(() => hashText(source), [source]);
  const [state, setState] = useState<AutosaveState>(() =>
    initialAutosaveState(Date.now(), document ? hashText(document.source) : ''),
  );
  const stateRef = useRef(state);
  stateRef.current = state;
  const savingRef = useRef(false);

  useEffect(() => {
    if (!document) return;
    setState(initialAutosaveState(Date.now(), hashText(document.source)));
  }, [document?.id, document?.revision.hash, document]);

  const save = useCallback(
    async (reason: string) => {
      if (!document || savingRef.current) return;
      const current = stateRef.current;
      if (hash === current.savedHash) return;

      savingRef.current = true;
      setState((previous) => markSaving(previous));
      try {
        const result = await api.saveDocument({
          kind: document.kind,
          id: document.id,
          baseline: document.revision,
          source,
        });
        if (result.saved) {
          const savedHash = result.source ? hashText(result.source) : hash;
          setState((previous) => markSaved(previous, savedHash, Date.now()));
        } else {
          setState((previous) => markFailed(previous));
        }
        onSaved(result);
        void reason;
      } catch (error) {
        setState((previous) => markFailed(previous));
        onError(describeError(error));
      } finally {
        savingRef.current = false;
      }
    },
    [document, hash, source, onSaved, onError],
  );

  useEffect(() => {
    const timer = window.setInterval(() => {
      const reason = dueReason(stateRef.current, hash, Date.now());
      if (reason) void save(reason);
    }, 250);
    return () => window.clearInterval(timer);
  }, [hash, save]);

  const onChange = useCallback((next: string) => {
    void next;
    setState((previous) => markChanged(previous, Date.now()));
  }, []);

  useEffect(() => {
    const handler = () => {
      if (document && mustSaveNow(stateRef.current, hash)) {
        void api
          .saveDocument({
            kind: document.kind,
            id: document.id,
            baseline: document.revision,
            source,
          })
          .catch(() => {});
      }
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [document, hash, source]);

  return { state, hash, onChange, saveNow: () => save('manual') };
}

function ContentManager({
  kind,
  documents,
  onSelect,
  onCreate,
  onDelete,
}: {
  kind: ContentKind;
  documents: RibbonEntry[];
  onSelect: (entry: RibbonEntry) => void;
  onCreate: () => void;
  onDelete: (entry: RibbonEntry) => Promise<void>;
}) {
  const [pendingDelete, setPendingDelete] = useState<RibbonEntry | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const deletingRef = useRef(false);

  useEffect(() => {
    setPendingDelete(null);
    setDeleteError(null);
  }, [kind]);

  const confirmDelete = async () => {
    if (!pendingDelete || deletingRef.current) return;
    deletingRef.current = true;
    setDeleting(true);
    setDeleteError(null);
    try {
      await onDelete(pendingDelete);
      setPendingDelete(null);
    } catch (caught) {
      setDeleteError(describeError(caught));
    } finally {
      deletingRef.current = false;
      setDeleting(false);
    }
  };

  const entries = documents.filter((entry) => entry.kind === kind);

  return (
    <Box sx={{ maxWidth: 1000, mx: 'auto' }}>
      <PageHeader
        title={`${KIND_LABEL[kind]}管理`}
        description={`管理${KIND_LABEL[kind]}内容，选择一项进入编辑器。`}
        actions={
          <Button variant="contained" startIcon={<Plus size={16} />} onClick={onCreate}>
            新建{KIND_LABEL[kind]}
          </Button>
        }
      />

      {deleteError && (
        <StateBlock tone="error" title="删除失败" description={deleteError} onDismiss={() => setDeleteError(null)} />
      )}

      {entries.length === 0 ? (
        <StateBlock
          tone="empty"
          title={`还没有${KIND_LABEL[kind]}`}
          description={`新建一篇${KIND_LABEL[kind]}开始编辑。`}
          actions={
            <Button variant="contained" startIcon={<Plus size={16} />} onClick={onCreate}>
              新建{KIND_LABEL[kind]}
            </Button>
          }
        />
      ) : (
        <MuiCard>
          <List disablePadding>
            {entries.map((entry, index) => {
              const wip = WIP_LABEL[entry.wip_state] ?? { label: entry.wip_state, color: 'default' as const };
              return (
                <Box key={`${entry.kind}:${entry.id}`}>
                  {index > 0 && <Divider />}
                  <ListItem
                    disablePadding
                    secondaryAction={
                      <Tooltip title={`删除${KIND_LABEL[entry.kind]}`}>
                        <IconButton
                          edge="end"
                          color="error"
                          disabled={deleting}
                          aria-label={`删除${KIND_LABEL[entry.kind]}：${entry.title}`}
                          onClick={(event) => {
                            event.stopPropagation();
                            setPendingDelete(entry);
                            setDeleteError(null);
                          }}
                        >
                          <Trash2 size={16} />
                        </IconButton>
                      </Tooltip>
                    }
                  >
                    <ListItemButton
                      disabled={deleting}
                      onClick={() => onSelect(entry)}
                      sx={{ borderRadius: 0, py: 1.5, px: 2.5, pr: 7 }}
                    >
                      <ListItemText
                        primary={
                          <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: "center", flexWrap: "wrap" }}>
                            <Typography variant="subtitle1" component="span">
                              {entry.title}
                            </Typography>
                            <MuiChip size="small" color={wip.color} variant={wip.color === 'default' ? 'outlined' : 'filled'} label={wip.label} sx={{ height: 22 }} />
                            {!entry.is_buildable && (
                              <MuiChip size="small" variant="outlined" label="不进入构建" sx={{ height: 22 }} />
                            )}
                          </Stack>
                        }
                        secondary={entry.route}
                      />
                    </ListItemButton>
                  </ListItem>
                </Box>
              );
            })}
          </List>
        </MuiCard>
      )}

      <ConfirmDialog
        open={pendingDelete !== null}
        title={`删除${pendingDelete ? KIND_LABEL[pendingDelete.kind] : ''}`}
        description={`确定要永久删除「${pendingDelete?.title ?? ''}」吗？此操作无法撤销；已发布的网站需重新部署才会更新。`}
        confirmLabel={deleting ? '删除中…' : '确认删除'}
        danger
        onCancel={() => {
          if (!deleting) setPendingDelete(null);
        }}
        onConfirm={() => void confirmDelete()}
      />
    </Box>
  );
}

export default function App() {
  const { preference, cyclePreference } = useThemeMode();
  const [project, setProject] = useState<ProjectView | null>(null);
  const [documents, setDocuments] = useState<RibbonEntry[]>([]);
  const [document, setDocument] = useState<DocumentView | null>(null);
  const [source, setSource] = useState('');
  const editorHandle = useRef<EditorHandle>(null);
  const [resourceSidebarOpen, setResourceSidebarOpen] = useState(true);
  const [preview, setPreview] = useState<PreviewView | null>(null);
  const [previewBusy, setPreviewBusy] = useState(false);
  const [previewReady, setPreviewReady] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const previewBusyRef = useRef(false);
  const previewOperationRef = useRef(0);
  const previewAutoAttemptRef = useRef<string | null>(null);
  const [issues, setIssues] = useState<string[]>([]);
  const [status, setStatus] = useState('正在启动…');
  const reportStatus = (message: string, tone: NoticeTone = 'info') => {
    setStatus(message);
    notify(message, tone);
  };
  const [error, setError] = useState<string | null>(null);
  const [conflict, setConflict] = useState<SaveView | null>(null);
  const [pathInput, setPathInput] = useState('');
  const [projectHistory, setProjectHistory] = useState(() => readProjectHistory());
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === 'true');
  const [settingsSection, setSettingsSection] = useState<'site' | 'deploy' | 'attachments' | 'network-images' | 'backup'>('site');
  const [appearanceSection, setAppearanceSection] = useState<'info' | 'beautify' | 'filing'>('info');
  const [previewRevision, setPreviewRevision] = useState(0);
  const [siteDraft, setSiteDraft] = useState<SiteSettings | null>(null);
  const [attachmentIssueCount, setAttachmentIssueCount] = useState(0);

  useEffect(() => {
    let cancelled = false;
    let checking = false;
    setAttachmentIssueCount(0);
    if (!project) return;
    const refreshMessages = async (check = false) => {
      if (checking) return;
      checking = true;
      try {
        const report = await (check ? api.checkAttachmentImages() : api.attachmentMessages());
        if (!cancelled) {
          setAttachmentIssueCount(
            new Set([...report.upload_errors, ...report.health_errors].map((m) => m.attachment_id)).size,
          );
          if (check) window.dispatchEvent(new Event('veloct-attachment-messages'));
        }
      } catch {
        // Connection errors belong in the attachment manager, not a global modal.
      } finally {
        checking = false;
      }
    };
    const refresh = () => {
      void refreshMessages();
    };
    void refreshMessages().then(() => {
      if (!cancelled) void refreshMessages(true);
    });
    const timer = window.setInterval(() => {
      if (!window.document.hidden) void refreshMessages(true);
    }, 300_000);
    window.addEventListener('veloct-attachment-messages', refresh);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener('veloct-attachment-messages', refresh);
    };
  }, [project?.path]);

  const [view, setView] = useState<ViewId>('dashboard');
  const [creatingKind, setCreatingKind] = useState<ContentKind | null>(null);
  const [autoBackup, setAutoBackup] = useState<AutoBackupStateView | null>(null);

  const refresh = useCallback(async () => {
    try {
      const [list, index] = await Promise.all([api.listDocuments(), api.contentIndex()]);
      setDocuments(list);
      setIssues(index.issues);
    } catch (caught) {
      setError(describeError(caught));
    }
  }, []);

  useEffect(() => {
    void (async () => {
      try {
        const info = await api.appInfo();
        let current = await api.currentProject();
        if (!current) {
          const lastPath = localStorage.getItem(LAST_PROJECT_KEY);
          if (lastPath) {
            try {
              current = await api.openProject(lastPath);
              setProjectHistory(rememberProject(current.path, current.name));
            } catch {
              localStorage.removeItem(LAST_PROJECT_KEY);
            }
          }
        }
        setProject(current);
        setStatus(`${info.name} ${info.version}`);
        if (current) await refresh();
      } catch (caught) {
        setError(describeError(caught));
        setStatus('启动失败');
      }
    })();
  }, [refresh]);

  useEffect(() => {
    let cancelled = false;
    let polling = false;
    setPreviewReady(false);
    setPreview(null);
    setPreviewError(null);
    previewAutoAttemptRef.current = null;
    if (!project) return;
    const ask = async () => {
      if (polling || previewBusyRef.current) return;
      polling = true;
      const operation = previewOperationRef.current;
      try {
        const next = await api.previewStatus();
        if (!cancelled && operation === previewOperationRef.current) {
          setPreview(next);
          setPreviewReady(true);
        }
      } catch (caught) {
        if (!cancelled && operation === previewOperationRef.current) {
          setPreviewError(`无法读取预览状态：${describeError(caught)}`);
          setPreviewReady(true);
        }
      } finally {
        polling = false;
      }
    };
    void ask();
    const timer = window.setInterval(() => void ask(), PREVIEW_POLL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [project?.path]);

  useEffect(() => {
    if (!project) return;
    const ask = () => {
      void api
        .autoBackupState()
        .then(setAutoBackup)
        .catch(() => undefined);
    };
    ask();
    const timer = window.setInterval(ask, 60_000);
    return () => window.clearInterval(timer);
  }, [project]);

  useEffect(() => {
    if (!project) return;
    const timer = window.setInterval(() => {
      void api
        .runAutoBackupIfDue()
        .then((outcome) => {
          if (outcome) setStatus(`自动备份已写入：${outcome.archive_path}`);
        })
        .catch(() => undefined);
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [project]);

  const onSaved = useCallback(
    (view: SaveView) => {
      if (view.saved) {
        void api.noteContentChange().then(setAutoBackup).catch(() => undefined);
        setConflict(null);
        setStatus(view.status === 'unchanged' ? '无改动' : `已保存 ${new Date().toLocaleTimeString()}`);
      } else {
        setConflict(view);
        setStatus('保存被拒绝');
      }
      void refresh();
    },
    [refresh],
  );

  const autosave = useAutosave(document, source, onSaved, setError);

  const openProject = async (requestedPath = pathInput.trim()) => {
    try {
      let selectedPath = requestedPath;
      if (!selectedPath) {
        const choice = await chooseDirectory({ directory: true, multiple: false, title: '选择 Veloct Blog 项目文件夹' });
        if (typeof choice !== 'string') return;
        selectedPath = choice;
        setPathInput(choice);
      }
      const opened = await api.openProject(selectedPath);
      setProject(opened);
      setProjectHistory(rememberProject(opened.path, opened.name));
      setError(null);
      setDocument(null);
      setSource('');
      await refresh();
    } catch (caught) {
      setError(describeError(caught));
    }
  };

  const toggleSidebar = () => {
    setSidebarCollapsed((collapsed) => {
      localStorage.setItem(SIDEBAR_COLLAPSED_KEY, String(!collapsed));
      return !collapsed;
    });
  };

  const selectDocument = async (entry: RibbonEntry) => {
    try {
      const loaded = await api.readDocument(entry.kind, entry.id);
      setDocument(loaded);
      setSource(loaded.source);
      setConflict(null);
      setView('editor');
    } catch (caught) {
      setError(describeError(caught));
    }
  };

  const deleteDocument = async (entry: RibbonEntry) => {
    await api.deleteDocument(entry.kind, entry.id);
    if (document?.kind === entry.kind && document.id === entry.id) {
      setDocument(null);
      setSource('');
      setConflict(null);
    }
    setDocuments((current) => current.filter((item) => item.kind !== entry.kind || item.id !== entry.id));
    reportStatus(`已删除${KIND_LABEL[entry.kind]}「${entry.title}」`, 'success');
    setPreviewRevision((revision) => revision + 1);
    await refresh();
  };

  const createDocument = (kind: ContentKind) => {
    setCreatingKind(kind);
  };

  const confirmCreateDocument = async (kind: ContentKind, title: string) => {
    setCreatingKind(null);
    try {
      const created = await api.createDocument({ kind, title });
      await refresh();
      setDocument(created.document);
      setSource(created.document.source);
      setView('editor');
    } catch (caught) {
      setError(describeError(caught));
    }
  };

  const transition = async (kind: WipTransition) => {
    if (!document) return;
    try {
      const result = await api.transitionWip({
        id: document.id,
        baseline: document.revision,
        source,
        transition: kind,
      });
      onSaved(result);
      const reloaded = await api.readDocument(document.kind, document.id);
      setDocument(reloaded);
      setSource(reloaded.source);
    } catch (caught) {
      setError(describeError(caught));
    }
  };

  const acceptDisk = () => {
    if (!conflict?.disk_source) return;
    setSource(conflict.disk_source);
    setConflict(null);
    reportStatus('已采用磁盘版本');
  };

  const projectPathRef = useRef(project?.path);
  projectPathRef.current = project?.path;

  const changePreview = useCallback(
    async (start: boolean) => {
      const projectPath = project?.path;
      if (!projectPath || previewBusyRef.current) return;
      previewBusyRef.current = true;
      previewOperationRef.current += 1;
      setPreviewBusy(true);
      setPreviewError(null);
      try {
        const next = await (start ? api.startPreview('site') : api.stopPreview('site'));
        if (projectPathRef.current === projectPath) {
          setPreview(next);
          setPreviewReady(true);
          if (!start) setStatus('预览已停止');
        }
      } catch (caught) {
        if (projectPathRef.current === projectPath) {
          const command = asCommandError(caught);
          const message = command.hint ? `${command.message} — ${command.hint}` : command.message;
          setPreviewError(message);
          setStatus(`站点预览：${message}`);
        }
      } finally {
        previewBusyRef.current = false;
        setPreviewBusy(false);
      }
    },
    [project?.path],
  );

  const startPreview = useCallback(() => changePreview(true), [changePreview]);

  const projectScope = useRef(project?.path ?? null);
  projectScope.current = project?.path ?? null;
  const route = {
    view,
    settingsSection: view === 'settings' ? settingsSection : null,
    appearanceSection: view === 'appearance' ? appearanceSection : null,
    doc: view === 'editor' && document ? { kind: document.kind, id: document.id } : null,
  };
  const navigation = useNavigationHistory(
    route,
    project?.path ?? null,
    async (previous) => {
      const scope = projectScope.current;
      if (previous.doc && (document?.id !== previous.doc.id || document?.kind !== previous.doc.kind)) {
        const loaded = await api.readDocument(previous.doc.kind, previous.doc.id);
        if (scope !== projectScope.current) return;
        setDocument(loaded);
        setSource(loaded.source);
        setConflict(null);
      }
      if (previous.settingsSection) setSettingsSection(previous.settingsSection);
      if (previous.appearanceSection) setAppearanceSection(previous.appearanceSection);
      setView(previous.view);
    },
    (caught) => setError(describeError(caught)),
  );

  const previewState = preview?.site.state ?? 'stopped';
  const previewRetrying = preview?.site.state === 'crashed' && preview.site.will_retry;
  const showingSiteInfo = view === 'appearance' && appearanceSection === 'info';
  const previewInUse = view === 'preview' || showingSiteInfo;
  const previewInUseRef = useRef(previewInUse);
  previewInUseRef.current = previewInUse;

  useEffect(() => {
    if (view !== 'preview' && !showingSiteInfo) {
      previewAutoAttemptRef.current = null;
      return;
    }
    const projectPath = project?.path;
    if (
      !projectPath ||
      !previewReady ||
      previewBusy ||
      previewState === 'running' ||
      previewState === 'starting' ||
      previewRetrying
    ) {
      return;
    }
    if (previewAutoAttemptRef.current === projectPath) return;
    previewAutoAttemptRef.current = projectPath;
    void startPreview();
  }, [view, showingSiteInfo, project?.path, previewReady, previewBusy, previewState, previewRetrying, startPreview]);

  useEffect(() => {
    if (
      !project ||
      previewInUse ||
      previewBusy ||
      (previewState !== 'running' && previewState !== 'starting' && !previewRetrying)
    ) {
      return;
    }
    const timer = window.setTimeout(() => {
      if (!previewInUseRef.current && !previewBusyRef.current) {
        setStatus('预览空闲已满 5 分钟，正在自动停止');
        void changePreview(false);
      }
    }, PREVIEW_IDLE_MS);
    return () => window.clearTimeout(timer);
  }, [
    project?.path,
    previewInUse,
    previewBusy,
    previewState === 'running' || previewState === 'starting' || previewRetrying,
    changePreview,
  ]);

  const activeNavId: ViewId = view === 'editor' && document ? CONTENT_VIEWS[document.kind] : view;
  const currentEntry = ALL_ENTRIES.find((entry) => entry.id === activeNavId);
  const sectionLabel =
    view === 'appearance'
      ? { info: '站点信息', beautify: '站点美化', filing: '备案管理' }[appearanceSection]
      : view === 'settings'
        ? {
            site: '站点设置',
            deploy: '部署目标',
            attachments: '附件存储',
            'network-images': '网络图片',
            backup: '备份设置',
          }[settingsSection]
        : null;

  const savedLabel = autosave.state.saving
    ? '保存中…'
    : autosave.hash === autosave.state.savedHash
      ? '已同步'
      : '有未保存的改动';
  const savedTone = autosave.state.saving
    ? 'neutral'
    : autosave.hash === autosave.state.savedHash
      ? 'success'
      : 'warning';

  const themeLabel = preference === 'system' ? '跟随系统' : preference === 'light' ? '浅色主题' : '深色主题';
  const ThemeIcon = preference === 'system' ? Monitor : preference === 'light' ? Sun : Moon;

  const drawerWidth = sidebarCollapsed ? 72 : 256;

  return (
    <Box sx={{ display: 'flex', height: '100vh', width: '100vw', overflow: 'hidden', bgcolor: 'background.default' }}>
      {/* MD3 Navigation Drawer / Rail */}
      <Paper
        component="aside"
        square
        sx={(theme) => ({
          width: drawerWidth,
          flexShrink: 0,
          display: 'flex',
          flexDirection: 'column',
          bgcolor: theme.md3.surfaceContainerLow,
          borderRight: `1px solid ${theme.md3.outlineVariant}`,
          transition: 'width 180ms cubic-bezier(0.2, 0, 0, 1)',
          overflow: 'hidden',
        })}
      >
        {/* Brand header */}
        <Stack
          direction="row"
          sx={{ px: sidebarCollapsed ? 1 : 2, height: 58, flexShrink: 0, alignItems: "center", justifyContent: sidebarCollapsed ? 'center' : 'space-between' }}
        >
          {!sidebarCollapsed && (
            <Stack direction="row" spacing={1.25} sx={{ minWidth: 0, alignItems: "center" }}>
              <Box
                component="img"
                src={brandLogo}
                alt="Veloct Blog"
                sx={{ width: 28, height: 28, borderRadius: '8px', flexShrink: 0 }}
              />
              <Typography variant="subtitle1" noWrap sx={{ fontWeight: 700, letterSpacing: '-0.01em' }}>
                Veloct Blog
              </Typography>
            </Stack>
          )}
          <Tooltip title={sidebarCollapsed ? '展开侧边栏' : '折叠侧边栏'} placement="right">
            <IconButton
              size="small"
              onClick={toggleSidebar}
              aria-label={sidebarCollapsed ? '展开侧边栏' : '折叠侧边栏'}
            >
              <Icon name={sidebarCollapsed ? 'expand' : 'collapse'} size={18} />
            </IconButton>
          </Tooltip>
        </Stack>

        {/* Project Switcher */}
        {!sidebarCollapsed && (
          <Box sx={{ px: 1.5, pb: 1.5, flexShrink: 0 }}>
            {!project ? (
              <Paper variant="outlined" sx={{ p: 1.5, borderRadius: 3 }}>
                <Stack spacing={1}>
                  <Typography variant="caption" color="text.secondary">
                    打开或新建一个项目目录
                  </Typography>
                  <TextField
                    size="small"
                    value={pathInput}
                    onChange={(event) => setPathInput(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') void openProject();
                    }}
                    placeholder="D:/我的站点"
                    slotProps={{ htmlInput: { spellCheck: false } }}
                  />
                  <Button variant="contained" size="small" startIcon={<FolderOpen size={15} />} onClick={() => void openProject()}>
                    打开项目
                  </Button>
                  {projectHistory.length > 0 && (
                    <Box sx={{ pt: 0.5 }}>
                      <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>
                        最近打开
                      </Typography>
                      <List dense disablePadding sx={{ mt: 0.5 }}>
                        {projectHistory.slice(0, 4).map((item) => (
                          <ListItemButton
                            key={item.path}
                            onClick={() => void openProject(item.path)}
                            sx={{ borderRadius: 2, py: 0.5, px: 1 }}
                          >
                            <ListItemText
                              primary={item.name}
                              secondary={item.path} slotProps={{ primary: { variant: 'caption', noWrap: true, sx: { fontWeight: 600 } }, secondary: { variant: 'caption', noWrap: true, sx: { fontSize: '0.68rem' } } }}
                            />
                          </ListItemButton>
                        ))}
                      </List>
                    </Box>
                  )}
                </Stack>
              </Paper>
            ) : (
              <Paper
                variant="outlined"
                sx={(theme) => ({
                  p: 1.25,
                  borderRadius: 3,
                  bgcolor: theme.md3.surfaceContainer,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 1,
                })}
              >
                <Box sx={{ minWidth: 0, flex: 1 }}>
                  <Typography variant="subtitle2" noWrap title={project.path}>
                    {project.name}
                  </Typography>
                  <Typography variant="caption" color="text.secondary" noWrap sx={{ display: 'block', fontSize: '0.7rem' }}>
                    {project.path}
                  </Typography>
                </Box>
                <Tooltip title="切换项目">
                  <IconButton size="small" onClick={() => void openProject('')} aria-label="切换项目">
                    <FolderOpen size={16} />
                  </IconButton>
                </Tooltip>
              </Paper>
            )}
          </Box>
        )}

        {/* Navigation Groups */}
        <Box
          component="nav"
          aria-label="主导航"
          sx={{ flex: 1, overflowY: 'auto', overflowX: 'hidden', px: 1.25, pb: 1 }}
        >
          {NAV_GROUPS.map((group) => (
            <List
              key={group.label}
              dense
              subheader={
                !sidebarCollapsed ? (
                  <ListSubheader
                    disableSticky
                    sx={{
                      bgcolor: 'transparent',
                      color: 'text.secondary',
                      fontSize: '0.7rem',
                      fontWeight: 600,
                      letterSpacing: '0.04em',
                      lineHeight: '28px',
                      px: 1.5,
                      mt: 0.5,
                    }}
                  >
                    {group.label}
                  </ListSubheader>
                ) : (
                  <Divider sx={{ my: 0.75 }} />
                )
              }
            >
              {group.entries.map((entry) => {
                const selected = activeNavId === entry.id;
                const badgeCount = entry.id === 'attachments' ? attachmentIssueCount : 0;
                const button = (
                  <ListItemButton
                    key={entry.id}
                    selected={selected}
                    aria-current={selected ? 'page' : undefined}
                    onClick={() => setView(entry.id)}
                    sx={{
                      justifyContent: sidebarCollapsed ? 'center' : 'flex-start',
                      px: sidebarCollapsed ? 1 : 1.75,
                      py: 0.875,
                      mb: 0.25,
                    }}
                  >
                    <ListItemIcon
                      sx={{
                        minWidth: sidebarCollapsed ? 0 : 32,
                        color: 'inherit',
                        justifyContent: 'center',
                      }}
                    >
                      <Badge color="error" badgeContent={badgeCount} max={99}>
                        <Icon name={entry.icon} size={18} />
                      </Badge>
                    </ListItemIcon>
                    {!sidebarCollapsed && (
                      <ListItemText
                        primary={entry.label} slotProps={{ primary: { variant: 'body2', noWrap: true, sx: { fontWeight: selected ? 600 : 500 } } }}
                      />
                    )}
                  </ListItemButton>
                );

                return sidebarCollapsed ? (
                  <Tooltip key={entry.id} title={entry.label} placement="right">
                    {button}
                  </Tooltip>
                ) : (
                  button
                );
              })}
            </List>
          ))}
        </Box>

        <Divider />

        {/* Sidebar Footer: Theme Switcher + Settings */}
        <Stack spacing={0.5} sx={{ p: 1.25, flexShrink: 0 }}>
          <Tooltip title={`外观主题：${themeLabel}（点击切换）`} placement="right">
            <ListItemButton
              onClick={cyclePreference}
              sx={{
                justifyContent: sidebarCollapsed ? 'center' : 'flex-start',
                px: sidebarCollapsed ? 1 : 1.75,
                py: 0.75,
              }}
            >
              <ListItemIcon sx={{ minWidth: sidebarCollapsed ? 0 : 32, color: 'inherit', justifyContent: 'center' }}>
                <ThemeIcon size={18} />
              </ListItemIcon>
              {!sidebarCollapsed && (
                <ListItemText
                  primary={themeLabel} slotProps={{ primary: { variant: 'body2', noWrap: true } }}
                />
              )}
            </ListItemButton>
          </Tooltip>

          <Tooltip title={sidebarCollapsed ? '设置' : ''} placement="right">
            <ListItemButton
              selected={view === 'settings'}
              aria-current={view === 'settings' ? 'page' : undefined}
              onClick={() => setView('settings')}
              sx={{
                justifyContent: sidebarCollapsed ? 'center' : 'flex-start',
                px: sidebarCollapsed ? 1 : 1.75,
                py: 0.75,
              }}
            >
              <ListItemIcon sx={{ minWidth: sidebarCollapsed ? 0 : 32, color: 'inherit', justifyContent: 'center' }}>
                <Icon name="settings" size={18} />
              </ListItemIcon>
              {!sidebarCollapsed && (
                <ListItemText
                  primary="设置" slotProps={{ primary: { variant: 'body2', noWrap: true, sx: { fontWeight: view === 'settings' ? 600 : 500 } } }}
                />
              )}
            </ListItemButton>
          </Tooltip>
        </Stack>
      </Paper>

      {/* Main Column */}
      <Box sx={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        {/* MD3 Top App Bar */}
        <Box
          component="header"
          sx={(theme) => ({
            height: 56,
            px: 2.5,
            flexShrink: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 2,
            borderBottom: `1px solid ${theme.md3.outlineVariant}`,
            bgcolor: theme.md3.surface,
          })}
        >
          <Stack direction="row" spacing={1} sx={{ minWidth: 0, alignItems: "center" }}>
            <Tooltip title="返回上一页">
              <span>
                <IconButton
                  size="small"
                  aria-label="返回上一页"
                  disabled={!navigation.canGoBack}
                  onClick={() => void navigation.goBack()}
                >
                  <ArrowLeft size={18} />
                </IconButton>
              </span>
            </Tooltip>

            <Breadcrumbs aria-label="当前位置" sx={{ '& .MuiBreadcrumbs-ol': { flexWrap: 'nowrap' } }}>
              <Link
                component="button"
                underline="hover"
                color="text.secondary"
                variant="body2"
                onClick={() => setView('dashboard')}
              >
                {project ? project.name : '未打开项目'}
              </Link>
              <Link
                component="button"
                underline="hover"
                color={sectionLabel || (view === 'editor' && document) ? 'text.secondary' : 'text.primary'}
                variant="body2"
                onClick={() => setView(activeNavId)} sx={{ fontWeight: sectionLabel || (view === 'editor' && document) ? 400 : 600 }}
              >
                {currentEntry?.label ?? '编辑器'}
              </Link>
              {sectionLabel && (
                <Typography variant="body2" color="text.primary" noWrap sx={{ fontWeight: 600 }}>
                  {sectionLabel}
                </Typography>
              )}
              {view === 'editor' && document && (
                <Typography variant="body2" color="text.primary" noWrap sx={{ maxWidth: 280, fontWeight: 600 }}>
                  {document.title}
                </Typography>
              )}
            </Breadcrumbs>
          </Stack>

          <Stack direction="row" spacing={1} sx={{ alignItems: "center", flexShrink: 0 }}>
            {view === 'editor' &&
              (previewState === 'running' ? (
                <Button
                  size="small"
                  variant="outlined"
                  disabled={previewBusy}
                  onClick={() => void changePreview(false)}
                >
                  停止预览
                </Button>
              ) : (
                <Button
                  size="small"
                  variant="contained"
                  disabled={!project || previewBusy || previewState === 'starting'}
                  onClick={() => void startPreview()}
                >
                  启动预览
                </Button>
              ))}
            <Box component="span" role="status" aria-live="polite" aria-atomic="true">
              <Chip tone={savedTone} title={savedLabel}>
                {savedLabel}
              </Chip>
            </Box>
            {autoBackup && (
              <Chip
                tone={autoBackup.needs_acknowledgement ? 'warning' : 'neutral'}
                title={autoBackup.description}
              >
                {autoBackup.needs_acknowledgement
                  ? '自动备份待确认'
                  : autoBackup.decision.decision === 'due'
                    ? '自动备份即将执行'
                    : autoBackup.description}
              </Chip>
            )}
            {issues.length > 0 && (
              <Chip tone="warning" title={issues.join('\n')}>
                {issues.length} 个索引问题
              </Chip>
            )}
          </Stack>
        </Box>

        {/* Scrollable Content Region */}
        <Box
          key={view}
          className="content content--rise"
          sx={{
            flex: 1,
            minHeight: 0,
            overflow: view === 'preview' || view === 'editor' || showingSiteInfo ? 'hidden' : 'auto',
            p: view === 'preview' ? 0 : view === 'editor' ? 2 : 3,
            display: 'flex',
            flexDirection: 'column',
          }}
        >
          <Feedback message={error} tone="error" title="出错了" />

          {view === 'dashboard' ? (
            <Dashboard documents={documents} onSelect={(entry) => void selectDocument(entry)} />
          ) : view === 'articles' ? (
            <ContentManager
              kind="article"
              documents={documents}
              onDelete={deleteDocument}
              onCreate={() => createDocument('article')}
              onSelect={(entry) => void selectDocument(entry)}
            />
          ) : view === 'pages' ? (
            <ContentManager
              kind="page"
              documents={documents}
              onDelete={deleteDocument}
              onCreate={() => createDocument('page')}
              onSelect={(entry) => void selectDocument(entry)}
            />
          ) : view === 'knowledge' ? (
            <Stack spacing={3} sx={{ maxWidth: 1000, width: '100%', mx: 'auto' }}>
              <ContentManager
                kind="knowledge"
                documents={documents}
                onDelete={deleteDocument}
                onCreate={() => createDocument('knowledge')}
                onSelect={(entry) => void selectDocument(entry)}
              />
              <LinkedKnowledgePanel key={project?.path ?? 'none'} enabled={project !== null} />
            </Stack>
          ) : view === 'attachments' ? (
            <Box sx={{ maxWidth: 1120, width: '100%', mx: 'auto' }}>
              <AttachmentPanel
                key={project?.path ?? 'no-project'}
                onOpenSettings={() => {
                  setSettingsSection('attachments');
                  setView('settings');
                }}
                enabled={project !== null}
                onInsertMarkdown={(markdown) => {
                  if (document) {
                    setView('editor');
                    const next = `${source.trimEnd()}\n\n${markdown}\n`;
                    setSource(next);
                    autosave.onChange(next);
                    reportStatus('已将附件 Markdown 插入编辑器，保存后生效', 'success');
                  } else {
                    reportStatus('请先打开一篇文章，再插入附件 Markdown', 'warning');
                  }
                }}
              />
            </Box>
          ) : view === 'works' ? (
            <Box sx={{ maxWidth: 1080, width: '100%', mx: 'auto' }}>
              <WorksPanel enabled={project !== null} />
            </Box>
          ) : view === 'backups' ? (
            <Box sx={{ maxWidth: 1000, width: '100%', mx: 'auto' }}>
              <BackupPanel enabled={project !== null} />
            </Box>
          ) : view === 'navigation' ? (
            <NavigationPanel key={project?.path ?? 'no-project'} projectPath={project?.path ?? null} pages={documents} />
          ) : view === 'publish' ? (
            <Box sx={{ maxWidth: 1000, width: '100%', mx: 'auto' }}>
              <PublishPanel
                enabled={project !== null}
                projectPath={project?.path ?? null}
                onInitializeProject={async () => {
                  try {
                    const initialized = await api.initializeCurrentProject();
                    setProject(initialized);
                    setStatus('项目站点模板已初始化，正在刷新');
                    await refresh();
                  } catch (caught) {
                    setError(describeError(caught));
                  }
                }}
                onPublished={() => {
                  void refresh();
                  setPreviewRevision((revision) => revision + 1);
                  setStatus('发布完成，正在刷新预览');
                }}
              />
            </Box>
          ) : view === 'appearance' ? (
            <Box
              sx={{
                display: 'flex',
                flexDirection: 'column',
                flex: 1,
                minHeight: 0,
                maxWidth: showingSiteInfo ? '100%' : 1040,
                width: '100%',
                mx: 'auto',
              }}
            >
              <PageHeader title="外观" description="管理站点信息、动效与备案" />
              <Tabs
                value={appearanceSection}
                onChange={(_, next) => setAppearanceSection(next)}
                aria-label="外观分类"
                sx={{ mb: 2, flexShrink: 0 }}
              >
                <Tab value="info" label="站点信息" />
                <Tab value="beautify" label="站点美化" />
                <Tab value="filing" label="备案管理" />
              </Tabs>
              {appearanceSection === 'info' ? (
                <Box
                  sx={{
                    display: 'grid',
                    gridTemplateColumns: { xs: '1fr', xl: 'minmax(400px, 460px) minmax(0, 1fr)' },
                    gap: 2.5,
                    flex: 1,
                    minHeight: 0,
                    overflow: 'hidden',
                  }}
                >
                  <Box sx={{ overflowY: 'auto', pr: 0.5 }}>
                    <SiteSettingsPanel
                      key={project?.path ?? 'no-project'}
                      enabled={project !== null}
                      projectPath={project?.path ?? null}
                      mode="info"
                      onEditHome={() => {
                        const home = documents.find((entry) => entry.kind === 'page' && entry.slug === 'home');
                        if (!home) {
                          setError('找不到 slug 为 home 的页面');
                          return;
                        }
                        void selectDocument(home);
                      }}
                      onDraftChange={setSiteDraft}
                    />
                  </Box>
                  <Box sx={{ minHeight: 420, height: '100%', display: 'flex', flexDirection: 'column' }}>
                    <PreviewPanel
                      editorMode
                      enabled={project !== null}
                      preview={preview}
                      busy={previewBusy || !previewReady}
                      error={previewError}
                      draftSettings={siteDraft}
                      revision={previewRevision}
                      onRetry={() => void startPreview()}
                    />
                  </Box>
                </Box>
              ) : (
                <Box sx={{ overflowY: 'auto', flex: 1 }}>
                  <SiteSettingsPanel
                    key={project?.path ?? 'no-project'}
                    enabled={project !== null}
                    projectPath={project?.path ?? null}
                    onlySection={appearanceSection}
                  />
                </Box>
              )}
            </Box>
          ) : view === 'settings' ? (
            <Box sx={{ maxWidth: 1080, width: '100%', mx: 'auto' }}>
              <PageHeader
                title="设置"
                description="部署、资源与应用配置"
                actions={
                  <Button variant="outlined" size="small" startIcon={<Paperclip size={15} />} onClick={() => setView('attachments')}>
                    打开附件管理
                  </Button>
                }
              />
              <Tabs
                value={settingsSection}
                onChange={(_, next) => setSettingsSection(next)}
                aria-label="设置分类"
                sx={{ mb: 2.5 }}
              >
                <Tab value="site" label="站点设置" />
                <Tab value="deploy" label="部署目标" />
                <Tab value="attachments" label="附件存储" />
                <Tab value="network-images" label="网络图片" />
                <Tab value="backup" label="备份设置" />
              </Tabs>

              {settingsSection === 'site' && (
                <SiteSettingsPanel
                  key={project?.path ?? 'no-project'}
                  enabled={project !== null}
                  projectPath={project?.path ?? null}
                />
              )}
              {settingsSection === 'deploy' && <DeployPanel enabled={project !== null} />}
              {settingsSection === 'attachments' && (
                <AttachmentPanel key={project?.path ?? 'no-project'} enabled={project !== null} mode="settings" />
              )}
              {settingsSection === 'network-images' && (
                <NetworkImagePanel
                  key={project?.path ?? 'no-project'}
                  enabled={project !== null}
                  mode="settings"
                  onInsertMarkdown={(markdown) => {
                    if (!document) {
                      reportStatus('请先打开一篇文章，再插入网络图片', 'warning');
                      return;
                    }
                    const next = `${source.trimEnd()}\n\n${markdown}\n`;
                    setSource(next);
                    autosave.onChange(next);
                    setView('editor');
                    reportStatus('已插入网络图片并返回编辑器', 'success');
                  }}
                />
              )}
              {settingsSection === 'backup' && <BackupPanel enabled={project !== null} mode="settings" />}
            </Box>
          ) : view === 'preview' ? (
            <PreviewPanel
              enabled={project !== null}
              preview={preview}
              busy={previewBusy || !previewReady}
              error={previewError}
              revision={previewRevision}
              onRetry={() => void startPreview()}
            />
          ) : view === 'logs' ? (
            <Box sx={{ maxWidth: 1080, width: '100%', mx: 'auto' }}>
              <LogView enabled={project !== null} />
            </Box>
          ) : view === 'editor' ? (
            <Box
              sx={{
                display: 'flex',
                flex: 1,
                minHeight: 0,
                gap: 2,
                overflow: 'hidden',
              }}
            >
              <Box component="section" className="pane" sx={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
                {document ? (
                  <>
                    <PageHeader
                      level={2}
                      title={KIND_LABEL[document.kind]}
                      description={document.route}
                      actions={
                        <>
                          <Button size="small" variant="outlined" onClick={() => setView('preview')}>
                            打开站点预览
                          </Button>
                          {document.kind === 'article' ? (
                            <Button
                              size="small"
                              variant="outlined"
                              aria-controls="document-resources"
                              aria-expanded={resourceSidebarOpen}
                              onClick={() => setResourceSidebarOpen((opened) => !opened)}
                            >
                              {resourceSidebarOpen ? '收起资源栏' : '展开资源栏'}
                            </Button>
                          ) : (
                            <Button size="small" variant="outlined" onClick={() => setView('attachments')}>
                              附件管理
                            </Button>
                          )}
                          <Button
                            size="small"
                            variant="outlined"
                            onClick={() => {
                              setSettingsSection('network-images');
                              setView('settings');
                            }}
                          >
                            网络图片
                          </Button>
                          {document.wip_state === 'draft' && (
                            <Button size="small" variant="contained" onClick={() => void transition('publish_wip')}>
                              发布 WIP
                            </Button>
                          )}
                          {document.wip_state === 'published_wip' && (
                            <>
                              <Button size="small" variant="outlined" onClick={() => void transition('unpublish_wip')}>
                                取消发布
                              </Button>
                              <Button size="small" variant="contained" onClick={() => void transition('finish')}>
                                完成
                              </Button>
                            </>
                          )}
                          {document.wip_state === 'finished_with_history' && (
                            <Chip tone="success" title="旧 WIP 地址会永久重定向到文章地址">
                              历史 WIP 地址已重定向
                            </Chip>
                          )}
                        </>
                      }
                    />

                    {conflict && (
                      <StateBlock
                        tone="error"
                        title="保存被拒绝：文件在磁盘上已改变"
                        description={
                          <Stack spacing={0.5}>
                            <Typography variant="body2">{conflict.conflict_message}</Typography>
                            <Typography variant="caption" color="text.secondary">
                              Veloct Blog 没有覆盖磁盘上的内容。你的编辑仍在编辑器里。
                            </Typography>
                          </Stack>
                        }
                        actions={
                          <>
                            <Button size="small" variant="outlined" onClick={acceptDisk} disabled={!conflict.disk_source}>
                              采用磁盘版本（放弃我的编辑）
                            </Button>
                            <Button
                              size="small"
                              variant="contained"
                              onClick={() => {
                                setConflict(null);
                                void autosave.saveNow();
                              }}
                            >
                              保留我的编辑并重试
                            </Button>
                          </>
                        }
                      />
                    )}

                    {document.diagnostics.length > 0 && (
                      <StateBlock
                        tone="warning"
                        title="文档诊断"
                        description={
                          <Box component="ul" sx={{ m: 0, pl: 2.5 }}>
                            {document.diagnostics.map((line) => (
                              <li key={line}>{line}</li>
                            ))}
                          </Box>
                        }
                      />
                    )}

                    <Box sx={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
                      <Editor
                        key={`${project?.path}:${document.kind}:${document.id}`}
                        ref={editorHandle}
                        source={source}
                        editable
                        onChange={(next) => {
                          setSource(next);
                          autosave.onChange(next);
                        }}
                      />
                    </Box>
                  </>
                ) : (
                  <Box sx={{ maxWidth: 720, width: '100%', mx: 'auto', pt: 4 }}>
                    <PageHeader
                      title="编辑"
                      description="选择内容后直接在这里所见即所得写作，也可切换 MD 源码；查看网站效果请打开站点预览。"
                    />
                    <StateBlock
                      tone="empty"
                      title={project ? '还没有打开任何内容' : '还没有打开项目'}
                      description={project ? '从左侧选择一篇内容，或新建一篇。' : '打开一个项目目录以开始。'}
                    />
                  </Box>
                )}
              </Box>

              {document?.kind === 'article' && (
                <DocumentResourcePanel
                  key={`${project?.path}:${document.id}`}
                  documentId={document.id}
                  source={source}
                  hidden={!resourceSidebarOpen}
                  onInsertMarkdown={(markdown) => {
                    if (!editorHandle.current) throw new Error('编辑器尚未就绪，请稍后重试。');
                    editorHandle.current.insertMarkdown(markdown);
                  }}
                  onOpenManager={() => setView('attachments')}
                />
              )}
            </Box>
          ) : null}
        </Box>

        {/* Subtle Bottom Status Bar */}
        <Box
          component="footer"
          sx={(theme) => ({
            height: 30,
            px: 2.5,
            flexShrink: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            borderTop: `1px solid ${theme.md3.outlineVariant}`,
            bgcolor: theme.md3.surfaceContainerLow,
          })}
        >
          <Typography variant="caption" color="text.secondary" noWrap>
            {status}
          </Typography>
          <Typography variant="caption" color="text.secondary" noWrap>
            {project ? project.name : '未打开项目'}
          </Typography>
        </Box>
      </Box>

      <InputDialog
        open={creatingKind !== null}
        title={
          creatingKind === 'article'
            ? '新建文章'
            : creatingKind === 'page'
              ? '新建页面'
              : '新建知识库条目'
        }
        label={
          creatingKind === 'article'
            ? '文章标题'
            : creatingKind === 'page'
              ? '页面标题'
              : '知识库条目标题'
        }
        placeholder="输入标题…"
        confirmLabel="创建并编辑"
        onCancel={() => setCreatingKind(null)}
        onSubmit={(title) => {
          if (creatingKind) void confirmCreateDocument(creatingKind, title);
        }}
      />
    </Box>
  );
}
