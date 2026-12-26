/**
 * The WYSIWYG / Markdown editor.
 *
 * Works on the body alone while preserving frontmatter byte-for-byte via `src/lib/frontmatter.ts`.
 * Provides clean Lucide icon toolbar, modal link/image insertion (no `window.prompt`), and a
 * collapsible metadata panel for editing title, category, tags, and summary safely.
 */

import { useEffect, useImperativeHandle, useMemo, useRef, useState, type ReactNode, type Ref } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import {
  Bold,
  Code,
  FileCode2,
  Heading1,
  Heading2,
  Heading3,
  Image as ImageIcon,
  Italic,
  Link2,
  List,
  ListOrdered,
  Minus,
  Quote,
  Redo2,
  SlidersHorizontal,
  Strikethrough,
  Table,
  Undo2,
} from 'lucide-react';
import { markdownExtensions } from './lib/markdownExtensions';
import { InputDialog } from './components/ActionDialogs';
import {
  frontmatterFields,
  frontmatterScalar,
  frontmatterSummary,
  frontmatterTags,
  replaceBody,
  replaceScalarField,
  replaceSummary,
  replaceTagsField,
  splitSource,
} from './lib/frontmatter';

interface ToolbarAction {
  icon: ReactNode;
  title: string;
  isActive: boolean;
  run: () => void;
  disabled?: boolean;
}

export interface EditorHandle {
  insertMarkdown: (markdown: string) => void;
}

export default function Editor({
  source,
  editable,
  onChange,
  ref,
}: {
  ref?: Ref<EditorHandle>;
  source: string;
  editable: boolean;
  onChange: (nextSource: string) => void;
}) {
  const { frontmatter, body } = useMemo(() => splitSource(source), [source]);
  const fields = useMemo(() => frontmatterFields(frontmatter), [frontmatter]);

  const sourceRef = useRef(source);
  sourceRef.current = source;
  const title = useMemo(() => frontmatterScalar(frontmatter, 'title'), [frontmatter]);
  const category = useMemo(() => frontmatterScalar(frontmatter, 'category'), [frontmatter]);
  const tags = useMemo(() => frontmatterTags(frontmatter), [frontmatter]);
  const summary = useMemo(() => frontmatterSummary(frontmatter), [frontmatter]);
  const [tagsDraft, setTagsDraft] = useState(() => tags.join(', '));
  useEffect(() => {
    setTagsDraft(tags.join(', '));
  }, [tags.join(', ')]);

  const lastWrittenBody = useRef<string | null>(null);
  const [markdownView, setMarkdownView] = useState(false);
  const [metaOpen, setMetaOpen] = useState(false);
  const [dialogMode, setDialogMode] = useState<'link' | 'image' | null>(null);
  const [dialogInitial, setDialogInitial] = useState('');
  const markdownInput = useRef<HTMLTextAreaElement>(null);

  const editor = useEditor({
    editable,
    extensions: markdownExtensions(),
    content: body,
    contentType: 'markdown',
    onUpdate: ({ editor: instance }) => {
      const nextBody = instance.getMarkdown();
      lastWrittenBody.current = nextBody;
      const current = sourceRef.current;
      const currentSplit = splitSource(current);
      const nextSource =
        currentSplit.frontmatter === frontmatter
          ? `${frontmatter}${frontmatter.endsWith('\n') || !frontmatter ? '' : '\n'}${nextBody}`
          : replaceBody(current, nextBody);
      sourceRef.current = nextSource;
      onChange(nextSource);
    },
  });

  useEffect(() => {
    if (!editor) return;
    if (lastWrittenBody.current === body) return;
    if (editor.getMarkdown() === body) return;
    lastWrittenBody.current = body;
    editor.commands.setContent(body, { contentType: 'markdown', emitUpdate: false });
  }, [editor, body]);

  useEffect(() => {
    editor?.setEditable(editable, false);
  }, [editor, editable]);

  useImperativeHandle(
    ref,
    () => ({
      insertMarkdown(markdown: string) {
        if (!editable || !editor) throw new Error('编辑器尚未就绪，请稍后重试。');
        if (!markdownView) {
          editor.chain().focus().insertContent(markdown, { contentType: 'markdown' }).run();
          return;
        }
        const input = markdownInput.current;
        const current = splitSource(sourceRef.current).body;
        const start = input?.selectionStart ?? current.length;
        const end = input?.selectionEnd ?? start;
        const insertion = `\n\n${markdown}\n\n`;
        const next = replaceBody(
          sourceRef.current,
          current.slice(0, start) + insertion + current.slice(end),
        );
        sourceRef.current = next;
        onChange(next);
        requestAnimationFrame(() => {
          if (!input?.isConnected) return;
          input.focus();
          input.setSelectionRange(start + insertion.length, start + insertion.length);
        });
      },
    }),
    [editable, editor, markdownView, onChange],
  );

  if (!editor) {
    return <div className="editor-loading muted">正在加载编辑器…</div>;
  }

  const openLinkDialog = () => {
    const previous = editor.getAttributes('link').href as string | undefined;
    setDialogInitial(previous ?? 'https://');
    setDialogMode('link');
  };

  const openImageDialog = () => {
    setDialogInitial('https://');
    setDialogMode('image');
  };

  const actions: ToolbarAction[] = [
    {
      icon: <Heading1 size={15} />,
      title: '一级标题',
      isActive: editor.isActive('heading', { level: 1 }),
      run: () => editor.chain().focus().toggleHeading({ level: 1 }).run(),
    },
    {
      icon: <Heading2 size={15} />,
      title: '二级标题',
      isActive: editor.isActive('heading', { level: 2 }),
      run: () => editor.chain().focus().toggleHeading({ level: 2 }).run(),
    },
    {
      icon: <Heading3 size={15} />,
      title: '三级标题',
      isActive: editor.isActive('heading', { level: 3 }),
      run: () => editor.chain().focus().toggleHeading({ level: 3 }).run(),
    },
    {
      icon: <Bold size={15} />,
      title: '加粗',
      isActive: editor.isActive('bold'),
      run: () => editor.chain().focus().toggleBold().run(),
    },
    {
      icon: <Italic size={15} />,
      title: '斜体',
      isActive: editor.isActive('italic'),
      run: () => editor.chain().focus().toggleItalic().run(),
    },
    {
      icon: <Strikethrough size={15} />,
      title: '删除线',
      isActive: editor.isActive('strike'),
      run: () => editor.chain().focus().toggleStrike().run(),
    },
    {
      icon: <Code size={15} />,
      title: '行内代码',
      isActive: editor.isActive('code'),
      run: () => editor.chain().focus().toggleCode().run(),
    },
    {
      icon: <FileCode2 size={15} />,
      title: '代码块',
      isActive: editor.isActive('codeBlock'),
      run: () => editor.chain().focus().toggleCodeBlock().run(),
    },
    {
      icon: <List size={15} />,
      title: '无序列表',
      isActive: editor.isActive('bulletList'),
      run: () => editor.chain().focus().toggleBulletList().run(),
    },
    {
      icon: <ListOrdered size={15} />,
      title: '有序列表',
      isActive: editor.isActive('orderedList'),
      run: () => editor.chain().focus().toggleOrderedList().run(),
    },
    {
      icon: <Quote size={15} />,
      title: '引用',
      isActive: editor.isActive('blockquote'),
      run: () => editor.chain().focus().toggleBlockquote().run(),
    },
    {
      icon: <Minus size={15} />,
      title: '分隔线',
      isActive: editor.isActive('horizontalRule'),
      run: () => editor.chain().focus().setHorizontalRule().run(),
    },
    {
      icon: <Table size={15} />,
      title: '表格',
      isActive: editor.isActive('table'),
      run: () =>
        editor
          .chain()
          .focus()
          .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
          .run(),
    },
    {
      icon: <Link2 size={15} />,
      title: '插入链接',
      isActive: editor.isActive('link'),
      run: openLinkDialog,
    },
    {
      icon: <ImageIcon size={15} />,
      title: '插入远程图片',
      isActive: editor.isActive('image'),
      run: openImageDialog,
    },
    {
      icon: <Undo2 size={15} />,
      title: '撤销',
      isActive: false,
      run: () => editor.chain().focus().undo().run(),
      disabled: !editor.can().undo(),
    },
    {
      icon: <Redo2 size={15} />,
      title: '重做',
      isActive: false,
      run: () => editor.chain().focus().redo().run(),
      disabled: !editor.can().redo(),
    },
  ];

  const updateScalar = (key: string, value: string) => {
    const nextSource = replaceScalarField(sourceRef.current, key, value);
    sourceRef.current = nextSource;
    onChange(nextSource);
  };

  return (
    <div className="wysiwyg">
      <div className="editor-title-bar">
        <input
          className="editor-inline-title"
          aria-label="文档标题"
          value={title}
          readOnly={!editable}
          placeholder="输入文档标题…"
          onChange={(event) => updateScalar('title', event.target.value)}
        />
        <button
          type="button"
          className={`editor-meta-toggle${metaOpen ? ' active' : ''}`}
          onClick={() => setMetaOpen((open) => !open)}
          aria-expanded={metaOpen}
        >
          <SlidersHorizontal size={14} /> 属性与摘要
        </button>
      </div>

      {metaOpen && (
        <div className="editor-meta-drawer">
          <div className="editor-meta-grid">
            <label className="editor-meta-field">
              <span>分类</span>
              <input
                value={category}
                readOnly={!editable}
                placeholder="例如：技术笔记"
                onChange={(event) => updateScalar('category', event.target.value)}
              />
            </label>
            <label className="editor-meta-field">
              <span>标签（逗号分隔）</span>
              <input
                value={tagsDraft}
                readOnly={!editable}
                placeholder="例如：Rust, Astro, 随笔"
                onChange={(event) => {
                  const raw = event.target.value;
                  setTagsDraft(raw);
                  const nextTags = raw
                    .split(/[,，]/)
                    .map((t) => t.trim())
                    .filter(Boolean);
                  const nextSource = replaceTagsField(sourceRef.current, nextTags);
                  sourceRef.current = nextSource;
                  onChange(nextSource);
                }}
              />
            </label>
          </div>
          <div className="summary-editor">
            <label htmlFor="document-summary">摘要</label>
            <textarea
              id="document-summary"
              rows={2}
              value={summary}
              readOnly={!editable}
              placeholder="填写文章或页面摘要（用于列表卡片与 SEO）"
              onChange={(event) => {
                const nextSource = replaceSummary(sourceRef.current, event.target.value);
                sourceRef.current = nextSource;
                onChange(nextSource);
              }}
            />
          </div>
          {fields.length > 0 && (
            <div className="frontmatter-strip" title="只读元数据（ID、状态与时间戳等自动维护）">
              {fields
                .filter((f) => !['title', 'summary', 'category', 'tags'].includes(f.key))
                .map((field) => (
                  <span key={field.key} className={`fm ${field.key}`}>
                    <span className="fm-key">{field.key}</span>
                    <span className="fm-value">{field.value || '—'}</span>
                  </span>
                ))}
            </div>
          )}
        </div>
      )}

      <div className="toolbar">
        {actions.map((action) => (
          <button
            type="button"
            key={action.title}
            title={action.title}
            aria-label={action.title}
            className={action.isActive ? 'active' : ''}
            disabled={action.disabled ?? false}
            onMouseDown={(event) => event.preventDefault()}
            onClick={action.run}
          >
            {action.icon}
          </button>
        ))}
        <button
          type="button"
          className={markdownView ? 'active' : ''}
          title="查看 / 编辑原始 Markdown"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => setMarkdownView((showing) => !showing)}
        >
          MD
        </button>
      </div>

      {markdownView ? (
        <textarea
          className="markdown-source"
          ref={markdownInput}
          value={body}
          spellCheck={false}
          readOnly={!editable}
          onChange={(event) => {
            const nextSource = replaceBody(sourceRef.current, event.target.value);
            sourceRef.current = nextSource;
            onChange(nextSource);
          }}
        />
      ) : (
        <EditorContent editor={editor} className="editor-content" />
      )}

      <InputDialog
        open={dialogMode !== null}
        title={dialogMode === 'link' ? '插入链接' : '插入远程图片'}
        label={dialogMode === 'link' ? '链接地址' : '图片 URL（本地图片请从右侧「本文资源」上传）'}
        placeholder="https://example.com/..."
        initialValue={dialogInitial}
        confirmLabel="插入"
        onCancel={() => setDialogMode(null)}
        onSubmit={(url) => {
          if (dialogMode === 'link') {
            editor.chain().focus().extendMarkRange('link').setLink({ href: url }).run();
          } else if (dialogMode === 'image') {
            editor.chain().focus().setImage({ src: url }).run();
          }
          setDialogMode(null);
        }}
      />
    </div>
  );
}
