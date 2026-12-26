import { useMemo, useState } from 'react';
import {
  Box,
  Button,
  Card as MuiCard,
  CardContent,
  Chip,
  IconButton,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  MenuItem,
  Popover,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import { ChevronDown, ChevronLeft, ChevronRight, FileEdit } from 'lucide-react';
import { Icon, PageHeader, type IconName } from './components/ui';
import type { RibbonEntry } from './lib/api';

export interface DashboardProps {
  documents: RibbonEntry[];
  onSelect: (entry: RibbonEntry) => void;
}

const KIND_LABELS = { article: '文章', page: '页面', knowledge: '知识库' } as const;
const WEEKDAYS = ['一', '二', '三', '四', '五', '六', '日'];
const number = new Intl.NumberFormat('zh-CN');

/** Keep the author's calendar date; never substitute updated_at for a missing creation date. */
function creationDay(entry: RibbonEntry): string | null {
  const value = entry.created_at;
  if (typeof value !== 'string') return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:$|T|\s)/.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1) return null;
  const date = new Date(0);
  date.setFullYear(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return null;
  return `${match[1]}-${match[2]}-${match[3]}`;
}

function updateTime(entry: RibbonEntry): number {
  const timestamp = Date.parse(entry.updated_at);
  return Number.isFinite(timestamp) ? timestamp : 0;
}

function updateLabel(entry: RibbonEntry): string {
  const timestamp = Date.parse(entry.updated_at);
  if (!Number.isFinite(timestamp)) return '更新时间未知';
  return new Intl.DateTimeFormat('zh-CN', { month: 'short', day: 'numeric' }).format(timestamp);
}

function StatCard({
  label,
  value,
  detail,
  icon,
  tone,
}: {
  label: string;
  value: number;
  detail: string;
  icon: IconName;
  tone: 'primary' | 'teal' | 'amber' | 'neutral';
}) {
  return (
    <MuiCard
      aria-label={`${label} ${value}`}
      sx={{
        flex: '1 1 180px',
        minWidth: 0,
      }}
    >
      <CardContent sx={{ p: 2.25, '&:last-child': { pb: 2.25 } }}>
        <Stack direction="row" sx={{ mb: 1.25, alignItems: "center", justifyContent: "space-between" }}>
          <Typography variant="subtitle2" color="text.secondary">
            {label}
          </Typography>
          <Box
            sx={(theme) => ({
              width: 34,
              height: 34,
              borderRadius: '10px',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              bgcolor:
                tone === 'primary'
                  ? theme.md3.primaryContainer
                  : tone === 'teal'
                    ? theme.md3.tertiaryContainer
                    : tone === 'amber'
                      ? theme.md3.warningContainer
                      : theme.md3.secondaryContainer,
              color:
                tone === 'primary'
                  ? theme.md3.onPrimaryContainer
                  : tone === 'teal'
                    ? theme.md3.onTertiaryContainer
                    : tone === 'amber'
                      ? theme.md3.onWarningContainer
                      : theme.md3.onSecondaryContainer,
            })}
          >
            <Icon name={icon} size={17} />
          </Box>
        </Stack>
        <Typography variant="h4" sx={{ fontWeight: 700, mb: 0.5 }}>
          {number.format(value)}
        </Typography>
        <Typography variant="caption" color="text.secondary">
          {detail}
        </Typography>
      </CardContent>
    </MuiCard>
  );
}

export default function Dashboard({ documents, onSelect }: DashboardProps) {
  const [month, setMonth] = useState(() => {
    const today = new Date();
    return { year: today.getFullYear(), index: today.getMonth() };
  });
  const [pickerAnchor, setPickerAnchor] = useState<HTMLElement | null>(null);
  const today = new Date();
  const todayKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;

  const stats = useMemo(() => {
    const kinds = (['article', 'page', 'knowledge'] as const).map((kind) => {
      const entries = documents.filter((entry) => entry.kind === kind);
      return {
        kind,
        total: entries.length,
        published: entries.filter((entry) => entry.wip_state !== 'draft').length,
        publishedWip: entries.filter((entry) => entry.wip_state === 'published_wip').length,
      };
    });
    const articles = documents.filter((entry) => entry.kind === 'article').length;
    const drafts = documents.filter((entry) => entry.wip_state === 'draft');
    const days = new Map<string, number>();
    let missingDates = 0;
    for (const entry of documents) {
      const day = creationDay(entry);
      if (day) days.set(day, (days.get(day) ?? 0) + 1);
      else missingDates += 1;
    }
    return {
      articles,
      kinds,
      drafts: [...drafts].sort((a, b) => updateTime(b) - updateTime(a)),
      days,
      missingDates,
    };
  }, [documents]);

  const monthKey = `${String(month.year).padStart(4, '0')}-${String(month.index + 1).padStart(2, '0')}`;
  const firstDay = new Date(0);
  firstDay.setFullYear(month.year, month.index, 1);
  const lastDay = new Date(0);
  lastDay.setFullYear(month.year, month.index + 1, 0);
  const daysInMonth = lastDay.getDate();
  const offset = (firstDay.getDay() + 6) % 7;
  const cells = Math.ceil((offset + daysInMonth) / 7) * 7;
  const monthCounts = Array.from(
    { length: daysInMonth },
    (_, index) => stats.days.get(`${monthKey}-${String(index + 1).padStart(2, '0')}`) ?? 0,
  );
  const monthlyTotal = monthCounts.reduce((sum, count) => sum + count, 0);
  const activeDays = monthCounts.filter((count) => count > 0).length;
  const hasCreationData = documents.length > stats.missingDates;

  function moveMonth(delta: number) {
    const next = month.year * 12 + month.index + delta;
    const year = Math.floor(next / 12);
    if (year >= 1 && year <= 9999) setMonth({ year, index: ((next % 12) + 12) % 12 });
    setPickerAnchor(null);
  }

  return (
    <Box sx={{ maxWidth: 1200, mx: 'auto' }}>
      <PageHeader
        title="仪表盘"
        description="记录灵感，沉淀知识。这里是你的创作概览。"
        actions={
          <Chip
            variant="outlined"
            label={new Intl.DateTimeFormat('zh-CN', {
              year: 'numeric',
              month: 'long',
              day: 'numeric',
              weekday: 'long',
            }).format(today)}
          />
        }
      />

      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', lg: 'repeat(5, minmax(0, 1fr))' },
          gap: 2,
          mb: 2.5,
        }}
      >
        <StatCard label="文章总数" value={stats.articles} detail="每一篇，都是思考的积累" icon="articles" tone="primary" />
        {stats.kinds.map(({ kind, published, publishedWip }) => (
          <StatCard
            key={kind}
            label={`已发布${KIND_LABELS[kind]}`}
            value={published}
            detail={publishedWip > 0 ? `含 ${publishedWip} 篇已发布初稿` : `已进入${KIND_LABELS[kind]}发布内容`}
            icon={kind === 'article' ? 'deploy' : kind === 'page' ? 'pages' : 'knowledge'}
            tone={kind === 'article' ? 'teal' : kind === 'page' ? 'neutral' : 'amber'}
          />
        ))}
        <StatCard label="草稿" value={stats.drafts.length} detail="尚未发布，等待继续打磨" icon="edit" tone="amber" />
      </Box>

      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', lg: 'minmax(0, 1.35fr) minmax(300px, 0.9fr)' },
          gap: 2.5,
          alignItems: 'start',
        }}
      >
        <MuiCard aria-labelledby="dashboard-activity-title">
          <CardContent sx={{ p: 2.5 }}>
            <Stack direction="row" sx={{ mb: 2, justifyContent: "space-between", alignItems: "flex-start" }}>
              <Box>
                <Typography id="dashboard-activity-title" variant="h6" component="h2">
                  创作热力图
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  从每一次落笔，看见积累的力量
                </Typography>
              </Box>
              <Chip size="small" variant="outlined" label="按创建日期" />
            </Stack>

            <Stack direction="row" sx={{ mb: 2, alignItems: "center", justifyContent: "space-between" }}>
              <Stack direction="row" spacing={0.5} sx={{ alignItems: "center" }}>
                <IconButton
                  size="small"
                  aria-label="上个月"
                  title="上个月"
                  disabled={month.year === 1 && month.index === 0}
                  onClick={() => moveMonth(-1)}
                >
                  <ChevronLeft size={18} />
                </IconButton>
                <Button
                  size="small"
                  variant="outlined"
                  endIcon={<ChevronDown size={15} />}
                  onClick={(event) => setPickerAnchor(event.currentTarget)}
                >
                  {month.year} 年 {month.index + 1} 月
                </Button>
                <Popover
                  open={Boolean(pickerAnchor)}
                  anchorEl={pickerAnchor}
                  onClose={() => setPickerAnchor(null)}
                  anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
                  slotProps={{
                    paper: { sx: { p: 2, borderRadius: 3, width: 240 } },
                  }}
                >
                  <Stack spacing={1.5}>
                    <TextField
                      label="年份"
                      type="number"
                      slotProps={{ htmlInput: { min: 1, max: 9999, 'aria-label': '选择年份' } }}
                      value={month.year}
                      onChange={(event) => {
                        const year = Number(event.target.value);
                        if (Number.isInteger(year) && year >= 1 && year <= 9999) {
                          setMonth((current) => ({ ...current, year }));
                        }
                      }}
                    />
                    <TextField
                      select
                      label="月份"
                      value={month.index}
                      onChange={(event) => {
                        setMonth((current) => ({ ...current, index: Number(event.target.value) }));
                        setPickerAnchor(null);
                      }}
                    >
                      {Array.from({ length: 12 }, (_, index) => (
                        <MenuItem key={index} value={index}>
                          {index + 1} 月
                        </MenuItem>
                      ))}
                    </TextField>
                    <Button size="small" variant="contained" onClick={() => setPickerAnchor(null)}>
                      完成
                    </Button>
                  </Stack>
                </Popover>
                <IconButton
                  size="small"
                  aria-label="下个月"
                  title="下个月"
                  disabled={month.year === 9999 && month.index === 11}
                  onClick={() => moveMonth(1)}
                >
                  <ChevronRight size={18} />
                </IconButton>
              </Stack>

              <Button
                size="small"
                variant="text"
                onClick={() => {
                  setMonth({ year: today.getFullYear(), index: today.getMonth() });
                  setPickerAnchor(null);
                }}
              >
                回到本月
              </Button>
            </Stack>

            <Box
              aria-label={`${month.year} 年 ${month.index + 1} 月创作记录`}
              sx={{
                display: 'grid',
                gridTemplateColumns: 'repeat(7, minmax(0, 1fr))',
                gap: 0.75,
              }}
            >
              {WEEKDAYS.map((day) => (
                <Typography
                  key={day}
                  variant="caption"
                  color="text.secondary"
                  sx={{ textAlign: 'center', fontWeight: 600, pb: 0.5 }}
                >
                  {day}
                </Typography>
              ))}
              {Array.from({ length: cells }, (_, index) => {
                const day = index - offset + 1;
                if (day < 1 || day > daysInMonth) {
                  return <Box key={`blank-${index}`} aria-hidden="true" />;
                }
                const key = `${monthKey}-${String(day).padStart(2, '0')}`;
                const count = stats.days.get(key) ?? 0;
                const level = Math.min(count, 4);
                const isToday = key === todayKey;
                const tooltip = `${month.year} 年 ${month.index + 1} 月 ${day} 日 · ${
                  hasCreationData || documents.length === 0 ? `创建 ${count} 篇内容` : '暂无创建日期数据'
                }`;
                return (
                  <Tooltip key={key} title={tooltip} arrow placement="top">
                    <Box
                      tabIndex={0}
                      aria-label={tooltip}
                      sx={(theme) => {
                        const alphas = [0, 0.22, 0.42, 0.68, 0.92];
                        return {
                          borderRadius: 2,
                          minHeight: 48,
                          p: 0.75,
                          display: 'flex',
                          flexDirection: 'column',
                          justifyContent: 'space-between',
                          bgcolor:
                            level === 0
                              ? theme.md3.surfaceContainerLow
                              : theme.palette.mode === 'dark'
                                ? `rgba(224, 146, 119, ${alphas[level]})`
                                : `rgba(181, 94, 66, ${alphas[level]})`,
                          color: level >= 3 ? theme.md3.onPrimary : theme.md3.onSurface,
                          border: isToday
                            ? `2px solid ${theme.md3.primary}`
                            : `1px solid ${theme.md3.outlineVariant}`,
                          transition: 'transform 120ms ease',
                          '&:hover': { transform: 'translateY(-1px)' },
                        };
                      }}
                    >
                      <Typography variant="caption" sx={{ fontWeight: isToday ? 700 : 500, lineHeight: 1 }}>
                        {day}
                      </Typography>
                      {count > 0 && (
                        <Typography variant="caption" sx={{ fontSize: '0.68rem', fontWeight: 600, lineHeight: 1 }}>
                          {count} 篇
                        </Typography>
                      )}
                    </Box>
                  </Tooltip>
                );
              })}
            </Box>

            <Stack
              direction="row"
              sx={{ mt: 2, pt: 1.5, borderTop: 1, borderColor: 'divider', justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 1 }}
            >
              <Typography variant="body2" color="text.secondary">
                {hasCreationData || documents.length === 0 ? (
                  <>
                    本月新建 <strong>{monthlyTotal}</strong> 篇 · 活跃 <strong>{activeDays}</strong> 天
                  </>
                ) : (
                  '暂无可用的创建日期'
                )}
              </Typography>
              <Stack direction="row" spacing={0.5} aria-label="热度从少到多" sx={{ alignItems: "center" }}>
                <Typography variant="caption" color="text.secondary">
                  少
                </Typography>
                {[0, 1, 2, 3, 4].map((level) => (
                  <Box
                    key={level}
                    sx={(theme) => {
                      const alphas = [0, 0.22, 0.42, 0.68, 0.92];
                      return {
                        width: 12,
                        height: 12,
                        borderRadius: '3px',
                        bgcolor:
                          level === 0
                            ? theme.md3.surfaceContainerLow
                            : theme.palette.mode === 'dark'
                              ? `rgba(224, 146, 119, ${alphas[level]})`
                              : `rgba(181, 94, 66, ${alphas[level]})`,
                        border: `1px solid ${theme.md3.outlineVariant}`,
                      };
                    }}
                  />
                ))}
                <Typography variant="caption" color="text.secondary">
                  多
                </Typography>
              </Stack>
            </Stack>

            {(documents.length === 0 || stats.missingDates > 0 || monthlyTotal === 0) && (
              <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>
                {documents.length === 0
                  ? '还没有内容。写下第一篇文章，让创作日历亮起来。'
                  : stats.missingDates > 0
                    ? `${stats.missingDates} 篇内容缺少有效创建日期，未计入热力图。`
                    : '这个月还没有新建内容，已有内容的编辑不会计入创作日历。'}
              </Typography>
            )}
          </CardContent>
        </MuiCard>

        <MuiCard aria-labelledby="dashboard-drafts-title">
          <CardContent sx={{ p: 2.5 }}>
            <Stack direction="row" sx={{ mb: 1.5, justifyContent: "space-between", alignItems: "flex-start" }}>
              <Box>
                <Typography id="dashboard-drafts-title" variant="h6" component="h2">
                  草稿箱
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  把未完成的灵感，继续写下去
                </Typography>
              </Box>
              <Chip size="small" color="primary" label={stats.drafts.length} />
            </Stack>

            {stats.drafts.length > 0 ? (
              <List disablePadding sx={{ display: 'flex', flexDirection: 'column', gap: 0.5 }}>
                {stats.drafts.slice(0, 6).map((entry) => (
                  <ListItemButton
                    key={`${entry.kind}:${entry.id}`}
                    onClick={() => onSelect(entry)}
                    aria-label={`编辑草稿：${entry.title || '未命名内容'}`}
                    sx={{ borderRadius: 3, px: 1.5 }}
                  >
                    <ListItemIcon sx={{ minWidth: 32, color: 'text.secondary' }}>
                      <Icon
                        name={entry.kind === 'article' ? 'articles' : entry.kind === 'page' ? 'pages' : 'knowledge'}
                        size={17}
                      />
                    </ListItemIcon>
                    <ListItemText
                      primary={entry.title || '未命名内容'}
                      secondary={`${KIND_LABELS[entry.kind]} · ${entry.category || '未分类'}`} slotProps={{ primary: { noWrap: true, variant: 'body2', sx: { fontWeight: 500 } }, secondary: { noWrap: true, variant: 'caption' } }}
                    />
                    <Typography variant="caption" color="text.secondary" sx={{ ml: 1, flexShrink: 0 }}>
                      {updateLabel(entry)}
                    </Typography>
                  </ListItemButton>
                ))}
              </List>
            ) : (
              <Stack spacing={1} sx={{ py: 5, textAlign: 'center', alignItems: "center" }}>
                <FileEdit size={28} strokeWidth={1.5} style={{ opacity: 0.5 }} />
                <Typography variant="subtitle2">
                  {documents.length === 0 ? '灵感，从这里开始' : '草稿箱清空了'}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {documents.length === 0
                    ? '新建内容后，尚未发布的草稿会出现在这里。'
                    : '所有内容都已发布。下一次灵感，值得被记录。'}
                </Typography>
              </Stack>
            )}

            <Typography
              variant="caption"
              color="text.secondary"
              sx={{ display: 'block', mt: 2, pt: 1.5, borderTop: 1, borderColor: 'divider' }}
            >
              {stats.drafts.length > 6
                ? `展示最近更新的 6 篇，共 ${stats.drafts.length} 篇草稿`
                : stats.drafts.length > 0
                  ? '按最近更新时间排列 · 点击继续编辑'
                  : '每一点积累，都有意义'}
            </Typography>
          </CardContent>
        </MuiCard>
      </Box>
    </Box>
  );
}
