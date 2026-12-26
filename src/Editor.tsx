import { useEffect, useImperativeHandle, useMemo, useRef, useState, type ReactNode, type Ref } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import {
  Box,
  Button,
  Chip,
  Collapse,
  Divider,
  IconButton,
  InputBase,
  Paper,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from '@mui/material';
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
    return (
      <Typography variant="body2" color="text.secondary" sx={{ p: 3 }}>
        正在加载编辑器…
      </Typography>
    );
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
    { icon: <Heading1 size={16} />, title: '一级标题', isActive: editor.isActive('heading', { level: 1 }), run: () => editor.chain().focus().toggleHeading({ level: 1 }).run() },
    { icon: <Heading2 size={16} />, title: '二级标题', isActive: editor.isActive('heading', { level: 2 }), run: () => editor.chain().focus().toggleHeading({ level: 2 }).run() },
    { icon: <Heading3 size={16} />, title: '三级标题', isActive: editor.isActive('heading', { level: 3 }), run: () => editor.chain().focus().toggleHeading({ level: 3 }).run() },
    { icon: <Bold size={16} />, title: '加粗', isActive: editor.isActive('bold'), run: () => editor.chain().focus().toggleBold().run() },
    { icon: <Italic size={16} />, title: '斜体', isActive: editor.isActive('italic'), run: () => editor.chain().focus().toggleItalic().run() },
    { icon: <Strikethrough size={16} />, title: '删除线', isActive: editor.isActive('strike'), run: () => editor.chain().focus().toggleStrike().run() },
    { icon: <Code size={16} />, title: '行内代码', isActive: editor.isActive('code'), run: () => editor.chain().focus().toggleCode().run() },
    { icon: <FileCode2 size={16} />, title: '代码块', isActive: editor.isActive('codeBlock'), run: () => editor.chain().focus().toggleCodeBlock().run() },
    { icon: <List size={16} />, title: '无序列表', isActive: editor.isActive('bulletList'), run: () => editor.chain().focus().toggleBulletList().run() },
    { icon: <ListOrdered size={16} />, title: '有序列表', isActive: editor.isActive('orderedList'), run: () => editor.chain().focus().toggleOrderedList().run() },
    { icon: <Quote size={16} />, title: '引用', isActive: editor.isActive('blockquote'), run: () => editor.chain().focus().toggleBlockquote().run() },
    { icon: <Minus size={16} />, title: '分隔线', isActive: editor.isActive('horizontalRule'), run: () => editor.chain().focus().setHorizontalRule().run() },
    { icon: <Table size={16} />, title: '表格', isActive: editor.isActive('table'), run: () => editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run() },
    { icon: <Link2 size={16} />, title: '插入链接', isActive: editor.isActive('link'), run: openLinkDialog },
    { icon: <ImageIcon size={16} />, title: '插入远程图片', isActive: editor.isActive('image'), run: openImageDialog },
    { icon: <Undo2 size={16} />, title: '撤销', isActive: false, run: () => editor.chain().focus().undo().run(), disabled: !editor.can().undo() },
    { icon: <Redo2 size={16} />, title: '重做', isActive: false, run: () => editor.chain().focus().redo().run(), disabled: !editor.can().redo() },
  ];

  const updateScalar = (key: string, value: string) => {
    const nextSource = replaceScalarField(sourceRef.current, key, value);
    sourceRef.current = nextSource;
    onChange(nextSource);
  };

  return (
    <Paper
      variant="outlined"
      sx={(theme) => ({
        flex: 1,
        minHeight: 0,
        display: 'flex',
        flexDirection: 'column',
        borderRadius: 4,
        overflow: 'hidden',
        bgcolor: theme.md3.surfaceContainer,
      })}
    >
      {/* Title Row */}
      <Stack
        direction="row"
        spacing={1.5}
        sx={{ px: 2.5, py: 1.5, borderBottom: 1, borderColor: 'divider', alignItems: "center" }}
      >
        <InputBase
          fullWidth
          inputProps={{ 'aria-label': '文档标题', readOnly: !editable }}
          value={title}
          placeholder="输入文档标题…"
          onChange={(event) => updateScalar('title', event.target.value)}
          sx={{
            fontSize: '1.35rem',
            fontWeight: 700,
            letterSpacing: '-0.02em',
            color: 'text.primary',
          }}
        />
        <Button
          size="small"
          variant={metaOpen ? 'contained' : 'outlined'}
          color={metaOpen ? 'secondary' : 'inherit'}
          startIcon={<SlidersHorizontal size={15} />}
          onClick={() => setMetaOpen((open) => !open)}
          aria-expanded={metaOpen}
          sx={{ flexShrink: 0 }}
        >
          属性与摘要
        </Button>
      </Stack>

      {/* Collapsible Metadata Drawer */}
      <Collapse in={metaOpen}>
        <Box
          sx={(theme) => ({
            px: 2.5,
            py: 2,
            borderBottom: `1px solid ${theme.md3.outlineVariant}`,
            bgcolor: theme.md3.surfaceContainerLow,
          })}
        >
          <Stack spacing={1.5}>
            <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5}>
              <TextField
                label="分类"
                value={category}
                slotProps={{ input: { readOnly: !editable } }}
                placeholder="例如：技术笔记"
                onChange={(event) => updateScalar('category', event.target.value)}
              />
              <TextField
                label="标签（逗号分隔）"
                value={tagsDraft}
                slotProps={{ input: { readOnly: !editable } }}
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
            </Stack>
            <TextField
              id="document-summary"
              label="摘要"
              multiline
              minRows={2}
              value={summary}
              slotProps={{ input: { readOnly: !editable } }}
              placeholder="填写文章或页面摘要（用于列表卡片与 SEO）"
              onChange={(event) => {
                const nextSource = replaceSummary(sourceRef.current, event.target.value);
                sourceRef.current = nextSource;
                onChange(nextSource);
              }}
            />
            {fields.length > 0 && (
              <Stack direction="row" spacing={0.75} useFlexGap title="只读元数据（ID、状态与时间戳等自动维护）" sx={{ flexWrap: "wrap" }}>
                {fields
                  .filter((f) => !['title', 'summary', 'category', 'tags'].includes(f.key))
                  .map((field) => (
                    <Chip
                      key={field.key}
                      size="small"
                      variant="outlined"
                      label={`${field.key}: ${field.value || '—'}`}
                      sx={{ fontFamily: 'monospace', fontSize: '0.72rem' }}
                    />
                  ))}
              </Stack>
            )}
          </Stack>
        </Box>
      </Collapse>

      {/* MD3 Toolbar */}
      <Stack
        direction="row"
        spacing={1}
        useFlexGap
        sx={[{ alignItems: "center", justifyContent: "space-between", flexWrap: "wrap" }, (theme) => ({
          px: 1.5,
          py: 0.75,
          borderBottom: `1px solid ${theme.md3.outlineVariant}`,
          bgcolor: theme.md3.surfaceContainerLow,
        })]}
      >
        <Stack direction="row" spacing={0.25} useFlexGap sx={{ alignItems: "center", flexWrap: "wrap" }}>
          {actions.map((action) => (
            <Tooltip key={action.title} title={action.title}>
              <span>
                <IconButton
                  size="small"
                  aria-label={action.title}
                  disabled={markdownView || (action.disabled ?? false)}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={action.run}
                  sx={(theme) => ({
                    borderRadius: 2,
                    bgcolor: action.isActive ? theme.md3.secondaryContainer : 'transparent',
                    color: action.isActive ? theme.md3.onSecondaryContainer : theme.md3.onSurfaceVariant,
                  })}
                >
                  {action.icon}
                </IconButton>
              </span>
            </Tooltip>
          ))}
        </Stack>

        <ToggleButtonGroup
          exclusive
          size="small"
          value={markdownView ? 'md' : 'wysiwyg'}
          onChange={(_, next) => {
            if (next) setMarkdownView(next === 'md');
          }}
          aria-label="编辑模式"
        >
          <ToggleButton value="wysiwyg" onMouseDown={(event) => event.preventDefault()}>
            可视化
          </ToggleButton>
          <ToggleButton value="md" onMouseDown={(event) => event.preventDefault()}>
            MD 源码
          </ToggleButton>
        </ToggleButtonGroup>
      </Stack>

      <Divider sx={{ display: 'none' }} />

      {/* Editor Surface */}
      {markdownView ? (
        <Box
          component="textarea"
          ref={markdownInput}
          value={body}
          spellCheck={false}
          readOnly={!editable}
          onChange={(event) => {
            const nextSource = replaceBody(sourceRef.current, event.target.value);
            sourceRef.current = nextSource;
            onChange(nextSource);
          }}
          sx={(theme) => ({
            flex: 1,
            width: '100%',
            minHeight: 0,
            resize: 'none',
            border: 0,
            outline: 'none',
            p: 2.5,
            fontFamily: '"JetBrains Mono", ui-monospace, "Cascadia Mono", Consolas, monospace',
            fontSize: '0.875rem',
            lineHeight: 1.65,
            bgcolor: theme.md3.surfaceContainerLowest,
            color: theme.md3.onSurface,
          })}
        />
      ) : (
        <Box
          sx={(theme) => ({
            flex: 1,
            minHeight: 0,
            overflowY: 'auto',
            p: 3,
            bgcolor: theme.md3.surfaceContainerLowest,
            '& .ProseMirror': {
              outline: 'none',
              minHeight: '100%',
              maxWidth: 820,
              mx: 'auto',
              fontSize: '0.96875rem',
              lineHeight: 1.75,
              color: theme.md3.onSurface,
            },
            '& .ProseMirror h1': { fontSize: '1.75rem', fontWeight: 700, mt: 2.5, mb: 1.25 },
            '& .ProseMirror h2': { fontSize: '1.375rem', fontWeight: 700, mt: 2.25, mb: 1 },
            '& .ProseMirror h3': { fontSize: '1.125rem', fontWeight: 600, mt: 1.75, mb: 0.75 },
            '& .ProseMirror p': { my: 1.1 },
            '& .ProseMirror a': { color: theme.md3.primary, textDecoration: 'underline' },
            '& .ProseMirror blockquote': {
              borderLeft: `3px solid ${theme.md3.primary}`,
              pl: 2,
              ml: 0,
              color: theme.md3.onSurfaceVariant,
            },
            '& .ProseMirror code': {
              bgcolor: theme.md3.surfaceContainerHigh,
              px: 0.6,
              py: 0.2,
              borderRadius: '5px',
              fontSize: '0.86em',
            },
            '& .ProseMirror pre': {
              bgcolor: theme.md3.surfaceContainerLow,
              border: `1px solid ${theme.md3.outlineVariant}`,
              borderRadius: 2,
              p: 2,
              overflowX: 'auto',
              '& code': { bgcolor: 'transparent', p: 0 },
            },
            '& .ProseMirror img': { maxWidth: '100%', borderRadius: 2, my: 1.5 },
            '& .ProseMirror table': {
              width: '100%',
              borderCollapse: 'collapse',
              my: 1.5,
              '& th, & td': {
                border: `1px solid ${theme.md3.outlineVariant}`,
                p: 1,
                textAlign: 'left',
              },
              '& th': { bgcolor: theme.md3.surfaceContainerLow, fontWeight: 600 },
            },
            '& .ProseMirror hr': {
              border: 0,
              borderTop: `1px solid ${theme.md3.outlineVariant}`,
              my: 2.5,
            },
          })}
        >
          <EditorContent editor={editor} />
        </Box>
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
    </Paper>
  );
}
