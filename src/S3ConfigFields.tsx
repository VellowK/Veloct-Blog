import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Alert,
  Box,
  Button,
  Chip,
  FormControlLabel,
  IconButton,
  MenuItem,
  Paper,
  Stack,
  Switch,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import { ArrowUp, ChevronDown, Plus, Trash2 } from 'lucide-react';
import type { S3Policy } from './lib/api';
import type { StorageTargetDraft } from './lib/storageTargetForm';
import { s3Defaults, splitAddress, type S3FormDraft, type Protocol } from './lib/s3Form';

interface Props {
  draft: StorageTargetDraft;
  onChange: (draft: StorageTargetDraft) => void;
  disabled: boolean;
}

interface S3Preset {
  id: string;
  label: string;
  accessStyle: S3Policy['access_style'];
  region: string;
}

const S3_PRESETS: readonly S3Preset[] = [
  { id: 'r2', label: 'Cloudflare R2', accessStyle: 'path', region: 'auto' },
  { id: 'aws', label: 'AWS S3', accessStyle: 'virtual_hosted', region: 'us-east-1' },
  { id: 'oss', label: '阿里云 OSS', accessStyle: 'virtual_hosted', region: 'cn-hangzhou' },
  { id: 'cos', label: '腾讯云 COS', accessStyle: 'virtual_hosted', region: 'ap-shanghai' },
  { id: 'minio', label: 'MinIO / 自建', accessStyle: 'path', region: 'us-east-1' },
];

export default function S3ConfigFields({ draft, onChange, disabled }: Props) {
  const policy = draft.s3 ?? s3Defaults(true, draft.endpoint, draft.publicUrlPrefix);
  const patch = (value: Partial<StorageTargetDraft>) => onChange({ ...draft, s3: policy, ...value });
  const setPolicy = (value: Partial<S3FormDraft>) => patch({ s3: { ...policy, ...value } });
  const isLegacyConfig =
    policy.access_style === 'auto' || policy.rename === 'legacy' || policy.duplicate === 'legacy_reuse';

  const applyPreset = (preset: S3Preset) => {
    patch({
      region: preset.region,
      s3: {
        ...policy,
        endpointProtocol: 'https',
        cdnProtocol: 'https',
        access_style: preset.accessStyle,
      },
    });
  };

  return (
    <Paper
      variant="outlined"
      sx={(theme) => ({ p: 2, borderRadius: 3, bgcolor: theme.md3.surfaceContainerLow })}
    >
      <Stack spacing={2}>
        <Box>
          <Typography variant="subtitle1" sx={{ mb: 1 }}>
            S3 / Cloudflare R2 存储配置
          </Typography>
          <Stack direction="row" spacing={0.75} useFlexGap aria-label="快捷服务商预设" sx={{ alignItems: "center", flexWrap: "wrap" }}>
            <Typography variant="caption" color="text.secondary">
              快捷预设：
            </Typography>
            {S3_PRESETS.map((preset) => (
              <Chip
                key={preset.id}
                size="small"
                variant="outlined"
                label={preset.label}
                disabled={disabled}
                onClick={() => applyPreset(preset)}
              />
            ))}
          </Stack>
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.75 }}>
            点击预设可自动填入推荐的访问风格与 Region（不会填入假凭据或触发上传）。
          </Typography>
        </Box>

        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 1.75 }}>
          <TextField
            label="Bucket 桶名称 *"
            placeholder="picbed"
            disabled={disabled}
            value={draft.bucket}
            slotProps={{ htmlInput: { spellCheck: false } }}
            onChange={(e) => patch({ bucket: e.target.value })}
          />
          <TextField
            label="Endpoint 主机"
            placeholder="<账号ID>.r2.cloudflarestorage.com"
            helperText="不含 http:// 或 https://；留空使用 AWS 区域端点。"
            disabled={disabled}
            value={splitAddress(draft.endpoint).host}
            slotProps={{ htmlInput: { spellCheck: false } }}
            onChange={(e) => patch({ endpoint: e.target.value })}
          />
          <TextField
            label="Region"
            placeholder="auto"
            helperText="Cloudflare R2 填小写 auto；其他服务填写对应区域。"
            disabled={disabled}
            value={draft.region}
            slotProps={{ htmlInput: { spellCheck: false } }}
            onChange={(e) => patch({ region: e.target.value })}
          />
          <TextField
            label="绑定公开域名（CDN 域名）"
            placeholder="cdn.example.com"
            helperText="不含协议头，可带路径前缀；公开图床必填。"
            disabled={disabled}
            value={splitAddress(draft.publicUrlPrefix).host}
            slotProps={{ htmlInput: { spellCheck: false } }}
            onChange={(e) => patch({ publicUrlPrefix: e.target.value })}
          />
          <TextField
            type="password"
            label="Access Key ID *"
            helperText="Secret 只保存在操作系统凭据库，不会写入配置文件。"
            disabled={disabled}
            value={draft.accessKey}
            autoComplete="off"
            slotProps={{ htmlInput: { spellCheck: false } }}
            onChange={(e) => patch({ accessKey: e.target.value })}
          />
          <TextField
            type="password"
            label="Access Key Secret *"
            placeholder="输入密钥；修改时可留空"
            helperText="修改时留空保留已保存的 Secret；测试连接不会保存。"
            disabled={disabled}
            value={draft.credential}
            autoComplete="new-password"
            slotProps={{ htmlInput: { spellCheck: false } }}
            onChange={(e) => patch({ credential: e.target.value })}
          />
          <TextField
            label="上传目录"
            placeholder="例如 images/${year}/${month}"
            helperText="留空传至根目录；支持 ${year}/${month}/${day} 等占位符。"
            disabled={disabled}
            value={draft.pathPrefix}
            slotProps={{ htmlInput: { spellCheck: false } }}
            onChange={(e) => patch({ pathPrefix: e.target.value })}
          />
          <TextField
            select
            label="Endpoint 访问风格 *"
            disabled={disabled}
            value={policy.access_style}
            onChange={(e) => setPolicy({ access_style: e.target.value as S3Policy['access_style'] })}
          >
            <MenuItem value="path">Path Style（R2 / MinIO 推荐）</MenuItem>
            <MenuItem value="virtual_hosted">Virtual Hosted Style（AWS / OSS / COS）</MenuItem>
            {isLegacyConfig && <MenuItem value="auto">兼容旧配置（自动）</MenuItem>}
          </TextField>
        </Box>

        <Accordion>
          <AccordionSummary expandIcon={<ChevronDown size={16} />}>
            <Typography variant="subtitle2">高级选项（协议、命名策略、同名冲突、网址后缀与缩略图）</Typography>
          </AccordionSummary>
          <AccordionDetails>
            <Stack spacing={2}>
              <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 1.75 }}>
                <TextField
                  select
                  label="Endpoint 访问协议 *"
                  disabled={disabled}
                  value={policy.endpointProtocol}
                  onChange={(e) => setPolicy({ endpointProtocol: e.target.value as Protocol })}
                >
                  <MenuItem value="https">HTTPS</MenuItem>
                  <MenuItem value="http">HTTP（不加密）</MenuItem>
                </TextField>
                <TextField
                  select
                  label="绑定域名协议 *"
                  disabled={disabled}
                  value={policy.cdnProtocol}
                  onChange={(e) => setPolicy({ cdnProtocol: e.target.value as Protocol })}
                >
                  <MenuItem value="https">HTTPS</MenuItem>
                  <MenuItem value="http">HTTP（不加密）</MenuItem>
                </TextField>
                <Box sx={{ display: 'flex', alignItems: 'center' }}>
                  <FormControlLabel
                    control={
                      <Switch
                        disabled={disabled}
                        checked={draft.hiddenFromUpload ?? false}
                        onChange={(e) => patch({ hiddenFromUpload: e.target.checked })}
                      />
                    }
                    label="在上传界面隐藏该策略"
                  />
                </Box>
                <TextField
                  type="number"
                  label="上传界面显示优先级"
                  helperText="数字越大越靠前。"
                  disabled={disabled}
                  value={draft.uploadPriority ?? 0}
                  onChange={(e) => patch({ uploadPriority: Number(e.target.value) })}
                />
                <TextField
                  select
                  label="上传时重命名方式 *"
                  helperText="仅作用于新上传；同内容附件优先去重复用。"
                  disabled={disabled}
                  value={policy.rename}
                  onChange={(e) => setPolicy({ rename: e.target.value as S3Policy['rename'] })}
                >
                  <MenuItem value="uuid">使用 UUID（推荐）</MenuItem>
                  <MenuItem value="original">使用原文件名</MenuItem>
                  <MenuItem value="timestamp">使用毫秒时间戳</MenuItem>
                  <MenuItem value="original_random">原文件名 + 随机字母</MenuItem>
                  <MenuItem value="date_random">日期 + 随机字母</MenuItem>
                  <MenuItem value="date_time_random">日期时间 + 随机字母</MenuItem>
                  <MenuItem value="random">随机字母</MenuItem>
                  <MenuItem value="custom">自定义模板</MenuItem>
                  {isLegacyConfig && <MenuItem value="legacy">兼容旧命名</MenuItem>}
                </TextField>
                {['original_random', 'date_random', 'date_time_random', 'random'].includes(policy.rename) && (
                  <TextField
                    type="number"
                    label="随机字母长度"
                    helperText="1–64 个小写字母。"
                    disabled={disabled}
                    slotProps={{ htmlInput: { min: 1, max: 64 } }}
                    value={policy.random_length}
                    onChange={(e) => setPolicy({ random_length: Number(e.target.value) })}
                  />
                )}
                {policy.rename === 'custom' && (
                  <TextField
                    label="自定义文件名模板"
                    placeholder="${origin-filename}-${random-alphanumeric:5}"
                    helperText="不含扩展名；支持 ${origin-filename}、${uuid-no-dash}。"
                    disabled={disabled}
                    value={policy.filename_template}
                    slotProps={{ htmlInput: { spellCheck: false } }}
                    onChange={(e) => setPolicy({ filename_template: e.target.value })}
                  />
                )}
                <TextField
                  select
                  label="重复文件名处理方式 *"
                  helperText="条件写入永不静默覆盖旧文件。"
                  disabled={disabled}
                  value={policy.duplicate}
                  onChange={(e) => setPolicy({ duplicate: e.target.value as S3Policy['duplicate'] })}
                >
                  <MenuItem value="random_alphanumeric">追加随机字母数字后缀</MenuItem>
                  <MenuItem value="random_alphabetic">追加随机字母后缀</MenuItem>
                  <MenuItem value="error">停止上传并报错</MenuItem>
                  {isLegacyConfig && <MenuItem value="legacy_reuse">兼容旧行为（沿用同名对象）</MenuItem>}
                </TextField>
                <TextField
                  select
                  label="缩略图参数"
                  helperText="仅用于资源列表预览，不改动正文链接。"
                  disabled={disabled}
                  value={policy.thumbnail ? 'custom' : 'none'}
                  onChange={(e) => setPolicy({ thumbnail: e.target.value === 'none' ? '' : '?width={width}' })}
                >
                  <MenuItem value="none">无</MenuItem>
                  <MenuItem value="custom">自定义参数</MenuItem>
                </TextField>
                {policy.thumbnail && (
                  <TextField
                    label="自定义缩略图参数"
                    placeholder="?width={width}"
                    helperText="{width} 会替换为预览宽度（默认 400）。"
                    disabled={disabled}
                    value={policy.thumbnail}
                    onChange={(e) => setPolicy({ thumbnail: e.target.value })}
                  />
                )}
              </Box>

              <Box aria-label="网址后缀">
                <Typography variant="subtitle2" sx={{ mb: 0.5 }}>
                  网址后缀
                </Typography>
                <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 1.25 }}>
                  扩展名用逗号分隔，* 表示所有类型；按顺序取首个匹配项。参数以 ?、! 或 @ 开头。
                </Typography>
                <Stack spacing={1.25} sx={{ mb: 1.25 }}>
                  {policy.url_suffixes.map((rule, index) => (
                    <Stack key={index} direction="row" spacing={1} sx={{ alignItems: "center" }}>
                      <TextField
                        label={`文件类型 ${index + 1}`}
                        placeholder="jpg,jpeg,png"
                        disabled={disabled}
                        value={rule.extensions}
                        onChange={(e) =>
                          setPolicy({
                            url_suffixes: policy.url_suffixes.map((r, i) =>
                              i === index ? { ...r, extensions: e.target.value } : r,
                            ),
                          })
                        }
                      />
                      <TextField
                        label={`网址后缀 ${index + 1}`}
                        placeholder="?imageMogr2/format/webp"
                        disabled={disabled}
                        value={rule.suffix}
                        onChange={(e) =>
                          setPolicy({
                            url_suffixes: policy.url_suffixes.map((r, i) =>
                              i === index ? { ...r, suffix: e.target.value } : r,
                            ),
                          })
                        }
                      />
                      <Tooltip title="上移">
                        <span>
                          <IconButton
                            size="small"
                            aria-label={`上移后缀规则 ${index + 1}`}
                            disabled={disabled || index === 0}
                            onClick={() => {
                              const rules = [...policy.url_suffixes];
                              [rules[index - 1], rules[index]] = [rules[index]!, rules[index - 1]!];
                              setPolicy({ url_suffixes: rules });
                            }}
                          >
                            <ArrowUp size={15} />
                          </IconButton>
                        </span>
                      </Tooltip>
                      <Tooltip title="删除">
                        <IconButton
                          size="small"
                          color="error"
                          aria-label={`删除后缀规则 ${index + 1}`}
                          disabled={disabled}
                          onClick={() =>
                            setPolicy({ url_suffixes: policy.url_suffixes.filter((_, i) => i !== index) })
                          }
                        >
                          <Trash2 size={15} />
                        </IconButton>
                      </Tooltip>
                    </Stack>
                  ))}
                </Stack>
                <Button
                  size="small"
                  variant="outlined"
                  startIcon={<Plus size={14} />}
                  disabled={disabled || policy.url_suffixes.length >= 32}
                  onClick={() => setPolicy({ url_suffixes: [...policy.url_suffixes, { extensions: '', suffix: '' }] })}
                >
                  添加网址后缀
                </Button>
              </Box>
            </Stack>
          </AccordionDetails>
        </Accordion>

        {policy.endpointProtocol === 'http' && (
          <Alert severity="warning">HTTP 不加密，密钥签名与文件内容可能被监听；建议改用 HTTPS。</Alert>
        )}
      </Stack>
    </Paper>
  );
}
