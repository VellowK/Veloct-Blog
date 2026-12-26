import type { S3Policy } from './lib/api';
import { Field } from './components/ui';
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
  endpointPlaceholder: string;
}

const S3_PRESETS: readonly S3Preset[] = [
  {
    id: 'r2',
    label: 'Cloudflare R2',
    accessStyle: 'path',
    region: 'auto',
    endpointPlaceholder: '<账号ID>.r2.cloudflarestorage.com',
  },
  {
    id: 'aws',
    label: 'AWS S3',
    accessStyle: 'virtual_hosted',
    region: 'us-east-1',
    endpointPlaceholder: '留空即自动使用 AWS 区域端点',
  },
  {
    id: 'oss',
    label: '阿里云 OSS',
    accessStyle: 'virtual_hosted',
    region: 'cn-hangzhou',
    endpointPlaceholder: 'oss-cn-hangzhou.aliyuncs.com',
  },
  {
    id: 'cos',
    label: '腾讯云 COS',
    accessStyle: 'virtual_hosted',
    region: 'ap-shanghai',
    endpointPlaceholder: 'cos.ap-shanghai.myqcloud.com',
  },
  {
    id: 'minio',
    label: 'MinIO / 自建',
    accessStyle: 'path',
    region: 'us-east-1',
    endpointPlaceholder: 's3.example.com',
  },
];

export default function S3ConfigFields({ draft, onChange, disabled }: Props) {
  const policy = draft.s3 ?? s3Defaults(true, draft.endpoint, draft.publicUrlPrefix);
  const patch = (value: Partial<StorageTargetDraft>) => onChange({ ...draft, s3: policy, ...value });
  const setPolicy = (value: Partial<S3FormDraft>) => patch({ s3: { ...policy, ...value } });
  const isLegacyConfig =
    policy.access_style === 'auto' ||
    policy.rename === 'legacy' ||
    policy.duplicate === 'legacy_reuse';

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

  const protocol = (key: 'endpointProtocol' | 'cdnProtocol') => (
    <select
      value={policy[key]}
      disabled={disabled}
      onChange={(event) => setPolicy({ [key]: event.target.value as Protocol })}
    >
      <option value="https">HTTPS</option>
      <option value="http">HTTP（不加密）</option>
    </select>
  );

  return (
    <fieldset className="s3-config" disabled={disabled}>
      <legend>S3 / Cloudflare R2 存储配置</legend>

      <div className="s3-presets" role="group" aria-label="快捷服务商预设">
        <span className="s3-presets__label">快捷预设：</span>
        {S3_PRESETS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            className="s3-preset-btn"
            disabled={disabled}
            onClick={() => applyPreset(preset)}
          >
            {preset.label}
          </button>
        ))}
      </div>

      <p className="card-note">
        点击预设可自动填入推荐的访问风格与 Region（不会填入假凭据或触发上传）。
      </p>

      <div className="form-grid">
        <Field label="Bucket 桶名称 *">
          <input
            value={draft.bucket}
            placeholder="picbed"
            onChange={(e) => patch({ bucket: e.target.value })}
            spellCheck={false}
          />
        </Field>
        <Field label="Endpoint 主机" hint="不含 http:// 或 https://；留空使用 AWS 区域端点。">
          <input
            value={splitAddress(draft.endpoint).host}
            placeholder="<账号ID>.r2.cloudflarestorage.com"
            spellCheck={false}
            onChange={(e) => patch({ endpoint: e.target.value })}
          />
        </Field>
        <Field label="Region" hint="Cloudflare R2 填小写 auto；其他服务填写对应区域。">
          <input
            value={draft.region}
            placeholder="auto"
            spellCheck={false}
            onChange={(e) => patch({ region: e.target.value })}
          />
        </Field>
        <Field label="绑定公开域名（CDN 域名）" hint="不含协议头，可带路径前缀；公开图床必填。">
          <input
            value={splitAddress(draft.publicUrlPrefix).host}
            placeholder="cdn.example.com"
            spellCheck={false}
            onChange={(e) => patch({ publicUrlPrefix: e.target.value })}
          />
        </Field>
        <Field label="Access Key ID *" hint="Secret 只保存在操作系统凭据库，不会写入配置文件。">
          <input
            type="password"
            value={draft.accessKey}
            autoComplete="off"
            spellCheck={false}
            onChange={(e) => patch({ accessKey: e.target.value })}
          />
        </Field>
        <Field label="Access Key Secret *" hint="修改时留空保留已保存的 Secret；测试连接不会保存。">
          <input
            type="password"
            value={draft.credential}
            autoComplete="new-password"
            spellCheck={false}
            placeholder="输入密钥；修改时可留空"
            onChange={(e) => patch({ credential: e.target.value })}
          />
        </Field>
        <Field label="上传目录" hint="留空传至根目录；支持 ${year}/${month}/${day} 等占位符。">
          <input
            value={draft.pathPrefix}
            placeholder="例如 images/${year}/${month}"
            spellCheck={false}
            onChange={(e) => patch({ pathPrefix: e.target.value })}
          />
        </Field>
        <Field label="Endpoint 访问风格 *">
          <select
            value={policy.access_style}
            onChange={(e) => setPolicy({ access_style: e.target.value as S3Policy['access_style'] })}
          >
            <option value="path">Path Style（R2 / MinIO 推荐）</option>
            <option value="virtual_hosted">Virtual Hosted Style（AWS / OSS / COS）</option>
            {isLegacyConfig && <option value="auto">兼容旧配置（自动）</option>}
          </select>
        </Field>
      </div>

      <details className="s3-advanced">
        <summary>高级选项（协议、命名策略、同名冲突、网址后缀与缩略图）</summary>
        <div className="form-grid" style={{ marginTop: 12 }}>
          <Field label="Endpoint 访问协议 *">{protocol('endpointProtocol')}</Field>
          <Field label="绑定域名协议 *">{protocol('cdnProtocol')}</Field>
          <Field label="在上传界面隐藏" hint="仅隐藏上传下拉选项，不影响已配置的后台同步。">
            <span>
              <input
                type="checkbox"
                checked={draft.hiddenFromUpload ?? false}
                onChange={(e) => patch({ hiddenFromUpload: e.target.checked })}
              />{' '}
              在上传界面隐藏该策略
            </span>
          </Field>
          <Field label="上传界面显示优先级" hint="数字越大越靠前。">
            <input
              type="number"
              step="1"
              min="-2147483648"
              max="2147483647"
              value={draft.uploadPriority ?? 0}
              onChange={(e) => patch({ uploadPriority: Number(e.target.value) })}
            />
          </Field>
          <Field label="上传时重命名方式 *" hint="仅作用于新上传；同内容附件优先去重复用。">
            <select
              value={policy.rename}
              onChange={(e) => setPolicy({ rename: e.target.value as S3Policy['rename'] })}
            >
              <option value="uuid">使用 UUID（推荐）</option>
              <option value="original">使用原文件名</option>
              <option value="timestamp">使用毫秒时间戳</option>
              <option value="original_random">原文件名 + 随机字母</option>
              <option value="date_random">日期 + 随机字母</option>
              <option value="date_time_random">日期时间 + 随机字母</option>
              <option value="random">随机字母</option>
              <option value="custom">自定义模板</option>
              {isLegacyConfig && <option value="legacy">兼容旧命名</option>}
            </select>
          </Field>
          {['original_random', 'date_random', 'date_time_random', 'random'].includes(policy.rename) && (
            <Field label="随机字母长度" hint="1–64 个小写字母。">
              <input
                type="number"
                min="1"
                max="64"
                value={policy.random_length}
                onChange={(e) => setPolicy({ random_length: Number(e.target.value) })}
              />
            </Field>
          )}
          {policy.rename === 'custom' && (
            <Field label="自定义文件名模板" hint="不含扩展名；支持 ${origin-filename}、${uuid-no-dash}。">
              <input
                value={policy.filename_template}
                placeholder="${origin-filename}-${random-alphanumeric:5}"
                spellCheck={false}
                onChange={(e) => setPolicy({ filename_template: e.target.value })}
              />
            </Field>
          )}
          <Field label="重复文件名处理方式 *" hint="条件写入永不静默覆盖旧文件。">
            <select
              value={policy.duplicate}
              onChange={(e) => setPolicy({ duplicate: e.target.value as S3Policy['duplicate'] })}
            >
              <option value="random_alphanumeric">追加随机字母数字后缀</option>
              <option value="random_alphabetic">追加随机字母后缀</option>
              <option value="error">停止上传并报错</option>
              {isLegacyConfig && <option value="legacy_reuse">兼容旧行为（沿用同名对象）</option>}
            </select>
          </Field>
          <Field label="缩略图参数" hint="仅用于资源列表预览，不改动正文链接。">
            <select
              value={policy.thumbnail ? 'custom' : 'none'}
              onChange={(e) =>
                setPolicy({ thumbnail: e.target.value === 'none' ? '' : '?width={width}' })
              }
            >
              <option value="none">无</option>
              <option value="custom">自定义参数</option>
            </select>
          </Field>
          {policy.thumbnail && (
            <Field label="自定义缩略图参数" hint="{width} 会替换为预览宽度（默认 400）。">
              <input
                value={policy.thumbnail}
                placeholder="?width={width}"
                onChange={(e) => setPolicy({ thumbnail: e.target.value })}
              />
            </Field>
          )}
        </div>

        <section className="s3-config__rules" aria-label="网址后缀">
          <h3>网址后缀</h3>
          <p className="card-note">
            扩展名用逗号分隔，* 表示所有类型；按顺序取首个匹配项。参数以 ?、! 或 @ 开头。
          </p>
          {policy.url_suffixes.map((rule, index) => (
            <div className="s3-config__rule" key={index}>
              <Field label={`文件类型 ${index + 1}`}>
                <input
                  value={rule.extensions}
                  placeholder="jpg,jpeg,png"
                  onChange={(e) =>
                    setPolicy({
                      url_suffixes: policy.url_suffixes.map((r, i) =>
                        i === index ? { ...r, extensions: e.target.value } : r,
                      ),
                    })
                  }
                />
              </Field>
              <Field label={`网址后缀 ${index + 1}`}>
                <input
                  value={rule.suffix}
                  placeholder="?imageMogr2/format/webp"
                  onChange={(e) =>
                    setPolicy({
                      url_suffixes: policy.url_suffixes.map((r, i) =>
                        i === index ? { ...r, suffix: e.target.value } : r,
                      ),
                    })
                  }
                />
              </Field>
              <button
                type="button"
                aria-label={`上移后缀规则 ${index + 1}`}
                disabled={index === 0}
                onClick={() => {
                  const rules = [...policy.url_suffixes];
                  [rules[index - 1], rules[index]] = [rules[index]!, rules[index - 1]!];
                  setPolicy({ url_suffixes: rules });
                }}
              >
                上移
              </button>
              <button
                type="button"
                aria-label={`删除后缀规则 ${index + 1}`}
                onClick={() =>
                  setPolicy({ url_suffixes: policy.url_suffixes.filter((_, i) => i !== index) })
                }
              >
                删除
              </button>
            </div>
          ))}
          <button
            type="button"
            disabled={policy.url_suffixes.length >= 32}
            onClick={() =>
              setPolicy({ url_suffixes: [...policy.url_suffixes, { extensions: '', suffix: '' }] })
            }
          >
            添加网址后缀
          </button>
        </section>
      </details>

      {policy.endpointProtocol === 'http' && (
        <p role="alert">HTTP 不加密，密钥签名与文件内容可能被监听；建议改用 HTTPS。</p>
      )}
    </fieldset>
  );
}
