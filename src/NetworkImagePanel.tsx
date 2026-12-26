import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  FormControlLabel,
  Link,
  Paper,
  Stack,
  Switch,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import { ExternalLink, RefreshCw, Search } from 'lucide-react';
import { Feedback } from './components/Notifications';
import { Card, PageHeader, StateBlock } from './components/ui';
import {
  api,
  describeError,
  type ImageResultView,
  type ImageSearchView,
  type ImageSourceName,
  type NetworkImageChoiceResultView,
  type NetworkImageSourceView,
  type NetworkImageTopicView,
} from './lib/api';
import {
  attributionNotice,
  attributionToggle,
  browseAction,
  browseIntent,
  choiceNotice,
  hasKey,
  insertReadiness,
  moreLabel,
  pageSizeFor,
  refusedSummary,
  resultMeta,
  resultsEmptyText,
  resultsHeading,
  searchReadiness,
  sourceOptions,
  suggestedAlt,
  topicLabel,
  topicsReadiness,
  validateKeyInput,
} from './lib/networkImageForm';

interface Props {
  enabled: boolean;
  mode?: 'manage' | 'settings';
  onOpenSettings?: () => void;
  onInsertMarkdown?: (markdown: string) => void;
}

export default function NetworkImagePanel({ enabled, mode = 'manage', onInsertMarkdown }: Props) {
  const [sources, setSources] = useState<NetworkImageSourceView[]>([]);
  const [active, setActive] = useState<ImageSourceName>('unsplash');
  const [query, setQuery] = useState('');
  const [pageSize, setPageSize] = useState(0);
  const [page, setPage] = useState(1);
  const [found, setFound] = useState<ImageSearchView | null>(null);
  const [topics, setTopics] = useState<NetworkImageTopicView[]>([]);
  const [selectedTopic, setSelectedTopic] = useState<string | null>(null);
  const [topicTitle, setTopicTitle] = useState('');

  const [keyInput, setKeyInput] = useState('');
  const [alt, setAlt] = useState('');
  const [includeAttribution, setIncludeAttribution] = useState(true);
  const [lastChoice, setLastChoice] = useState<NetworkImageChoiceResultView | null>(null);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const reload = useCallback(async () => {
    if (!enabled) return;
    try {
      setSources(await api.networkImageSources());
    } catch (caught) {
      setError(describeError(caught));
    }
  }, [enabled]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const options = useMemo(() => sourceOptions(sources), [sources]);
  const current = options.offered.find((entry) => entry.source === active) ?? options.offered[0];
  const refusal = useMemo(() => refusedSummary(options.refused), [options.refused]);

  useEffect(() => {
    setPageSize(current ? current.default_per_page : 0);
    setFound(null);
    setPage(1);
    setTopics([]);
    setSelectedTopic(null);
    setTopicTitle('');
  }, [current?.source, current?.default_per_page]);

  const run = useCallback(async (action: () => Promise<void>, done: string | null) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await action();
      if (done) setNotice(done);
    } catch (caught) {
      setError(describeError(caught));
    } finally {
      setBusy(false);
    }
  }, []);

  const saveKey = () =>
    run(async () => {
      if (!current) return;
      const problem = validateKeyInput(keyInput);
      if (problem) throw new Error(problem);
      await api.saveImageSourceKey(current.source, keyInput.trim());
      setKeyInput('');
      setSources(await api.networkImageSources());
    }, '密钥已保存到操作系统凭据库，出于安全考虑保存后不再回显。');

  const deleteKey = () =>
    run(async () => {
      if (!current) return;
      await api.deleteImageSourceKey(current.source);
      setKeyInput('');
      setSources(await api.networkImageSources());
    }, '密钥已从操作系统凭据库移除。');

  const readiness = searchReadiness({ source: current, query, busy });
  const topicReadiness = topicsReadiness({ source: current, busy });

  const search = useCallback(
    (nextPage: number) =>
      run(async () => {
        if (!current) return;
        const intent = browseIntent({
          topic: selectedTopic,
          query,
          page: nextPage,
          perPage: pageSizeFor(current, pageSize),
        });
        if (intent.mode === 'idle') throw new Error(intent.reason);

        const result =
          intent.mode === 'topic'
            ? await api.browseNetworkTopicPhotos({
                source: current.source,
                topic: intent.topic,
                page: intent.page,
                perPage: intent.perPage,
              })
            : await api.searchNetworkImages({
                source: current.source,
                query: intent.query,
                page: intent.page,
                perPage: intent.perPage,
              });
        setFound((previous) =>
          nextPage > 1 && previous && previous.source === result.source && previous.query === result.query
            ? { ...result, results: [...previous.results, ...result.results] }
            : result,
        );
        setPage(nextPage);
      }, null),
    [current, pageSize, query, run, selectedTopic],
  );

  const openTopic = useCallback(
    async (topic: NetworkImageTopicView) => {
      setSelectedTopic(topic.id);
      setQuery('');
      await run(async () => {
        if (!current) return;
        const result = await api.browseNetworkTopicPhotos({
          source: current.source,
          topic: topic.id,
          page: 1,
          perPage: pageSizeFor(current, pageSize),
        });
        setFound(result);
        setTopicTitle(topic.title);
        setPage(1);
      }, null);
    },
    [current, pageSize, run],
  );

  const loadTopics = () =>
    run(async () => {
      if (!current) return;
      const listed = await api.networkImageTopics(current.source);
      setTopics(listed);
    }, null);

  const searchAction = browseAction({
    source: current,
    query,
    topic: selectedTopic,
    perPage: current ? pageSizeFor(current, pageSize) : 0,
    busy,
  });

  const choose = (result: ImageResultView) =>
    run(async () => {
      if (!current) return;
      const chosen = await api.chooseNetworkImage({
        source: current.source,
        result,
        alt: alt.trim() === '' ? undefined : alt.trim(),
        includeAttribution,
      });
      setLastChoice(chosen);
      if (onInsertMarkdown) onInsertMarkdown(chosen.markdown);
      setNotice(choiceNotice(chosen).text);
    }, null);

  const insertState = insertReadiness({ markdown: lastChoice?.markdown ?? '', busy });
  const credit = current ? attributionNotice(current) : null;
  const toggle = found ? attributionToggle(found) : null;

  if (!enabled) {
    return <StateBlock tone="empty" title="未打开项目" description="打开一个项目后可以浏览网络图片。" />;
  }

  return (
    <Box>
      <PageHeader
        level={mode === 'settings' ? 2 : 1}
        title={mode === 'settings' ? '网络图片设置与浏览' : '网络图片浏览'}
        description="寻找适合内容的图片。仅插入远程地址，不下载文件，也不加入本地附件池。"
        actions={
          <Button size="small" variant="outlined" startIcon={<RefreshCw size={15} />} onClick={() => void reload()} disabled={busy}>
            刷新来源
          </Button>
        }
      />

      <Feedback message={error} tone="error" />
      <Feedback message={notice} tone="success" />

      {refusal && (
        <Alert severity="warning" sx={{ mb: 2 }}>
          {refusal}
        </Alert>
      )}

      <Card title="图片来源" description="选择图片服务，并在需要时配置访问密钥。">
        <Stack spacing={2}>
          {options.offered.length === 0 ? (
            <Typography variant="body2" color="text.secondary">
              当前构建没有可用的图片来源。
            </Typography>
          ) : (
            <Box>
              <ToggleButtonGroup
                exclusive
                size="small"
                value={current?.source ?? ''}
                onChange={(_, next) => {
                  if (next) setActive(next);
                }}
              >
                {options.offered.map((entry) => (
                  <ToggleButton key={entry.source} value={entry.source} title={entry.attribution_rule}>
                    {entry.label}
                    {hasKey(entry) ? '' : '（未配置密钥）'}
                  </ToggleButton>
                ))}
              </ToggleButtonGroup>
            </Box>
          )}

          {current && (
            <>
              <Typography variant="caption" color="text.secondary">
                {current.notice}
              </Typography>
              {credit && (
                <Alert severity={credit.required ? 'warning' : 'info'}>{credit.text}</Alert>
              )}

              {current.needs_key && (
                <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} sx={{ alignItems: { xs: 'stretch', sm: 'flex-start' } }}>
                  <TextField
                    type="password"
                    label={`${current.label} 访问密钥${current.has_key ? '（已保存，可覆盖）' : ''}`}
                    placeholder={current.has_key ? '已保存；留空不会改动' : '粘贴 API Key'}
                    value={keyInput}
                    autoComplete="off"
                    slotProps={{ htmlInput: { spellCheck: false } }}
                    onChange={(event) => setKeyInput(event.target.value)}
                  />
                  <Button
                    variant="contained"
                    onClick={() => void saveKey()}
                    disabled={busy || keyInput.trim() === ''}
                    sx={{ flexShrink: 0 }}
                  >
                    保存密钥
                  </Button>
                  <Button
                    variant="outlined"
                    color="error"
                    onClick={() => void deleteKey()}
                    disabled={busy || !current.has_key}
                    sx={{ flexShrink: 0 }}
                  >
                    删除密钥
                  </Button>
                </Stack>
              )}
            </>
          )}
        </Stack>
      </Card>

      <Card title="搜索图片" description="按关键词寻找图片，插入前可调整替代文字与署名。">
        <Stack spacing={1.5}>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} sx={{ alignItems: { xs: 'stretch', sm: 'flex-start' } }}>
            <TextField
              label="关键词"
              placeholder="例如：咖啡 桌面"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setFound(null);
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && readiness.ready) void search(1);
              }}
              slotProps={{ htmlInput: { spellCheck: false } }}
            />
            {current && (
              <TextField
                type="number"
                label={`每页（上限 ${current.max_per_page}）`}
                slotProps={{ htmlInput: { min: 1, max: current.max_per_page } }}
                value={pageSize}
                onChange={(event) => setPageSize(Number(event.target.value))}
                sx={{ width: { xs: '100%', sm: 160 }, flexShrink: 0 }}
              />
            )}
            <Button
              variant="contained"
              startIcon={<Search size={15} />}
              onClick={() => void search(1)}
              disabled={!searchAction.ready}
              title={searchAction.reason ?? searchAction.label}
              sx={{ flexShrink: 0 }}
            >
              {searchAction.label}
            </Button>
          </Stack>
          {searchAction.reason && (
            <Typography variant="caption" color="text.secondary">
              {searchAction.reason}
            </Typography>
          )}
        </Stack>
      </Card>

      <Card title="主题浏览" description="浏览来源维护的主题；关键词搜索优先于已选主题。">
        <Stack spacing={1.5}>
          <Stack direction="row" spacing={1}>
            <Button
              size="small"
              variant="outlined"
              onClick={() => void loadTopics()}
              disabled={!topicReadiness.ready}
              title={topicReadiness.reason ?? '读取主题'}
            >
              {topics.length > 0 ? '刷新主题' : '读取主题'}
            </Button>
            {selectedTopic && (
              <Button
                size="small"
                variant="text"
                onClick={() => {
                  setSelectedTopic(null);
                  setTopicTitle('');
                  setFound(null);
                }}
                disabled={busy}
              >
                取消选择主题
              </Button>
            )}
          </Stack>
          {topicReadiness.reason && (
            <Typography variant="caption" color="text.secondary">
              {topicReadiness.reason}
            </Typography>
          )}
          {topics.length > 0 ? (
            <Stack direction="row" spacing={0.75} useFlexGap sx={{ flexWrap: "wrap" }}>
              {topics.map((topic) => (
                <Chip
                  key={topic.id}
                  label={topicLabel(topic)}
                  color={topic.id === selectedTopic ? 'primary' : 'default'}
                  variant={topic.id === selectedTopic ? 'filled' : 'outlined'}
                  disabled={busy}
                  title={topic.description ?? topic.slug}
                  onClick={() => void openTopic(topic)}
                />
              ))}
            </Stack>
          ) : (
            <Typography variant="body2" color="text.secondary">
              主题由 Unsplash 维护。读取后选择主题即可浏览照片；关键词框有内容时优先按关键词搜索。
            </Typography>
          )}
        </Stack>
      </Card>

      {found && (
        <Card title={resultsHeading(found, { topic: selectedTopic, topicTitle, query })}>
          <Stack spacing={2}>
            {found.results.length === 0 && (
              <StateBlock
                tone="empty"
                title="没有找到图片"
                description={resultsEmptyText({ topic: selectedTopic, query })}
              />
            )}

            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} sx={{ alignItems: { xs: 'stretch', sm: 'center' } }}>
              <TextField
                label="Alt 文本（留空则用来源描述）"
                placeholder={found.results[0] ? suggestedAlt(found.results[0]) : ''}
                value={alt}
                onChange={(event) => setAlt(event.target.value)}
              />
              {toggle?.shown ? (
                <FormControlLabel
                  sx={{ flexShrink: 0 }}
                  control={
                    <Switch
                      checked={includeAttribution}
                      onChange={(event) => setIncludeAttribution(event.target.checked)}
                    />
                  }
                  label={toggle.label}
                />
              ) : (
                <Typography variant="caption" color="text.secondary" sx={{ flexShrink: 0 }}>
                  {toggle?.label}
                </Typography>
              )}
            </Stack>

            <Box
              sx={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))',
                gap: 2,
              }}
            >
              {found.results.map((result) => {
                const usable = result.url.trim() !== '' && /^https?:\/\//i.test(result.url.trim());
                return (
                  <Paper
                    key={`${result.source}:${result.source_id}`}
                    variant="outlined"
                    sx={(theme) => ({
                      borderRadius: 3,
                      overflow: 'hidden',
                      display: 'flex',
                      flexDirection: 'column',
                      bgcolor: theme.md3.surfaceContainerLow,
                    })}
                  >
                    <Box
                      sx={(theme) => ({
                        height: 150,
                        bgcolor: theme.md3.surfaceContainerLowest,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        overflow: 'hidden',
                      })}
                    >
                      {result.thumbnail_url ? (
                        <Box
                          component="img"
                          src={result.thumbnail_url}
                          alt={suggestedAlt(result)}
                          loading="lazy"
                          decoding="async"
                          sx={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                        />
                      ) : (
                        <Typography variant="caption" color="text.secondary">
                          无缩略图
                        </Typography>
                      )}
                    </Box>
                    <Stack spacing={0.75} sx={{ p: 1.5, flex: 1 }}>
                      <Typography variant="caption" color="text.secondary">
                        {resultMeta(result)}
                      </Typography>
                      {result.source_page && (
                        <Link
                          href={result.source_page}
                          target="_blank"
                          rel="noreferrer noopener"
                          variant="caption"
                          sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5 }}
                        >
                          来源页 <ExternalLink size={11} />
                        </Link>
                      )}
                      <Box sx={{ mt: 'auto', pt: 1 }}>
                        <Button
                          size="small"
                          variant="contained"
                          fullWidth
                          onClick={() => void choose(result)}
                          disabled={busy || !usable}
                        >
                          {usable ? '插入这张' : '地址不可用'}
                        </Button>
                      </Box>
                    </Stack>
                  </Paper>
                );
              })}
            </Box>

            {moreLabel(found, page) && (
              <Box sx={{ textAlign: 'center' }}>
                <Button variant="outlined" onClick={() => void search(page + 1)} disabled={busy}>
                  {moreLabel(found, page)}
                </Button>
              </Box>
            )}
          </Stack>
        </Card>
      )}

      {lastChoice && (
        <Card title="最近插入">
          <Stack spacing={1.25}>
            {lastChoice.download_note && <Alert severity="info">{lastChoice.download_note}</Alert>}
            <Paper
              variant="outlined"
              component="pre"
              sx={(theme) => ({
                p: 1.5,
                m: 0,
                borderRadius: 2,
                overflowX: 'auto',
                fontSize: '0.8125rem',
                bgcolor: theme.md3.surfaceContainerLowest,
              })}
            >
              {lastChoice.markdown}
            </Paper>
            {lastChoice.attribution && (
              <Typography variant="caption" color="text.secondary">
                署名：{lastChoice.attribution}
              </Typography>
            )}
            {!insertState.ready && (
              <Typography variant="caption" color="text.secondary">
                {insertState.reason}
              </Typography>
            )}
          </Stack>
        </Card>
      )}
    </Box>
  );
}
