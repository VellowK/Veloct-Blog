import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowDown, ArrowUp, Plus, Trash2, X } from 'lucide-react';
import { Card, PageHeader, StateBlock } from './components/ui';
import { api, describeError, type FileRevision, type NavigationItem, type RibbonEntry } from './lib/api';
import { menuPageOptions } from './lib/menuPages';

function PageLinkDialog({
  pages,
  onSelect,
  onClose,
}: {
  pages: readonly RibbonEntry[];
  onSelect: (page: RibbonEntry) => void;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState('');
  const options = menuPageOptions(pages, query);
  useEffect(() => {
    const dialog = dialogRef.current;
    const returnFocus = document.activeElement;
    dialog?.showModal();
    dialog?.querySelector<HTMLInputElement>('input[type="search"]')?.focus();
    return () => {
      dialog?.close();
      if (returnFocus instanceof HTMLElement && returnFocus.isConnected) returnFocus.focus();
    };
  }, []);

  return createPortal(
    <dialog
      ref={dialogRef}
      className="navigation-page-dialog"
      aria-labelledby="navigation-page-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          onClose();
        }
      }}
    >
      <header className="navigation-page-dialog__header">
        <h2 id="navigation-page-title">选择页面链接</h2>
        <button type="button" aria-label="关闭页面选择" onClick={onClose}>
          <X size={16} />
        </button>
      </header>
      <div className="navigation-page-dialog__body">
        <label htmlFor="navigation-page-search">搜索页面</label>
        <input
          id="navigation-page-search"
          type="search"
          placeholder="输入页面名称或链接"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <p className="navigation-hint">选择后填入链接地址，点击“新增菜单”才会添加。仅显示可生成的页面。</p>
        <ul className="navigation-page-options" aria-label="可选页面">
          {options.map((page) => (
            <li key={page.id}>
              <button type="button" onClick={() => onSelect(page)}>
                <strong>{page.title}</strong>
                <small>{page.route}</small>
              </button>
            </li>
          ))}
        </ul>
        {options.length === 0 && (
          <p role="status" className="navigation-empty">
            {query.trim() ? '没有匹配的页面。' : '暂无可选页面，请先在页面管理中创建页面。'}
          </p>
        )}
      </div>
      <footer className="navigation-page-dialog__footer">
        <button type="button" onClick={onClose}>
          取消
        </button>
      </footer>
    </dialog>,
    document.body,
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
    <section className={`navigation-panel${embedded ? ' is-embedded' : ' page'}`} aria-labelledby="navigation-title">
      <PageHeader
        level={embedded ? 2 : 1}
        title={<span id="navigation-title">菜单管理</span>}
        description="真实保存到项目 data/nav.json，构建与预览均同步生效。预置菜单可隐藏，自定义菜单可自由增删和排序。"
        actions={
          <span className="chip chip--neutral">
            {items.filter((menu) => menu.visible).length} / {items.length} 项显示
          </span>
        }
      />

      {error && (
        <StateBlock
          tone="error"
          title="菜单保存或读取失败"
          description={error}
          actions={
            <button type="button" onClick={() => void load()}>
              重新读取
            </button>
          }
          onDismiss={() => setError(null)}
        />
      )}
      {notice && <StateBlock tone="success" description={notice} onDismiss={() => setNotice(null)} />}

      <Card title="网站菜单" description="隐藏菜单不会删除对应页面，预置菜单不可删除。">
        {loading ? (
          <StateBlock tone="loading" inline description="正在读取 data/nav.json…" />
        ) : (
          <div className="navigation-list">
            <div className="navigation-columns" aria-hidden="true">
              <span>菜单 / 链接</span>
              <span>显示</span>
              <span>操作</span>
            </div>
            <ul aria-label="网站菜单">
              {items.map((menu, index) => (
                <li className={`navigation-row${menu.visible ? '' : ' is-hidden'}`} key={menu.id}>
                  <div className="navigation-item">
                    <div className="navigation-item-title">
                      <strong>{menu.label}</strong>
                      <span className="navigation-kind">{menu.builtin ? '预置' : '自定义'}</span>
                    </div>
                    <small title={menu.href}>{menu.href}</small>
                  </div>
                  <label className="navigation-visibility">
                    <input
                      type="checkbox"
                      checked={menu.visible}
                      disabled={saving}
                      aria-label={`显示${menu.label}菜单`}
                      onChange={(event) => {
                        const next = items.map((item) =>
                          item.id === menu.id ? { ...item, visible: event.target.checked } : item,
                        );
                        void persist(next, `已${event.target.checked ? '显示' : '隐藏'}菜单「${menu.label}」`);
                      }}
                    />
                    <span>{menu.visible ? '显示' : '隐藏'}</span>
                  </label>
                  <div className="navigation-actions">
                    <button
                      type="button"
                      className="icon-btn"
                      disabled={saving || index === 0}
                      title="上移"
                      aria-label={`上移${menu.label}`}
                      onClick={() => move(index, -1)}
                    >
                      <ArrowUp size={14} />
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      disabled={saving || index === items.length - 1}
                      title="下移"
                      aria-label={`下移${menu.label}`}
                      onClick={() => move(index, 1)}
                    >
                      <ArrowDown size={14} />
                    </button>
                    {menu.builtin ? (
                      <span className="navigation-protected" title="预置菜单不能删除">
                        保留
                      </span>
                    ) : (
                      <button
                        type="button"
                        className="navigation-delete"
                        disabled={saving}
                        aria-label={`删除${menu.label}菜单`}
                        onClick={() =>
                          void persist(
                            items.filter((item) => item.id !== menu.id),
                            `已删除菜单「${menu.label}」`,
                          )
                        }
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Card>

      <Card title="新增菜单" description="选择已有页面，或填写站内路径与外部链接。">
        <form
          className="navigation-add"
          onSubmit={(event) => {
            event.preventDefault();
            add();
          }}
        >
          <div className="navigation-add-fields">
            <div className="settings-field">
              <label htmlFor="navigation-label">菜单名称</label>
              <input
                id="navigation-label"
                value={label}
                placeholder="例如：关于"
                disabled={saving}
                onChange={(event) => setLabel(event.target.value)}
              />
            </div>
            <div className="settings-field">
              <label htmlFor="navigation-url">链接地址 / 页面</label>
              <div className="navigation-link-input">
                <input
                  id="navigation-url"
                  value={href}
                  placeholder="/about/ 或 https://…"
                  disabled={saving}
                  onChange={(event) => setHref(event.target.value)}
                />
                <button
                  type="button"
                  aria-haspopup="dialog"
                  disabled={saving}
                  onClick={() => setChoosingPage(true)}
                >
                  选择页面
                </button>
              </div>
            </div>
            <button type="submit" className="primary" disabled={saving || !label.trim()}>
              <Plus size={15} /> 新增菜单
            </button>
          </div>
          <p className="navigation-hint">支持站内路径（以 / 开头）或 http(s) 外部链接，留空使用 /。</p>
        </form>
      </Card>

      {choosingPage && (
        <PageLinkDialog
          pages={pages}
          onClose={() => setChoosingPage(false)}
          onSelect={(page) => {
            setHref(page.route);
            if (!label.trim()) setLabel(page.title);
            setChoosingPage(false);
          }}
        />
      )}
    </section>
  );
}
