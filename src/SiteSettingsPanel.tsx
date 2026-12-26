import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Avatar,
  Box,
  Button,
  Chip,
  Divider,
  FormControlLabel,
  IconButton,
  MenuItem,
  Paper,
  Radio,
  Stack,
  Switch,
  Tab,
  Tabs,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import { ArrowDown, ArrowUp, ChevronDown, Plus, RefreshCw, Trash2, Upload } from 'lucide-react';
import AvatarCropDialog from './AvatarCropDialog';
import { Card, StateBlock } from './components/ui';
import { Feedback } from './components/Notifications';
import {
  api,
  describeError,
  type AliasPolicy,
  type FileRevision,
  type PageTransition,
  type SiteSettings,
} from './lib/api';
import { SOCIAL_PLATFORMS, findSocialPlatform, type SocialPlatform } from '../site/src/lib/social-platforms';

const DEFAULT_SETTINGS: SiteSettings = {
  name: '',
  description: '',
  url: '',
  base: '/',
  language: 'zh-CN',
  author: { name: '', bio: '', avatar: '' },
  social: [],
  hero: { title: '' },
  homepage: { cover: '', githubUsername: '', showBlogHeatmap: true, showGithubHeatmap: true },
  articleDisplayCount: 10,
  archiveDisplayCount: 10,
  categoryDisplayCount: 10,
  tagDisplayCount: 10,
  aliasPolicy: 'redirect',
  pageTransition: 'rise',
  seo: { allow_indexing: true, engines: [] },
  filing: { icp: '', icpUrl: '', police: '', policeUrl: '', moe: '', moeUrl: '' },
};

type Section = 'article' | 'seo' | 'homepage' | 'beautify' | 'filing';

const PAGE_TRANSITIONS: Array<{ value: PageTransition; label: string; description: string }> = [
  { value: 'rise', label: '上浮', description: '新页面从下方轻盈进入，保留方向感。' },
  { value: 'dissolve', label: '溶解', description: '页面平滑淡入淡出，适合安静阅读。' },
  { value: 'none', label: '无动画', description: '立即切换，减少视觉干扰。' },
];

const MAX_AVATAR_SOURCE_BYTES = 12 * 1024 * 1024;

function SocialGlyph({ platform, size = 16 }: { platform: SocialPlatform; size?: number }) {
  if (platform.path) {
    return (
      <svg viewBox="0 0 24 24" width={size} height={size} fill="currentColor" aria-hidden="true">
        <path d={platform.path} />
      </svg>
    );
  }
  return (
    <Box component="span" sx={{ fontSize: size * 0.78, fontWeight: 700, lineHeight: 1 }} aria-hidden="true">
      {platform.label.slice(0, 1)}
    </Box>
  );
}

export default function SiteSettingsPanel({
  enabled,
  mode = 'settings',
  projectPath,
  onlySection,
  onEditHome,
  onDraftChange,
}: {
  enabled: boolean;
  mode?: 'settings' | 'info';
  projectPath?: string | null;
  onlySection?: Section;
  onEditHome?: () => void;
  onDraftChange?: (settings: SiteSettings) => void;
}) {
  const [section, setSection] = useState<Section>('article');
  const activeSection = onlySection ?? section;
  const [settings, setSettings] = useState<SiteSettings>(DEFAULT_SETTINGS);
  const [revision, setRevision] = useState<FileRevision | null>(null);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [cropFile, setCropFile] = useState<File | null>(null);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [croppedPreview, setCroppedPreview] = useState('');
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const coverInputRef = useRef<HTMLInputElement>(null);
  const [coverBusy, setCoverBusy] = useState(false);
  const imageScope = useRef(0);
  useEffect(() => {
    imageScope.current += 1;
    return () => {
      imageScope.current += 1;
    };
  }, [enabled, projectPath]);
  const [githubBusy, setGithubBusy] = useState(false);
  const homepage = settings.homepage ?? DEFAULT_SETTINGS.homepage!;
  const updateHomepage = (patch: Partial<typeof homepage>) =>
    setSettings((current) => ({ ...current, homepage: { ...DEFAULT_SETTINGS.homepage!, ...current.homepage, ...patch } }));

  const chooseCover = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || coverBusy || avatarBusy || saving) return;
    const scope = imageScope.current;
    setError('');
    setStatus('');
    if (!['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(file.type) || file.size > MAX_AVATAR_SOURCE_BYTES) {
      setError('请选择 12 MiB 以内的 PNG、JPEG、WebP 或 GIF 头图。');
      return;
    }
    setCoverBusy(true);
    let bitmap: ImageBitmap | null = null;
    try {
      bitmap = await createImageBitmap(file);
      if (scope !== imageScope.current) return;
      if (bitmap.width * bitmap.height > 40_000_000) throw new Error('头图像素过大，请缩小后再上传。');
      const scale = Math.min(1, 2400 / bitmap.width, 1600 / bitmap.height);
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const context = canvas.getContext('2d');
      if (!context) throw new Error('无法处理头图。');
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const url = await api.saveSiteCover(canvas.toDataURL('image/png').split(',')[1] ?? '');
      if (scope !== imageScope.current) return;
      updateHomepage({ cover: url });
      setStatus('头图已加入附件池并上传至首选目标，请保存站点信息后应用。');
    } catch (caught) {
      if (scope === imageScope.current) setError(describeError(caught));
    } finally {
      bitmap?.close();
      if (scope === imageScope.current) setCoverBusy(false);
    }
  };

  const syncGithub = async () => {
    if (githubBusy) return;
    setGithubBusy(true);
    setError('');
    setStatus('');
    try {
      const result = await api.syncGithubActivity(homepage.githubUsername.trim());
      setStatus(`已同步 ${result.username} 的 ${result.days.length} 天贡献活跃度；请保存设置后预览/发布。`);
    } catch (caught) {
      setError(`${describeError(caught)} 上次成功的数据不会被删除。`);
    } finally {
      setGithubBusy(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    setLoaded(false);
    setStatus('');
    setError('');
    if (!enabled) return;
    void api
      .siteSettings()
      .then((view) => {
        if (cancelled) return;
        setSettings({ ...view.settings, homepage: { ...DEFAULT_SETTINGS.homepage!, ...view.settings.homepage } });
        setRevision(view.revision);
        setLoaded(true);
      })
      .catch((caught) => {
        if (!cancelled) setError(describeError(caught));
      });
    return () => {
      cancelled = true;
    };
  }, [enabled, projectPath]);

  useEffect(() => {
    if (mode !== 'info') return;
    const receive = (event: MessageEvent) => {
      const data = event.data as { type?: string; key?: string; value?: string };
      if (
        saving ||
        event.source === window ||
        !Array.from(document.querySelectorAll('iframe')).some((frame) => frame.contentWindow === event.source)
      ) {
        return;
      }
      if (event.origin === 'null' || data?.type !== 'veloct-site-edit' || typeof data.key !== 'string' || typeof data.value !== 'string') {
        return;
      }
      if (data.key === 'description') update({ description: data.value });
      else if (data.key === 'hero.title') update({ hero: { ...settings.hero, title: data.value } });
      else if (data.key === 'hero.subtitle') update({ hero: { ...settings.hero, subtitle: data.value } });
      else if (data.key === 'author.name') update({ author: { ...settings.author, name: data.value } });
      else if (data.key === 'author.bio') update({ author: { ...settings.author, bio: data.value } });
      else if (data.key === 'author.avatar') update({ author: { ...settings.author, avatar: data.value } });
    };
    window.addEventListener('message', receive);
    return () => window.removeEventListener('message', receive);
  }, [mode, settings.author, settings.hero, saving]);

  const onDraftChangeRef = useRef(onDraftChange);
  onDraftChangeRef.current = onDraftChange;
  useEffect(() => {
    if (mode === 'info' && loaded) onDraftChangeRef.current?.(settings);
  }, [mode, loaded, settings]);

  const save = async () => {
    if (!loaded || saving || avatarBusy || coverBusy) return;
    setError('');
    setStatus('');
    const snapshot = JSON.stringify(settings);
    setSaving(true);
    try {
      const result = await api.saveSiteSettings(settings, revision);
      setRevision(result.revision);
      if (JSON.stringify(settings) === snapshot) {
        setSettings(result.settings);
        setStatus('设置已保存');
      } else {
        setStatus('已保存当前版本，仍有新改动');
      }
    } catch (caught) {
      setError(describeError(caught));
    } finally {
      setSaving(false);
    }
  };

  const update = (patch: Partial<SiteSettings>) => setSettings((current) => ({ ...current, ...patch }));
  const updateContact = (index: number, patch: Partial<SiteSettings['social'][number]>) =>
    setSettings((current) => ({
      ...current,
      social: current.social.map((contact, position) => (position === index ? { ...contact, ...patch } : contact)),
    }));
  const updateSeo = (patch: Partial<SiteSettings['seo']>) =>
    setSettings((current) => ({ ...current, seo: { ...current.seo, ...patch } }));
  const updateFiling = (patch: Partial<SiteSettings['filing']>) =>
    setSettings((current) => ({ ...current, filing: { ...current.filing, ...patch } }));

  const avatarThumbnail =
    croppedPreview || (/^(https?:|data:)/i.test(settings.author.avatar) ? settings.author.avatar : '');

  const addPlatform = (platform: SocialPlatform) => {
    setSettings((current) => ({
      ...current,
      social:
        current.social.length < 16
          ? [...current.social, { label: platform.label, url: '', id: '', icon: platform.key }]
          : current.social,
    }));
  };

  const addBlankContact = () => {
    setSettings((current) => ({
      ...current,
      social: current.social.length < 16 ? [...current.social, { label: '', url: '', id: '', icon: '' }] : current.social,
    }));
  };

  const changePlatform = (index: number, key: string) => {
    const platform = findSocialPlatform(key);
    setSettings((current) => ({
      ...current,
      social: current.social.map((contact, position) =>
        position === index
          ? { ...contact, icon: key, label: contact.label.trim() ? contact.label : platform?.label ?? '' }
          : contact,
      ),
    }));
  };

  const chooseAvatar = (event: ChangeEvent<HTMLInputElement>) => {
    const chosen = event.target.files?.[0];
    event.target.value = '';
    if (!chosen || avatarBusy || coverBusy || saving) return;
    setError('');
    setStatus('');
    if (!chosen.type.startsWith('image/')) {
      setError('请选择 PNG、JPEG、WebP 或 GIF 图片。');
      return;
    }
    if (chosen.size > MAX_AVATAR_SOURCE_BYTES) {
      setError(
        `这张图片是 ${(chosen.size / (1024 * 1024)).toFixed(1)} MiB，超过 ${MAX_AVATAR_SOURCE_BYTES / (1024 * 1024)} MiB 上限。`,
      );
      return;
    }
    setCropFile(chosen);
  };

  const applyCroppedAvatar = async (dataBase64: string) => {
    if (avatarBusy || coverBusy || saving) return;
    const scope = imageScope.current;
    setAvatarBusy(true);
    setError('');
    setStatus('');
    try {
      const url = await api.saveSiteAvatar(dataBase64);
      if (scope !== imageScope.current) return;
      setSettings((current) => ({ ...current, author: { ...current.author, avatar: url } }));
      setCroppedPreview(`data:image/png;base64,${dataBase64}`);
      setCropFile(null);
      setStatus('头像已加入附件池并上传至首选目标，请保存站点信息后应用。');
    } catch (caught) {
      if (scope === imageScope.current) setError(describeError(caught));
    } finally {
      if (scope === imageScope.current) setAvatarBusy(false);
    }
  };

  return (
    <>
      <Card
        title={
          mode === 'info'
            ? '个人主页信息'
            : {
                article: '文章与列表',
                seo: '搜索引擎优化',
                homepage: '首页与热力图',
                beautify: '站点美化',
                filing: '备案信息',
              }[activeSection]
        }
        description={mode === 'info' ? '修改后保存，再通过右侧真实站点预览检查效果。' : '配置仅在点击保存后应用到当前项目。'}
      >
        {mode === 'settings' && !onlySection && (
          <Tabs
            value={activeSection}
            onChange={(_, next) => setSection(next)}
            aria-label="站点设置分类"
            sx={{ mb: 2.5 }}
          >
            <Tab value="article" label="文章设置" />
            <Tab value="seo" label="SEO 设置" />
            <Tab value="homepage" label="首页与热力图" />
          </Tabs>
        )}

        <Feedback message={error} tone="error" />
        <Feedback message={status} tone="success" />

        {!enabled ? (
          <StateBlock tone="empty" title="请先打开项目" description="选择项目后即可编辑站点配置。" />
        ) : !loaded ? (
          <StateBlock
            tone={error ? 'error' : 'loading'}
            title={error ? '站点信息未能载入' : '正在读取站点信息…'}
            description={error ? '请重新打开项目后重试。' : undefined}
          />
        ) : (
          <Stack spacing={2.5}>
            {mode === 'info' && (
              <Stack spacing={2}>
                <Typography variant="body2" color="text.secondary">
                  头图、头像和名称位于页首；站点描述与下方的个人介绍独立保存。热力图在「设置 → 站点设置 → 首页与热力图」配置。
                </Typography>

                <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 2 }}>
                  <TextField
                    id="site-name"
                    label="博客名称"
                    value={settings.name}
                    onChange={(event) => update({ name: event.target.value })}
                  />
                  <TextField
                    id="site-url"
                    type="url"
                    label="站点 URL"
                    placeholder="https://example.com"
                    value={settings.url}
                    onChange={(event) => update({ url: event.target.value })}
                  />
                </Box>

                <TextField
                  id="info-description"
                  label="站点描述"
                  multiline
                  minRows={2}
                  value={settings.description}
                  onChange={(event) => update({ description: event.target.value })}
                />

                <TextField
                  id="author-name"
                  label="作者名称"
                  value={settings.author.name}
                  onChange={(event) => update({ author: { ...settings.author, name: event.target.value } })}
                />

                <Stack direction="row" spacing={1.5} sx={{ alignItems: "flex-start" }}>
                  <Avatar src={avatarThumbnail || undefined} sx={{ width: 42, height: 42, mt: 0.25 }}>
                    {settings.author.name?.slice(0, 1) || '无'}
                  </Avatar>
                  <TextField
                    id="author-avatar"
                    label="首页头像"
                    placeholder="https://… 或 /assets/avatar.png"
                    value={settings.author.avatar}
                    helperText="裁成正方形后加入附件池并上传至首选目标，成功后回填公开地址。"
                    onChange={(event) => update({ author: { ...settings.author, avatar: event.target.value } })}
                  />
                  <Button
                    variant="outlined"
                    startIcon={<Upload size={15} />}
                    onClick={() => avatarInputRef.current?.click()}
                    disabled={!enabled || avatarBusy || coverBusy || saving}
                    sx={{ flexShrink: 0, mt: 0.25 }}
                  >
                    {avatarBusy ? '上传中…' : '上传并裁切'}
                  </Button>
                  <input ref={avatarInputRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden onChange={chooseAvatar} />
                </Stack>

                <Stack direction="row" spacing={1.5} sx={{ alignItems: "flex-start" }}>
                  <TextField
                    id="home-cover"
                    label="首页头图"
                    placeholder="https://… 或 /assets/home-cover.png"
                    value={homepage.cover}
                    helperText="横向图片居中裁切展示；留空显示默认渐变。"
                    onChange={(event) => updateHomepage({ cover: event.target.value })}
                  />
                  <Button
                    variant="outlined"
                    startIcon={<Upload size={15} />}
                    disabled={!enabled || coverBusy || avatarBusy || saving}
                    onClick={() => coverInputRef.current?.click()}
                    sx={{ flexShrink: 0, mt: 0.25 }}
                  >
                    {coverBusy ? '上传中…' : '上传头图'}
                  </Button>
                  <input ref={coverInputRef} type="file" hidden accept="image/png,image/jpeg,image/webp,image/gif" onChange={(event) => void chooseCover(event)} />
                </Stack>

                <TextField
                  id="author-bio"
                  label="个人介绍（独立于站点描述）"
                  multiline
                  minRows={4}
                  placeholder="介绍自己、兴趣和正在做的事…"
                  value={settings.author.bio}
                  helperText="显示在个人主页下方，保留换行，不会替代站点描述。"
                  onChange={(event) => update({ author: { ...settings.author, bio: event.target.value } })}
                />

                <Divider />

                <Box>
                  <Typography variant="subtitle1" sx={{ mb: 0.5 }}>
                    联系方式 / 账号 ID
                  </Typography>
                  <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 1.5 }}>
                    首页右侧最多展示 16 个图标；只填 ID 时点击可复制。请仅填写公开信息，不要填密码或令牌。
                  </Typography>

                  <Stack spacing={1.25} sx={{ mb: 2 }}>
                    {settings.social.map((contact, index) => {
                      const platform = findSocialPlatform(typeof contact.icon === 'string' ? contact.icon : '');
                      return (
                        <Paper
                          key={index}
                          variant="outlined"
                          sx={(theme) => ({ p: 1.5, borderRadius: 3, bgcolor: theme.md3.surfaceContainerLow })}
                        >
                          <Stack spacing={1.25}>
                            <Stack direction="row" spacing={1} sx={{ alignItems: "center", justifyContent: "space-between" }}>
                              <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
                                {platform && <SocialGlyph platform={platform} size={16} />}
                                <Typography variant="subtitle2">{contact.label || `联系方式 ${index + 1}`}</Typography>
                              </Stack>
                              <Stack direction="row" spacing={0.25}>
                                <Tooltip title="上移">
                                  <span>
                                    <IconButton
                                      size="small"
                                      disabled={index === 0}
                                      aria-label={`上移联系方式 ${index + 1}`}
                                      onClick={() => {
                                        const social = [...settings.social];
                                        [social[index - 1], social[index]] = [social[index]!, social[index - 1]!];
                                        update({ social });
                                      }}
                                    >
                                      <ArrowUp size={15} />
                                    </IconButton>
                                  </span>
                                </Tooltip>
                                <Tooltip title="下移">
                                  <span>
                                    <IconButton
                                      size="small"
                                      disabled={index === settings.social.length - 1}
                                      aria-label={`下移联系方式 ${index + 1}`}
                                      onClick={() => {
                                        const social = [...settings.social];
                                        [social[index], social[index + 1]] = [social[index + 1]!, social[index]!];
                                        update({ social });
                                      }}
                                    >
                                      <ArrowDown size={15} />
                                    </IconButton>
                                  </span>
                                </Tooltip>
                                <Tooltip title="删除">
                                  <IconButton
                                    size="small"
                                    color="error"
                                    aria-label={`删除联系方式 ${index + 1}`}
                                    onClick={() => update({ social: settings.social.filter((_, position) => position !== index) })}
                                  >
                                    <Trash2 size={15} />
                                  </IconButton>
                                </Tooltip>
                              </Stack>
                            </Stack>
                            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 1.25 }}>
                              <TextField
                                select
                                size="small"
                                label="平台"
                                value={platform?.key ?? ''}
                                onChange={(event) => changePlatform(index, event.target.value)}
                              >
                                <MenuItem value="">自定义</MenuItem>
                                {SOCIAL_PLATFORMS.map((option) => (
                                  <MenuItem key={option.key} value={option.key}>
                                    {option.label}
                                  </MenuItem>
                                ))}
                              </TextField>
                              <TextField
                                size="small"
                                label="名称"
                                placeholder="GitHub / 邮箱 / 微信"
                                value={contact.label}
                                onChange={(event) => updateContact(index, { label: event.target.value })}
                              />
                              <TextField
                                size="small"
                                label="账号 / ID"
                                placeholder="公开账号"
                                value={contact.id ?? ''}
                                onChange={(event) => updateContact(index, { id: event.target.value })}
                              />
                              <TextField
                                size="small"
                                label="链接"
                                placeholder={platform?.urlHint ?? 'https://… 或站内路径'}
                                value={contact.url}
                                onChange={(event) => updateContact(index, { url: event.target.value })}
                              />
                            </Box>
                          </Stack>
                        </Paper>
                      );
                    })}
                  </Stack>

                  <Stack spacing={1.25}>
                    {(['domestic', 'international'] as const).map((region) => (
                      <Box key={region}>
                        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 0.75 }}>
                          {region === 'domestic' ? '常用国内平台' : '常用国际平台'}
                        </Typography>
                        <Stack direction="row" spacing={0.75} useFlexGap sx={{ flexWrap: "wrap" }}>
                          {SOCIAL_PLATFORMS.filter((platform) => platform.region === region).map((platform) => (
                            <Chip
                              key={platform.key}
                              size="small"
                              variant="outlined"
                              icon={<SocialGlyph platform={platform} size={14} />}
                              label={platform.label}
                              disabled={settings.social.length >= 16}
                              onClick={() => addPlatform(platform)}
                            />
                          ))}
                        </Stack>
                      </Box>
                    ))}
                    <Box>
                      <Button
                        size="small"
                        variant="outlined"
                        startIcon={<Plus size={15} />}
                        disabled={settings.social.length >= 16}
                        onClick={addBlankContact}
                      >
                        添加自定义联系方式（{settings.social.length}/16）
                      </Button>
                    </Box>
                  </Stack>
                </Box>

                {onEditHome && (
                  <Accordion>
                    <AccordionSummary expandIcon={<ChevronDown size={16} />}>
                      <Typography variant="subtitle2">保留的旧首页内容</Typography>
                    </AccordionSummary>
                    <AccordionDetails>
                      <Button size="small" variant="outlined" onClick={onEditHome}>
                        查看旧首页 Markdown（不用于个人主页）
                      </Button>
                    </AccordionDetails>
                  </Accordion>
                )}
              </Stack>
            )}

            {mode === 'settings' && activeSection === 'homepage' && (
              <Stack spacing={2}>
                <Typography variant="body2" color="text.secondary">
                  首页只显示一张近 365 天热力图，两项都开启时用图表标题旁的按钮切换。博客统计公开文章与知识条目创建日期，不泄露未公开草稿。
                </Typography>
                <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                  <FormControlLabel
                    control={
                      <Switch
                        checked={homepage.showBlogHeatmap}
                        onChange={(event) => updateHomepage({ showBlogHeatmap: event.target.checked })}
                      />
                    }
                    label="显示博客创作热力图"
                  />
                  <FormControlLabel
                    control={
                      <Switch
                        checked={homepage.showGithubHeatmap}
                        onChange={(event) => updateHomepage({ showGithubHeatmap: event.target.checked })}
                      />
                    }
                    label="显示 GitHub 热力图"
                  />
                </Stack>
                <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} sx={{ alignItems: { xs: 'stretch', sm: 'flex-start' } }}>
                  <TextField
                    id="home-github"
                    label="关联 GitHub 用户名"
                    slotProps={{ htmlInput: { maxLength: 39 } }}
                    placeholder="octocat（不填完整链接）"
                    value={homepage.githubUsername}
                    helperText={`公开主页：https://github.com/${homepage.githubUsername || '用户名'}。无需令牌；先同步再保存。`}
                    onChange={(event) => updateHomepage({ githubUsername: event.target.value.trim() })}
                  />
                  <Button
                    variant="outlined"
                    startIcon={<RefreshCw size={15} />}
                    disabled={githubBusy || !homepage.githubUsername}
                    onClick={() => void syncGithub()}
                    sx={{ flexShrink: 0, mt: 0.25 }}
                  >
                    {githubBusy ? '正在同步…' : '同步 GitHub 贡献日历'}
                  </Button>
                </Stack>
              </Stack>
            )}

            {mode === 'settings' && activeSection === 'article' && (
              <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 2 }}>
                <TextField
                  id="article-count"
                  type="number"
                  label="文章列表显示条数"
                  slotProps={{ htmlInput: { min: 1, max: 100 } }}
                  value={settings.articleDisplayCount}
                  onChange={(event) => update({ articleDisplayCount: Math.max(1, Number(event.target.value) || 1) })}
                />
                <TextField
                  id="archive-count"
                  type="number"
                  label="归档页文章显示条数"
                  slotProps={{ htmlInput: { min: 1, max: 100 } }}
                  value={settings.archiveDisplayCount}
                  onChange={(event) => update({ archiveDisplayCount: Math.max(1, Number(event.target.value) || 1) })}
                />
                <TextField
                  id="category-count"
                  type="number"
                  label="分类页文章显示条数"
                  slotProps={{ htmlInput: { min: 1, max: 100 } }}
                  value={settings.categoryDisplayCount}
                  onChange={(event) => update({ categoryDisplayCount: Math.max(1, Number(event.target.value) || 1) })}
                />
                <TextField
                  id="tag-count"
                  type="number"
                  label="标签页文章显示条数"
                  slotProps={{ htmlInput: { min: 1, max: 100 } }}
                  value={settings.tagDisplayCount}
                  onChange={(event) => update({ tagDisplayCount: Math.max(1, Number(event.target.value) || 1) })}
                />
                <TextField
                  select
                  id="alias-policy"
                  label="别名生成策略"
                  value={settings.aliasPolicy}
                  onChange={(event) => update({ aliasPolicy: event.target.value as AliasPolicy })}
                >
                  <MenuItem value="redirect">重定向到规范地址</MenuItem>
                  <MenuItem value="canonical_only">仅使用规范地址</MenuItem>
                  <MenuItem value="disabled">禁用别名</MenuItem>
                </TextField>
              </Box>
            )}

            {mode === 'settings' && activeSection === 'beautify' && (
              <Stack spacing={1.5}>
                <Typography variant="subtitle1">页面切换动效</Typography>
                <Box
                  role="radiogroup"
                  aria-label="页面切换动效"
                  sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(3, 1fr)' }, gap: 1.5 }}
                >
                  {PAGE_TRANSITIONS.map((option) => {
                    const selected = settings.pageTransition === option.value;
                    return (
                      <Paper
                        key={option.value}
                        variant="outlined"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => update({ pageTransition: option.value })}
                        sx={(theme) => ({
                          p: 2,
                          borderRadius: 3,
                          cursor: 'pointer',
                          borderColor: selected ? theme.md3.primary : theme.md3.outlineVariant,
                          borderWidth: selected ? 2 : 1,
                          bgcolor: selected ? theme.md3.secondaryContainer : theme.md3.surfaceContainerLow,
                        })}
                      >
                        <Stack direction="row" spacing={1} sx={{ alignItems: "flex-start" }}>
                          <Radio checked={selected} size="small" sx={{ p: 0.25 }} />
                          <Box>
                            <Typography variant="subtitle2">{option.label}</Typography>
                            <Typography variant="caption" color="text.secondary">
                              {option.description}
                            </Typography>
                          </Box>
                        </Stack>
                      </Paper>
                    );
                  })}
                </Box>
              </Stack>
            )}

            {mode === 'settings' && activeSection === 'seo' && (
              <Stack spacing={2}>
                <FormControlLabel
                  control={
                    <Switch
                      checked={!settings.seo.allow_indexing}
                      onChange={(event) => updateSeo({ allow_indexing: !event.target.checked })}
                    />
                  }
                  label="屏蔽搜索引擎"
                />
                <TextField
                  id="seo-keywords"
                  label="站点关键词"
                  placeholder="用逗号分隔"
                  value={(settings.seo as SiteSettings['seo'] & { keywords?: string }).keywords ?? ''}
                  onChange={(event) => updateSeo({ keywords: event.target.value } as Partial<SiteSettings['seo']>)}
                />
                <TextField
                  id="seo-injection"
                  label="SEO HTML 注入（Baidu / Google / Bing）"
                  multiline
                  minRows={4}
                  placeholder="粘贴验证平台提供的 meta 或 script 标签"
                  value={(settings.seo as SiteSettings['seo'] & { html_injection?: string }).html_injection ?? ''}
                  onChange={(event) => updateSeo({ html_injection: event.target.value } as Partial<SiteSettings['seo']>)}
                />
              </Stack>
            )}

            {mode === 'settings' && activeSection === 'filing' && (
              <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 2 }}>
                <TextField
                  id="icp"
                  label="ICP 备案号"
                  value={settings.filing.icp}
                  onChange={(event) => updateFiling({ icp: event.target.value })}
                />
                <TextField
                  id="icp-url"
                  type="url"
                  label="ICP 备案跳转链接"
                  placeholder="https://beian.miit.gov.cn/"
                  value={settings.filing.icpUrl}
                  onChange={(event) => updateFiling({ icpUrl: event.target.value })}
                />
                <TextField
                  id="police"
                  label="公安备案号"
                  value={settings.filing.police}
                  onChange={(event) => updateFiling({ police: event.target.value })}
                />
                <TextField
                  id="police-url"
                  type="url"
                  label="公安备案跳转链接"
                  placeholder="https://beian.mps.gov.cn/"
                  value={settings.filing.policeUrl}
                  onChange={(event) => updateFiling({ policeUrl: event.target.value })}
                />
                <TextField
                  id="moe"
                  label="萌备案"
                  value={settings.filing.moe}
                  onChange={(event) => updateFiling({ moe: event.target.value })}
                />
                <TextField
                  id="moe-url"
                  type="url"
                  label="萌备案跳转链接"
                  placeholder="https://…"
                  value={settings.filing.moeUrl}
                  onChange={(event) => updateFiling({ moeUrl: event.target.value })}
                />
              </Box>
            )}

            <Box sx={{ pt: 1 }}>
              <Button
                variant="contained"
                disabled={saving || avatarBusy || coverBusy || githubBusy}
                onClick={() => void save()}
              >
                {saving ? '正在保存…' : mode === 'info' ? '保存站点信息' : '保存设置'}
              </Button>
            </Box>
          </Stack>
        )}
      </Card>

      {cropFile && (
        <AvatarCropDialog
          file={cropFile}
          busy={avatarBusy}
          onCancel={() => setCropFile(null)}
          onConfirm={(dataBase64) => void applyCroppedAvatar(dataBase64)}
        />
      )}
    </>
  );
}
