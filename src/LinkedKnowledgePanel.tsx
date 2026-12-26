import { useEffect, useState } from 'react';
import {
  Box,
  Button,
  Chip,
  Divider,
  Link,
  MenuItem,
  Paper,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { ExternalLink, Link2, RefreshCw } from 'lucide-react';
import { Feedback } from './components/Notifications';
import { ConfirmDialog } from './components/ActionDialogs';
import { Card } from './components/ui';
import {
  api,
  type LinkedKnowledge,
  type LinkedKnowledgeView,
  type KnowledgeOutlineNode,
  type KnowledgeProvider,
} from './lib/api';

const label = (provider: KnowledgeProvider) => (provider === 'yuque' ? '语雀' : '飞书');
const message = (e: unknown) => (e && typeof e === 'object' && 'message' in e ? String(e.message) : String(e));

function Outline({ nodes, open }: { nodes: KnowledgeOutlineNode[]; open: (id: string) => void }) {
  return (
    <Box component="ul" sx={{ m: 0, pl: 2.5, display: 'flex', flexDirection: 'column', gap: 0.5 }}>
      {nodes.map((node) => (
        <Box component="li" key={node.id} sx={{ listStyle: 'disc' }}>
          {node.url ? (
            <Link
              component="button"
              type="button"
              variant="body2"
              underline="hover"
              onClick={() => open(node.id)}
              sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5, textAlign: 'left' }}
            >
              <span>{node.title || '未命名'}</span>
              <ExternalLink size={12} />
            </Link>
          ) : (
            <Typography variant="body2" color="text.secondary">
              {node.title || '分组'}
            </Typography>
          )}
          {node.children.length > 0 && <Outline nodes={node.children} open={open} />}
        </Box>
      ))}
    </Box>
  );
}

export default function LinkedKnowledgePanel({ enabled }: { enabled: boolean }) {
  const [data, setData] = useState<LinkedKnowledgeView>({ items: [], revision: null });
  const [form, setForm] = useState(false);
  const [editing, setEditing] = useState(false);
  const [provider, setProvider] = useState<KnowledgeProvider>('yuque');
  const [name, setName] = useState('');
  const [source, setSource] = useState('');
  const [token, setToken] = useState('');
  const [appId, setAppId] = useState('');
  const [appSecret, setAppSecret] = useState('');
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [pendingUnlink, setPendingUnlink] = useState<LinkedKnowledge | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    api
      .linkedKnowledge()
      .then((value) => {
        if (active) {
          setData(value);
          setReady(true);
        }
      })
      .catch((e) => {
        if (active) setError(message(e));
      });
    return () => {
      active = false;
    };
  }, [enabled]);

  const clearSecrets = () => {
    setToken('');
    setAppId('');
    setAppSecret('');
  };

  const edit = (item?: LinkedKnowledge) => {
    clearSecrets();
    setError(null);
    setNotice('');
    setEditing(Boolean(item));
    setForm(true);
    setProvider(item?.provider ?? 'yuque');
    setName(item?.name ?? '');
    setSource(item?.source_url ?? '');
  };

  const run = async (operation: () => Promise<LinkedKnowledgeView>, done: string) => {
    setBusy(true);
    setError(null);
    setNotice('');
    try {
      setData(await operation());
      setReady(true);
      setNotice(done);
      setPendingUnlink(null);
      return true;
    } catch (e) {
      setError(message(e));
      return false;
    } finally {
      setBusy(false);
      clearSecrets();
    }
  };

  const open = (id: string, nodeId: string | null = null) => {
    void api.openLinkedKnowledge(id, nodeId).catch((e) => setError(message(e)));
  };

  return (
    <Box component="section" aria-label="链接知识库">
      <Card
        title="链接知识库"
        description="链接语雀或飞书，只同步目录，不复制正文。点击条目会在浏览器打开源文档。"
        actions={
          <>
            <Button
              size="small"
              variant="outlined"
              startIcon={<RefreshCw size={15} />}
              disabled={!enabled || busy}
              onClick={() => void run(() => api.linkedKnowledge(), '列表已重新读取，可重试操作')}
            >
              重新读取列表
            </Button>
            <Button
              size="small"
              variant="contained"
              startIcon={<Link2 size={15} />}
              disabled={!enabled || !ready || busy}
              onClick={() => edit()}
            >
              链接知识库
            </Button>
          </>
        }
      >
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          目录是手动同步的快照；构建发布后，目录标题和源链接会显示在网站「知识库」中。私有文档仍需访问者在源站有权限。
        </Typography>

        <Feedback
          message={error}
          tone="error"
          actions={
            <Button
              size="small"
              variant="outlined"
              disabled={busy || !enabled}
              onClick={() => void run(() => api.linkedKnowledge(), '列表已重新读取，可重试操作')}
            >
              重新读取列表
            </Button>
          }
        />
        <Feedback message={notice} tone="success" />

        {form && (
          <Paper
            variant="outlined"
            component="form"
            sx={(theme) => ({ p: 2.5, mb: 2.5, borderRadius: 3, bgcolor: theme.md3.surfaceContainerLow })}
            onSubmit={(event) => {
              event.preventDefault();
              void run(
                () =>
                  api.linkKnowledge(
                    {
                      name,
                      provider,
                      source_url: source,
                      ...(token ? { token } : {}),
                      ...(appId ? { app_id: appId } : {}),
                      ...(appSecret ? { app_secret: appSecret } : {}),
                    },
                    data.revision,
                  ),
                '已链接并获取最新目录',
              ).then((ok) => {
                if (ok) setForm(false);
              });
            }}
          >
            <Stack spacing={2}>
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
                <TextField
                  select
                  label="平台"
                  value={provider}
                  disabled={busy || editing}
                  onChange={(e) => {
                    setProvider(e.target.value as KnowledgeProvider);
                    clearSecrets();
                  }}
                  sx={{ minWidth: 140, flex: '0 0 160px' }}
                >
                  <MenuItem value="yuque">语雀</MenuItem>
                  <MenuItem value="feishu">飞书</MenuItem>
                </TextField>
                <TextField
                  label="显示名称"
                  value={name}
                  required
                  slotProps={{ htmlInput: { maxLength: 80 } }}
                  disabled={busy}
                  onChange={(e) => setName(e.target.value)}
                />
              </Stack>

              <TextField
                type="url"
                required
                label="知识库链接"
                value={source}
                disabled={busy || editing}
                placeholder={
                  provider === 'yuque'
                    ? 'https://www.yuque.com/团队/知识库'
                    : 'https://租户.feishu.cn/wiki/根节点token'
                }
                onChange={(e) => setSource(e.target.value)}
              />

              {provider === 'yuque' ? (
                <TextField
                  type="password"
                  autoComplete="off"
                  label="语雀个人 Token"
                  value={token}
                  disabled={busy}
                  placeholder={editing ? '留空沿用已保存授权' : '需具备读取知识库目录的权限'}
                  helperText="在语雀个人设置中创建 Token，并确保账号可访问该知识库。填写知识库地址，不是单篇文档地址。"
                  onChange={(e) => setToken(e.target.value)}
                />
              ) : (
                <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
                  <TextField
                    autoComplete="off"
                    label="飞书自建应用 App ID"
                    value={appId}
                    disabled={busy}
                    placeholder={editing ? '与 Secret 一起留空可沿用授权' : 'cli_…'}
                    onChange={(e) => setAppId(e.target.value)}
                  />
                  <TextField
                    type="password"
                    autoComplete="off"
                    label="App Secret"
                    value={appSecret}
                    disabled={busy}
                    helperText="需开通知识库只读权限（wiki:wiki:readonly）并加入目标知识库。"
                    onChange={(e) => setAppSecret(e.target.value)}
                  />
                </Stack>
              )}

              <Typography variant="caption" color="text.secondary">
                授权只保存在系统凭据库，不进入项目文件、网站或备份。同步失败会保留旧目录。
              </Typography>

              <Stack direction="row" spacing={1}>
                <Button type="submit" variant="contained" disabled={busy || !ready}>
                  {busy ? '正在获取目录…' : editing ? '保存并更新目录' : '链接并获取目录'}
                </Button>
                <Button
                  variant="text"
                  disabled={busy}
                  onClick={() => {
                    setForm(false);
                    clearSecrets();
                  }}
                >
                  取消
                </Button>
              </Stack>
            </Stack>
          </Paper>
        )}

        {!data.items.length && !form && (
          <Typography variant="body2" color="text.secondary">
            还没有链接外部知识库；本地知识库仍在上方独立管理。
          </Typography>
        )}

        <Stack spacing={2}>
          {data.items.map((item) => (
            <Paper
              key={item.id}
              variant="outlined"
              sx={(theme) => ({ p: 2, borderRadius: 3, bgcolor: theme.md3.surfaceContainerLow })}
            >
              <Stack
                direction={{ xs: 'column', sm: 'row' }}
                spacing={1.5} sx={{ justifyContent: "space-between", alignItems: { xs: 'flex-start', sm: 'center' } }}
              >
                <Box>
                  <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
                    <Link
                      component="button"
                      type="button"
                      variant="subtitle1"
                      underline="hover"
                      onClick={() => open(item.id)}
                      sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5 }}
                    >
                      <span>{item.name}</span>
                      <ExternalLink size={14} />
                    </Link>
                    <Chip size="small" variant="outlined" label={label(item.provider)} />
                    <Chip
                      size="small"
                      color={item.has_credential ? 'success' : 'warning'}
                      variant="outlined"
                      label={item.has_credential ? '已授权' : '需重新授权'}
                    />
                  </Stack>
                  <Typography variant="caption" color="text.secondary">
                    同步于 {item.synced_at}
                  </Typography>
                </Box>

                <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: "wrap" }}>
                  <Button
                    size="small"
                    variant="outlined"
                    disabled={busy || !item.has_credential}
                    onClick={() => void run(() => api.refreshLinkedKnowledge(item.id, data.revision), '目录已更新')}
                  >
                    更新目录
                  </Button>
                  <Button size="small" variant="outlined" disabled={busy} onClick={() => edit(item)}>
                    名称与授权
                  </Button>
                  <Button
                    size="small"
                    variant="outlined"
                    color="error"
                    disabled={busy}
                    onClick={() => setPendingUnlink(item)}
                  >
                    解除链接
                  </Button>
                </Stack>
              </Stack>

              <Divider sx={{ my: 1.5 }} />

              {item.nodes.length ? (
                <Outline nodes={item.nodes} open={(nodeId) => open(item.id, nodeId)} />
              ) : (
                <Typography variant="body2" color="text.secondary">
                  目录为空；请确认源站内容及应用可见范围，再更新目录。
                </Typography>
              )}
            </Paper>
          ))}
        </Stack>
      </Card>

      <ConfirmDialog
        open={pendingUnlink !== null}
        title="解除知识库链接"
        description={`确定解除「${pendingUnlink?.name ?? ''}」的目录链接吗？源站内容不会被修改。`}
        confirmLabel="确认解除"
        danger
        onCancel={() => setPendingUnlink(null)}
        onConfirm={() => {
          if (pendingUnlink) {
            void run(() => api.unlinkKnowledge(pendingUnlink.id, data.revision), '已解除链接；源站内容未修改');
          }
        }}
      />
    </Box>
  );
}
