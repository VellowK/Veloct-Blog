import { useCallback, useEffect, useState } from 'react';
import {
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControlLabel,
  IconButton,
  List,
  ListItem,
  ListItemButton,
  ListItemText,
  Stack,
  Switch,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import { ArrowDown, ArrowUp, Plus, Search, Trash2, X } from 'lucide-react';
import { Card, PageHeader, StateBlock } from './components/ui';
import { api, describeError, type FileRevision, type NavigationItem, type RibbonEntry } from './lib/api';
import { menuPageOptions } from './lib/menuPages';

function PageLinkDialog({
  open,
  pages,
  onSelect,
  onClose,
}: {
  open: boolean;
  pages: readonly RibbonEntry[];
  onSelect: (page: RibbonEntry) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState('');
  const options = menuPageOptions(pages, query);

  useEffect(() => {
    if (open) setQuery('');
  }, [open]);

  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth aria-labelledby="navigation-page-title">
      <DialogTitle
        id="navigation-page-title"
        sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}
      >
        <span>选择页面链接</span>
        <IconButton size="small" aria-label="关闭页面选择" onClick={onClose}>
          <X size={18} />
        </IconButton>
      </DialogTitle>
      <DialogContent>
        <TextField
          autoFocus
          margin="dense"
          label="搜索页面"
          placeholder="输入页面名称或链接"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          slotProps={{
            input: {
              startAdornment: <Search size={16} style={{ marginRight: 8, opacity: 0.6 }} />,
            },
          }}
        />
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1, mb: 1.5 }}>
          选择后填入链接地址，点击“新增菜单”才会添加。仅显示可生成的页面。
        </Typography>
        {options.length > 0 ? (
          <List disablePadding aria-label="可选页面" sx={{ maxHeight: 320, overflowY: 'auto' }}>
            {options.map((page) => (
              <ListItemButton key={page.id} onClick={() => onSelect(page)} sx={{ borderRadius: 2 }}>
                <ListItemText primary={page.title} secondary={page.route} />
              </ListItemButton>
            ))}
          </List>
        ) : (
          <Typography variant="body2" color="text.secondary" role="status" sx={{ py: 3, textAlign: 'center' }}>
            {query.trim() ? '没有匹配的页面。' : '暂无可选页面，请先在页面管理中创建页面。'}
          </Typography>
        )}
      </DialogContent>
      <DialogActions>
        <Button variant="text" onClick={onClose}>
          取消
        </Button>
      </DialogActions>
    </Dialog>
  );
}

const DEFAULT_FALLBACK_ITEMS: NavigationItem[] = [
  { id: 'builtin-home', label: '首页', href: '/', icon: 'home', visible: true, builtin: true },
  { id: 'builtin-article', label: '文章', href: '/article/', icon: 'article', visible: true, builtin: true },
  { id: 'builtin-docs', label: '知识库', href: '/docs/', icon: 'docs', visible: true, builtin: true },
  { id: 'builtin-works', label: '作品', href: '/works/', icon: 'works', visible: true, builtin: true },
  { id: 'builtin-archive', label: '归档', href: '/archive/', icon: 'archive', visible: true, builtin: true },
  { id: 'builtin-links', label: '友链', href: '/links/', icon: 'links', visible: true, builtin: true },
  { id: 'builtin-about', label: '关于', href: '/about/', icon: 'about', visible: true, builtin: true },
];

export default function NavigationPanel({
  projectPath,
  pages,
  embedded = false,
}: {
  projectPath: string | null;
  pages: readonly RibbonEntry[];
  embedded?: boolean;
}) {
  const [items, setItems] = useState<NavigationItem[]>(DEFAULT_FALLBACK_ITEMS);
  const [revision, setRevision] = useState<FileRevision | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [label, setLabel] = useState('');
  const [href, setHref] = useState('/');
  const [choosingPage, setChoosingPage] = useState(false);

  const load = useCallback(async () => {
    if (!projectPath) {
      setItems(DEFAULT_FALLBACK_ITEMS);
      setRevision(null);
      setError(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const view = await api.navigationSettings();
      setItems(view.items);
      setRevision(view.revision);
    } catch (caught) {
      setError(describeError(caught));
    } finally {
      setLoading(false);
    }
  }, [projectPath]);

  useEffect(() => {
    void load();
  }, [load]);

  const persist = async (next: NavigationItem[], successMessage: string) => {
    if (!projectPath) {
      setItems(next);
      return;
    }
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const saved = await api.saveNavigationSettings(next, revision);
      setItems(saved.items);
      setRevision(saved.revision);
      setNotice(successMessage);
    } catch (caught) {
      setError(describeError(caught));
    } finally {
      setSaving(false);
    }
  };

  const add = () => {
    const text = label.trim();
    if (!text) return;
    const nextItem: NavigationItem = {
      id: `custom-${Date.now()}`,
      label: text,
      href: href.trim() || '/',
      icon: 'links',
      visible: true,
      builtin: false,
    };
    setLabel('');
    setHref('/');
    void persist([...items, nextItem], `已添加菜单「${text}」并写入 data/nav.json`);
  };

  const move = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= items.length) return;
    const next = [...items];
    const [item] = next.splice(index, 1);
    if (!item) return;
    next.splice(target, 0, item);
    void persist(next, '菜单顺序已保存');
  };

  return (
    <Box component="section" aria-labelledby="navigation-title" sx={embedded ? undefined : { maxWidth: 960, mx: 'auto' }}>
      <PageHeader
        level={embedded ? 2 : 1}
        title={<span id="navigation-title">菜单管理</span>}
        description="真实保存到项目 data/nav.json，构建与预览均同步生效。预置菜单可隐藏，自定义菜单可自由增删和排序。"
        actions={
          <Chip
            size="small"
            variant="outlined"
            label={`${items.filter((menu) => menu.visible).length} / ${items.length} 项显示`}
          />
        }
      />

      {error && (
        <StateBlock
          tone="error"
          title="菜单保存或读取失败"
          description={error}
          actions={
            <Button size="small" variant="outlined" onClick={() => void load()}>
              重新读取
            </Button>
          }
          onDismiss={() => setError(null)}
        />
      )}
      {notice && <StateBlock tone="success" description={notice} onDismiss={() => setNotice(null)} />}

      <Card title="网站菜单" description="隐藏菜单不会删除对应页面，预置菜单不可删除。">
        {loading ? (
          <StateBlock tone="loading" inline description="正在读取 data/nav.json…" />
        ) : (
          <List disablePadding aria-label="网站菜单">
            {items.map((menu, index) => (
              <Box key={menu.id}>
                {index > 0 && <Divider />}
                <ListItem
                  disableGutters
                  sx={{
                    py: 1.25,
                    opacity: menu.visible ? 1 : 0.6,
                    gap: 2,
                    flexWrap: 'wrap',
                  }}
                >
                  <Box sx={{ flex: '1 1 200px', minWidth: 0 }}>
                    <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
                      <Typography variant="subtitle2" noWrap>
                        {menu.label}
                      </Typography>
                      <Chip
                        size="small"
                        variant="outlined"
                        label={menu.builtin ? '预置' : '自定义'}
                        sx={{ height: 22, fontSize: '0.7rem' }}
                      />
                    </Stack>
                    <Typography variant="caption" color="text.secondary" noWrap sx={{ display: 'block', mt: 0.25 }}>
                      {menu.href}
                    </Typography>
                  </Box>

                  <FormControlLabel
                    sx={{ m: 0 }}
                    control={
                      <Switch
                        checked={menu.visible}
                        disabled={saving}
                        slotProps={{ input: { 'aria-label': `显示${menu.label}菜单` } }}
                        onChange={(event) => {
                          const next = items.map((item) =>
                            item.id === menu.id ? { ...item, visible: event.target.checked } : item,
                          );
                          void persist(next, `已${event.target.checked ? '显示' : '隐藏'}菜单「${menu.label}」`);
                        }}
                      />
                    }
                    label={
                      <Typography variant="caption" color="text.secondary" sx={{ ml: 0.5, minWidth: 28 }}>
                        {menu.visible ? '显示' : '隐藏'}
                      </Typography>
                    }
                  />

                  <Stack direction="row" spacing={0.5} sx={{ alignItems: "center" }}>
                    <Tooltip title="上移">
                      <span>
                        <IconButton
                          size="small"
                          disabled={saving || index === 0}
                          aria-label={`上移${menu.label}`}
                          onClick={() => move(index, -1)}
                        >
                          <ArrowUp size={16} />
                        </IconButton>
                      </span>
                    </Tooltip>
                    <Tooltip title="下移">
                      <span>
                        <IconButton
                          size="small"
                          disabled={saving || index === items.length - 1}
                          aria-label={`下移${menu.label}`}
                          onClick={() => move(index, 1)}
                        >
                          <ArrowDown size={16} />
                        </IconButton>
                      </span>
                    </Tooltip>
                    {menu.builtin ? (
                      <Typography variant="caption" color="text.secondary" sx={{ px: 1 }}>
                        保留
                      </Typography>
                    ) : (
                      <Tooltip title="删除">
                        <IconButton
                          size="small"
                          color="error"
                          disabled={saving}
                          aria-label={`删除${menu.label}菜单`}
                          onClick={() =>
                            void persist(
                              items.filter((item) => item.id !== menu.id),
                              `已删除菜单「${menu.label}」`,
                            )
                          }
                        >
                          <Trash2 size={16} />
                        </IconButton>
                      </Tooltip>
                    )}
                  </Stack>
                </ListItem>
              </Box>
            ))}
          </List>
        )}
      </Card>

      <Card title="新增菜单" description="选择已有页面，或填写站内路径与外部链接。">
        <Box
          component="form"
          onSubmit={(event) => {
            event.preventDefault();
            add();
          }}
        >
          <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5} sx={{ alignItems: { xs: 'stretch', md: 'flex-start' } }}>
            <TextField
              label="菜单名称"
              placeholder="例如：关于"
              value={label}
              disabled={saving}
              onChange={(event) => setLabel(event.target.value)}
              sx={{ flex: '1 1 180px' }}
            />
            <Stack direction="row" spacing={1} sx={{ flex: '2 1 280px' }}>
              <TextField
                label="链接地址 / 页面"
                placeholder="/about/ 或 https://…"
                value={href}
                disabled={saving}
                onChange={(event) => setHref(event.target.value)}
              />
              <Button
                variant="outlined"
                aria-haspopup="dialog"
                disabled={saving}
                onClick={() => setChoosingPage(true)}
                sx={{ flexShrink: 0 }}
              >
                选择页面
              </Button>
            </Stack>
            <Button
              type="submit"
              variant="contained"
              startIcon={<Plus size={16} />}
              disabled={saving || !label.trim()}
              sx={{ flexShrink: 0 }}
            >
              新增菜单
            </Button>
          </Stack>
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1.25 }}>
            支持站内路径（以 / 开头）或 http(s) 外部链接，留空使用 /。
          </Typography>
        </Box>
      </Card>

      <PageLinkDialog
        open={choosingPage}
        pages={pages}
        onSelect={(page) => {
          setHref(page.route);
          if (!label.trim()) setLabel(page.title);
          setChoosingPage(false);
        }}
        onClose={() => setChoosingPage(false)}
      />
    </Box>
  );
}
