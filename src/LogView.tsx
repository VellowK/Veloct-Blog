import { useCallback, useEffect, useState } from 'react';
import {
  Box,
  Button,
  Chip,
  Divider,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { RefreshCw, Search } from 'lucide-react';
import { Feedback } from './components/Notifications';
import { Card, PageHeader, StateBlock } from './components/ui';
import { api, describeError, type LogPage } from './lib/api';

const LEVEL_META: Record<string, { label: string; color: 'info' | 'warning' | 'error' | 'default' }> = {
  info: { label: '信息', color: 'info' },
  warning: { label: '警告', color: 'warning' },
  error: { label: '错误', color: 'error' },
};

export default function LogView({ enabled }: { enabled: boolean }) {
  const [page, setPage] = useState<LogPage | null>(null);
  const [level, setLevel] = useState<'info' | 'warning' | 'error' | ''>('');
  const [category, setCategory] = useState('');
  const [search, setSearch] = useState('');
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!enabled) return;
    try {
      const result = await api.readLog({
        ...(level ? { level } : {}),
        ...(category ? { category } : {}),
        ...(search.trim() ? { search: search.trim() } : {}),
      });
      setPage(result);
      setError(null);
    } catch (caught) {
      setError(describeError(caught));
    }
  }, [enabled, level, category, search]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!enabled) {
    return <StateBlock tone="empty" title="未打开项目" description="打开一个项目后可以查看它的运行日志。" />;
  }

  return (
    <Box>
      <PageHeader
        title="运行日志"
        description="查看项目运行记录，按等级、类别或关键词定位问题。日志字段已在后端脱敏。"
        actions={
          <>
            {page && (
              <Stack direction="row" spacing={0.75}>
                <Chip size="small" color="info" variant="outlined" label={`${page.info} 信息`} />
                <Chip size="small" color="warning" variant="outlined" label={`${page.warning} 警告`} />
                <Chip size="small" color="error" variant="outlined" label={`${page.error} 错误`} />
              </Stack>
            )}
            <Button size="small" variant="outlined" startIcon={<RefreshCw size={15} />} onClick={() => void load()}>
              刷新
            </Button>
          </>
        }
      />

      <Card title="筛选记录">
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
          <TextField
            select
            label="日志等级"
            value={level}
            onChange={(event) => setLevel(event.target.value as typeof level)}
            sx={{ minWidth: 150, flex: '0 0 160px' }}
          >
            <MenuItem value="">全部等级</MenuItem>
            <MenuItem value="info">信息</MenuItem>
            <MenuItem value="warning">警告</MenuItem>
            <MenuItem value="error">错误</MenuItem>
          </TextField>

          <TextField
            select
            label="日志类别"
            value={category}
            onChange={(event) => setCategory(event.target.value)}
            sx={{ minWidth: 160, flex: '0 0 180px' }}
          >
            <MenuItem value="">全部类别</MenuItem>
            {(page?.categories ?? []).map((name) => (
              <MenuItem key={name} value={name}>
                {name}
              </MenuItem>
            ))}
          </TextField>

          <TextField
            label="搜索消息或字段"
            placeholder="输入关键词…"
            value={search}
            slotProps={{
              input: {
                startAdornment: <Search size={15} style={{ marginRight: 8, opacity: 0.6 }} />,
              },
              htmlInput: { spellCheck: false },
            }}
            onChange={(event) => setSearch(event.target.value)}
          />
        </Stack>
      </Card>

      <Feedback message={error} tone="error" />

      <Card title="运行记录">
        {(page?.entries ?? []).length === 0 ? (
          <StateBlock tone="empty" inline title="没有匹配的日志条目" description="试试其他筛选条件，或刷新后查看最新记录。" />
        ) : (
          <Stack divider={<Divider />} spacing={1}>
            {(page?.entries ?? []).map((entry, index) => {
              const meta = LEVEL_META[entry.level] ?? { label: entry.level, color: 'default' as const };
              return (
                <Stack key={`${entry.timestamp}-${index}`} spacing={0.5} sx={{ py: 0.75 }}>
                  <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: "center", flexWrap: "wrap" }}>
                    <Typography variant="caption" color="text.secondary" sx={{ fontFamily: 'monospace' }}>
                      {entry.timestamp}
                    </Typography>
                    <Chip size="small" color={meta.color} label={meta.label} sx={{ height: 20, fontSize: '0.7rem' }} />
                    <Chip size="small" variant="outlined" label={entry.category_label} sx={{ height: 20, fontSize: '0.7rem' }} />
                    <Typography variant="body2" sx={{ wordBreak: 'break-word' }}>
                      {entry.message}
                    </Typography>
                  </Stack>
                  {Object.keys(entry.fields).length > 0 && (
                    <Stack direction="row" spacing={0.75} useFlexGap sx={{ pl: 0.5, flexWrap: "wrap" }}>
                      {Object.entries(entry.fields).map(([key, value]) => (
                        <Chip
                          key={key}
                          size="small"
                          variant="outlined"
                          label={`${key}=${value}`}
                          sx={{ height: 20, fontFamily: 'monospace', fontSize: '0.7rem' }}
                        />
                      ))}
                    </Stack>
                  )}
                </Stack>
              );
            })}
          </Stack>
        )}
      </Card>
    </Box>
  );
}
