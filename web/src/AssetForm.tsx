import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import * as Dialog from '@radix-ui/react-dialog';
import { confirmPartDiscard } from './part-dialog';
import { MonitorForm } from './Monitor';
import { monitorPayload } from './monitor-fields';
import { Button } from './components/ui/button';

export const formFields: Record<string, string[]> = {
  location: ['kind', 'parent_id', 'city', 'region', 'address', 'timezone', 'description'],
  uplink: [
    'location_id',
    'isp',
    'type',
    'bandwidth',
    'public_ipv4',
    'public_ipv4_addr',
    'public_ipv6',
    'ddns',
    'inbound_ports_json',
    'edge_device_id',
    'account_ref',
  ],
  host: [
    'kind',
    'location_id',
    'net_role',
    'uplink_id',
    'parent_host_id',
    'model',
    'os',
    'os_version',
    'resources_json',
    'mgmt_url',
  ],
  network: ['cidr', 'location_id', 'router_id', 'uplink_id', 'vlan_id', 'gateway', 'dhcp_range', 'purpose'],
  ip: ['address', 'network_id', 'host_id', 'interface', 'mac', 'assign'],
  service: ['host_id', 'kind', 'deploy_method', 'upstream_json', 'owner', 'config_path', 'docs_url'],
  port: ['service_id', 'bind', 'port', 'protocol', 'purpose'],
  endpoint: ['service_id', 'kind', 'url', 'via_json', 'auth', 'exposure', 'nav_card_json'],
  dependency: ['from_id', 'to_id', 'kind', 'note'],
  version: [
    'service_id',
    'current_version',
    'current_source',
    'latest_version',
    'latest_source',
    'latest_url',
    'eol_date',
    'pinned',
    'pinned_reason',
    'checked_at',
  ],
  credential: ['target_id', 'vault', 'item_ref', 'purpose'],
  note: ['target_id', 'kind', 'body_md'],
};

const requiredFields: Record<string, string[]> = {
  location: ['kind'],
  uplink: ['location_id'],
  host: ['kind', 'location_id'],
  network: ['cidr', 'location_id'],
  ip: ['address', 'host_id'],
  service: ['host_id'],
  port: ['service_id', 'port', 'protocol'],
  endpoint: ['service_id', 'kind', 'url'],
  dependency: ['from_id', 'to_id', 'kind'],
  version: ['service_id'],
  credential: ['target_id', 'vault', 'item_ref'],
  note: ['target_id', 'kind', 'body_md'],
};

const choices: Record<string, any> = {
  status: ['在用', '停用', '计划中'],
  source: ['人工', 'agent', '自动发现'],
  confidence: ['低', '中', '高'],
  kind: {
    location: ['站点', '房间', '机柜', '桌面'],
    host: [
      '物理机',
      'NAS',
      '虚拟机',
      'LXC',
      '容器',
      '网络设备',
      '智能电视',
      '游戏机',
      '机顶盒与播放器',
      '音箱与音频设备',
      '摄像头与门铃',
      '打印与扫描设备',
      '智能家居中枢与网关',
      '家电',
      '传感器与控制器',
      '显示器',
      '其他设备',
    ],
    endpoint: ['内网直连', '反向代理', 'Cloudflare Tunnel', '导航页卡片'],
    note: ['运维笔记', '故障', '决策', '待办'],
  },
  net_role: ['光猫', '主路由', '旁路由', '交换机', 'AP'],
  type: { uplink: ['光纤宽带', '专线', '4G·5G', '其他'] },
  public_ipv4: ['无或CGNAT', '动态公网', '固定公网', '待核实'],
  assign: ['静态', 'DHCP保留', '动态'],
  protocol: ['tcp', 'udp'],
};

const relationType: Record<string, string> = {
  parent_id: 'location',
  location_id: 'location',
  uplink_id: 'uplink',
  edge_device_id: 'host',
  account_ref: 'credential',
  parent_host_id: 'host',
  router_id: 'host',
  network_id: 'network',
  host_id: 'host',
  service_id: 'service',
};

const LOCATION_AND_OWNERSHIP_FIELDS = new Set([
  'location_id',
  'parent_id',
  'parent_host_id',
  'host_id',
  'service_id',
  'network_id',
  'uplink_id',
  'router_id',
  'edge_device_id',
  'account_ref',
  'from_id',
  'to_id',
  'target_id',
  'via_json',
]);

const ADVANCED_FIELDS_BY_TYPE: Record<string, Set<string>> = {
  location: new Set(['timezone', 'description']),
  uplink: new Set(['public_ipv6', 'ddns', 'inbound_ports_json']),
  host: new Set(['net_role', 'os', 'os_version', 'mgmt_url', 'resources_json']),
  network: new Set(['vlan_id', 'dhcp_range', 'purpose']),
  ip: new Set(['interface', 'mac']),
  service: new Set(['config_path', 'docs_url', 'upstream_json']),
  port: new Set(['bind', 'purpose']),
  endpoint: new Set(['auth', 'exposure', 'nav_card_json']),
  dependency: new Set(['note']),
  version: new Set(['current_source', 'latest_source', 'latest_url', 'eol_date', 'checked_at']),
  credential: new Set(['purpose']),
  note: new Set(),
};

const MONO_INPUT_FIELDS = new Set([
  'cidr',
  'gateway',
  'dhcp_range',
  'address',
  'mac',
  'bind',
  'port',
  'vlan_id',
  'url',
  'mgmt_url',
  'docs_url',
  'latest_url',
  'public_ipv4_addr',
  'public_ipv6',
  'ddns',
  'config_path',
  'current_version',
  'latest_version',
  'eol_date',
  'checked_at',
  'resources_json',
  'upstream_json',
  'inbound_ports_json',
  'nav_card_json',
]);

const editableTypes = Object.keys(formFields);

const fieldZh: Record<string, string> = {
  kind: '类别',
  parent_id: '上级位置',
  location_id: '位置',
  parent_host_id: '上级主机',
  host_id: '承载设备/实例',
  service_id: '服务',
  network_id: '网段',
  status: '状态',
  source: '来源',
  confidence: '可信度',
  address: '地址',
  model: '型号',
  os: '操作系统',
  os_version: '系统版本',
  owner: '负责人',
  deploy_method: '部署方式',
  url: '访问 URL',
  description: '描述',
  city: '城市',
  region: '区域',
  timezone: '时区',
  interface: '网卡',
  mac: 'MAC 地址',
  assign: '分配方式',
  protocol: '协议',
  purpose: '用途',
  note: '备注',
  port: '端口',
  bind: '监听地址',
  net_role: '网络角色',
  uplink_id: '网络接入',
  router_id: '路由器',
  cidr: 'CIDR',
  gateway: '网关',
  vlan_id: 'VLAN',
  dhcp_range: 'DHCP 范围',
  config_path: '配置路径',
  docs_url: '文档 URL',
  mgmt_url: '管理 URL',
  type: '类型',
  isp: '运营商',
  bandwidth: '带宽',
  public_ipv4: '公网 IPv4',
  public_ipv4_addr: '公网 IPv4 地址',
  public_ipv6: '公网 IPv6',
  ddns: '动态域名',
  edge_device_id: '边缘设备',
  account_ref: '账号引用',
  resources_json: '资源配置 JSON',
  upstream_json: '上游配置 JSON',
  inbound_ports_json: '入站端口 JSON',
  via_json: '经由服务',
  auth: '认证方式',
  exposure: '暴露范围',
  nav_card_json: '导航卡片 JSON',
  from_id: '来源对象',
  to_id: '目标对象',
  target_id: '目标对象',
  current_version: '当前版本',
  latest_version: '最新版本',
  current_source: '当前版本来源',
  latest_source: '最新版本来源',
  latest_url: '最新版本 URL',
  eol_date: '终止支持日期',
  pinned: '锁定版本',
  pinned_reason: '锁定原因',
  checked_at: '检查时间',
  vault: '凭据库',
  item_ref: '条目引用',
  body_md: '内容',
};

function slug(value: string) {
  return (
    value
      .trim()
      .toLocaleLowerCase()
      .normalize('NFKC')
      .replace(/[^\p{L}\p{N}]+/gu, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 32) || 'new'
  );
}

function choiceValues(type: string, field: string) {
  const value = choices[field];
  return Array.isArray(value) ? value : value?.[type] || null;
}

type Asset = {
  id: string;
  type: string;
  name: string;
  rev: number;
  fields?: Record<string, any>;
  status?: string;
  source?: string;
  confidence?: string;
  aliases?: string[];
  tags?: string[];
  site_name?: string;
  kind?: string;
};
type API = <T>(path: string, options?: RequestInit) => Promise<T>;
type Props = {
  type: string;
  original: Asset | null;
  api: API;
  translate: (value: string) => string;
  enumLabel: (field: string, value: string) => string;
  types: Record<string, string>;
  open: (id: string, type: string) => void;
  close: () => void;
  prefill?: Record<string, string>;
};

export function openAssetForm(
  type: string,
  original: Asset | null,
  api: API,
  translate: (value: string) => string,
  enumLabel: (field: string, value: string) => string,
  types: Record<string, string>,
  open: (id: string, type: string) => void,
  prefill?: Record<string, string>
) {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const close = () => {
    root.unmount();
    host.remove();
  };
  root.render(<AssetForm {...{ type, original, api, translate, enumLabel, types, open, close, prefill }} />);
}

function AssetForm({ type, original, api, translate: t, enumLabel, types, open, close, prefill }: Props) {
  const [related, setRelated] = useState<Record<string, Asset[]>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const dirty = React.useRef(false);
  const confirming = React.useRef(false);
  const [busy, setBusy] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [id, setId] = useState(type + ':');
  const [idEdited, setIdEdited] = useState(false);
  const [name, setName] = useState(original?.name || '');
  const [reason, setReason] = useState('');
  const [aliases, setAliases] = useState<string[]>(original?.aliases || []);
  const [tags, setTags] = useState<string[]>(original?.tags || []);
  const [aliasDraft, setAliasDraft] = useState('');
  const [tagDraft, setTagDraft] = useState('');
  const [values, setValues] = useState<Record<string, any>>(() =>
    Object.fromEntries(
      ['status', 'source', 'confidence', ...formFields[type]].map((field) => [
        field,
        field in (original?.fields || {})
          ? original?.fields?.[field]
          : (original as any)?.[field] ??
            prefill?.[field] ??
            ({
              kind: type === 'location' ? '站点' : type === 'endpoint' ? '内网直连' : '',
              status: '在用',
              source: '人工',
              confidence: '中',
            } as Record<string, string>)[field] ??
            '',
      ])
    )
  );

  useEffect(() => {
    let active = true;
    const needed = new Set(formFields[type].map((field) => relationType[field]).filter(Boolean));
    if (['dependency', 'credential', 'note'].includes(type)) {
      editableTypes.forEach((item) => needed.add(item));
    }
    if (type === 'endpoint') needed.add('service');
    Promise.all([...needed].map(async (item) => [item, await api<Asset[]>('/api/browse?type=' + item)] as const))
      .then((result) => {
        if (!active) return;
        const pools = Object.fromEntries(result);
        setRelated(pools);
        if (!original) {
          setValues((previous) => {
            const next = { ...previous };
            if (type === 'host' && !next.location_id) {
              const site = pools.location?.find((item: Asset) => item.fields?.kind === '站点');
              if (site) next.location_id = site.id;
            }
            return next;
          });
        }
        setLoading(false);
      })
      .catch((e) => {
        if (active) {
          setError(String(e));
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [type]);

  const clearFieldError = (field: string) =>
    setFieldErrors((previous) => {
      if (!previous[field]) return previous;
      const next = { ...previous };
      delete next[field];
      return next;
    });

  const set = (field: string, value: any) => {
    clearFieldError(field);
    setValues((previous) => ({ ...previous, [field]: value }));
  };

  const isMonitor = type === 'host' && values.kind === '显示器';
  const en = document.documentElement.lang.startsWith('en');
  const dismiss = async () => {
    if (busy || confirming.current) return;
    if (dirty.current && isMonitor) {
      confirming.current = true;
      const discard = await confirmPartDiscard(en);
      confirming.current = false;
      if (!discard) return;
    }
    close();
  };
  const fieldsList = (formFields[type] || []).filter(
    (field) => !isMonitor || ['kind', 'location_id', 'model'].includes(field)
  );
  const requiredSet = new Set(requiredFields[type] || []);
  const advancedSet = ADVANCED_FIELDS_BY_TYPE[type] || new Set<string>();

  const relationFieldKeys = fieldsList.filter((field) => LOCATION_AND_OWNERSHIP_FIELDS.has(field));
  const advancedFieldKeys = fieldsList.filter(
    (field) =>
      !LOCATION_AND_OWNERSHIP_FIELDS.has(field) &&
      !requiredSet.has(field) &&
      (advancedSet.has(field) || field.endsWith('_json'))
  );
  const basicFieldKeys = fieldsList.filter(
    (field) => !LOCATION_AND_OWNERSHIP_FIELDS.has(field) && !advancedFieldKeys.includes(field)
  );

  const focusField = (field: string) => {
    if (advancedFieldKeys.includes(field) || field === 'id') {
      setAdvancedOpen(true);
      requestAnimationFrame(() => {
        const target = document.getElementById('asset-field-' + field);
        target?.focus();
        target?.scrollIntoView({ block: 'nearest' });
      });
    } else {
      document.getElementById('asset-field-' + field)?.focus();
    }
  };

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    setFieldErrors({});
    try {
      if (!original) {
        const trimmedId = id.trim();
        const idPrefix = type + ':';
        if (!trimmedId || trimmedId === idPrefix || !trimmedId.startsWith(idPrefix)) {
          setFieldErrors({
            id:
              !trimmedId || trimmedId === idPrefix
                ? t('请填写有效的对象 ID')
                : t('对象 ID 需以当前类型前缀开头：') + idPrefix,
          });
          focusField('id');
          setBusy(false);
          return;
        }
      }
      const fields: Record<string, any> = {};
      for (const field of fieldsList) {
        let value = values[field];
        if (value === '' && !original) continue;
        if (field.endsWith('_json') && typeof value === 'string' && value) {
          try {
            value = JSON.parse(value);
          } catch {
            setFieldErrors({ [field]: t('请输入有效 JSON') });
            focusField(field);
            setBusy(false);
            return;
          }
        }
        if (['port', 'vlan_id'].includes(field) && value !== '') value = Number(value);
        if (field === 'pinned') value = Number(Boolean(value));
        fields[field] = value === '' ? null : value;
      }
      if (isMonitor) fields.monitor = monitorPayload(new FormData(event.currentTarget));
      const common: Record<string, string> = {};
      for (const field of ['status', 'source', 'confidence']) {
        if (values[field]) common[field] = values[field];
      }
      const extra: Record<string, string[]> = {};
      if (type === 'host') {
        if (!original || JSON.stringify(aliases) !== JSON.stringify(original.aliases || [])) {
          extra.aliases = aliases;
        }
        if (!original || JSON.stringify(tags) !== JSON.stringify(original.tags || [])) {
          extra.tags = tags;
        }
      }
      if (original) {
        await api('/api/assets/' + encodeURIComponent(original.id), {
          method: 'PATCH',
          body: JSON.stringify({
            rev: original.rev,
            patch: { name: name.trim(), fields, ...common, ...extra },
            reason: reason.trim(),
          }),
        });
        close();
        open(original.id, type);
      } else {
        const object = { id: id.trim(), type, name: name.trim(), fields, ...common, ...extra };
        await api('/api/assets', {
          method: 'POST',
          body: JSON.stringify({ object, base_rev: 0, reason: reason.trim() }),
        });
        close();
        open(object.id, type);
      }
    } catch (e) {
      const field = (e as { fields?: { field: string; reason: string }[] })?.fields?.[0];
      const key = field?.field.split('.').pop();
      if (isMonitor && field && key && document.querySelector('.monitor-form #asset-field-' + CSS.escape(key))) {
        setFieldErrors({ [key]: field.reason });
        requestAnimationFrame(() => {
          focusField(key);
          document.getElementById('asset-field-' + key)?.scrollIntoView({ block: 'center' });
        });
      } else {
        setError(String(e instanceof Error ? e.message : e));
        requestAnimationFrame(() => document.getElementById('asset-form-error')?.focus());
      }
      setBusy(false);
    }
  };

  const renderLabelTitle = (labelText: string, isRequired = false) => (
    <span className="field-label-row">
      <span>{labelText}</span>
      {isRequired && <span className="required-tag">{t('必填')}</span>}
    </span>
  );

  const renderControl = (field: string) => {
    const selected = values[field] ?? '';
    const relation = relationType[field];
    const options = choiceValues(type, field);
    const isRelation = !!relation || ['from_id', 'to_id', 'target_id', 'via_json'].includes(field);
    const pool = relation ? related[relation] || [] : Object.values(related).flat();
    const required = requiredSet.has(field);
    const isMono = MONO_INPUT_FIELDS.has(field);
    const accessibility = {
      id: 'asset-field-' + field,
      'aria-invalid': Boolean(fieldErrors[field]) as boolean,
      'aria-describedby': fieldErrors[field] ? 'asset-error-' + field : undefined,
    };

    let multiple: string[] = [];
    if (field === 'via_json') {
      try {
        const value = typeof selected === 'string' && selected ? JSON.parse(selected) : selected;
        multiple = Array.isArray(value) ? value : [];
      } catch {
        multiple = [];
      }
    }

    if (isRelation) {
      return (
        <select
          {...accessibility}
          required={required}
          multiple={field === 'via_json'}
          size={field === 'via_json' ? 4 : undefined}
          value={field === 'via_json' ? multiple : selected}
          onChange={(event) =>
            set(
              field,
              field === 'via_json'
                ? [...event.target.selectedOptions].map((option) => option.value)
                : event.target.value
            )
          }
        >
          {field !== 'via_json' && <option value="">{t('请选择')}</option>}
          {pool
            .filter((asset) => asset.id !== original?.id)
            .filter((asset) => {
              const hosting = field === 'parent_host_id' || (field === 'host_id' && type === 'service');
              return !hosting || asset.fields?.kind !== '显示器';
            })
            .map((asset) => (
              <option value={asset.id} key={asset.id}>
                {asset.type === 'host'
                  ? asset.name +
                    ' · ' +
                    enumLabel('kind', asset.kind || asset.fields?.kind || '') +
                    ' · ' +
                    (asset.site_name || t('未归属站点'))
                  : t(types[asset.type] || asset.type) + ' · ' + asset.name}{' '}
                ({asset.id})
              </option>
            ))}
        </select>
      );
    }

    if (options) {
      return (
        <select
          {...accessibility}
          required={required}
          value={selected}
          disabled={field === 'kind' && type === 'host' && original?.fields?.kind === '显示器'}
          onChange={(event) => set(field, event.target.value)}
        >
          {(!required || (field === 'kind' && type === 'host')) && <option value="">{t('请选择')}</option>}
          {options.filter((value: string) => {
            if (field !== 'kind' || type !== 'host' || !original) return true;
            if (original.fields?.kind === '显示器') return value === '显示器';
            return value !== '显示器' || original.fields?.kind === '其他设备';
          }).map((value: string) => (
            <option value={value} key={value}>
              {enumLabel(field, value)}
            </option>
          ))}
        </select>
      );
    }

    if (field.endsWith('_json') || ['description', 'note', 'body_md'].includes(field)) {
      return (
        <textarea
          {...accessibility}
          className={isMono ? 'mono' : undefined}
          required={required}
          value={typeof selected === 'object' ? JSON.stringify(selected) : selected}
          onChange={(event) => set(field, event.target.value)}
        />
      );
    }

    if (field === 'pinned') {
      return (
        <input
          {...accessibility}
          type="checkbox"
          checked={Boolean(selected)}
          onChange={(event) => set(field, event.target.checked)}
        />
      );
    }

    return (
      <input
        {...accessibility}
        className={isMono ? 'mono' : undefined}
        type={['port', 'vlan_id'].includes(field) ? 'number' : 'text'}
        required={required}
        value={selected}
        onChange={(event) => set(field, event.target.value)}
      />
    );
  };

  const renderField = (field: string) => {
    const isRequired = requiredSet.has(field);
    const labelText = t(fieldZh[field] || field);
    return (
      <label key={field} className={field === 'pinned' ? 'check-row' : undefined}>
        {field === 'pinned' ? (
          <>
            {renderControl(field)}
            <span>{labelText}</span>
          </>
        ) : (
          <>
            {renderLabelTitle(labelText, isRequired)}
            {renderControl(field)}
          </>
        )}
        {fieldErrors[field] && (
          <span id={'asset-error-' + field} className="field-error" role="alert">
            {fieldErrors[field]}
          </span>
        )}
      </label>
    );
  };

  return (
    <Dialog.Root
      open
      onOpenChange={(isOpen) => {
        if (!isOpen) void dismiss();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="modal-backdrop" />
        <Dialog.Content className="modal radix-modal">
          <Dialog.Close className="modal-close" aria-label={t('关闭')}>
            ×
          </Dialog.Close>
          <Dialog.Title asChild>
            <h2>{t((original ? '编辑' : '新建') + (types[type] || type))}</h2>
          </Dialog.Title>
          {loading ? (
            <div className="notice">{t('正在加载…')}</div>
          ) : (
            <form className="asset-form" onChange={() => { dirty.current = true; }} onSubmit={submit} aria-busy={busy}>
              <div className="asset-form-fields">
                <fieldset className="form-section" data-section="basic">
                  <legend>{t('基本信息')}</legend>
                  <label>
                    {renderLabelTitle(t('名称'), true)}
                    <input
                      id="asset-field-name"
                      value={name}
                      onChange={(event) => {
                        const value = event.target.value;
                        setName(value);
                        if (!idEdited) {
                          clearFieldError('id');
                          setId(type + ':' + slug(value));
                        }
                      }}
                      required
                    />
                  </label>
                  {basicFieldKeys.map(renderField)}
                  {type === 'host' &&
                    (['aliases', 'tags'] as const).map((field) => {
                      const items = field === 'aliases' ? aliases : tags;
                      const draft = field === 'aliases' ? aliasDraft : tagDraft;
                      const setDraft = field === 'aliases' ? setAliasDraft : setTagDraft;
                      const setItems = field === 'aliases' ? setAliases : setTags;
                      const add = () => {
                        const value = draft.trim();
                        if (value && !items.includes(value)) setItems([...items, value]);
                        setDraft('');
                      };
                      return (
                        <label key={field}>
                          {renderLabelTitle(t(field === 'aliases' ? '别名' : '标签'))}
                          {items.length > 0 && (
                            <span className="multi-values">
                              {items.map((value) => (
                                <span className="tag" key={value}>
                                  {value}{' '}
                                  <button
                                    type="button"
                                    aria-label={t('删除') + ' ' + value}
                                    onClick={() => setItems(items.filter((item) => item !== value))}
                                  >
                                    ×
                                  </button>
                                </span>
                              ))}
                            </span>
                          )}
                          <input
                            value={draft}
                            onChange={(event) => setDraft(event.target.value)}
                            onKeyDown={(event) => {
                              if (event.key === 'Enter' || event.key === ',') {
                                event.preventDefault();
                                add();
                              }
                            }}
                            onBlur={add}
                            placeholder={t('输入后按回车添加')}
                          />
                        </label>
                      );
                    })}
                </fieldset>

                {relationFieldKeys.length > 0 && (
                  <fieldset className="form-section" data-section="relations">
                    <legend>{t('位置与归属')}</legend>
                    {relationFieldKeys.map(renderField)}
                  </fieldset>
                )}

                {isMonitor && (
                  <MonitorForm
                    en={en}
                    original={original?.fields?.monitor}
                    errors={fieldErrors}
                    clear={clearFieldError}
                  />
                )}

                <details
                  className="form-advanced"
                  data-section="advanced"
                  open={advancedOpen}
                  onToggle={(event) => setAdvancedOpen(event.currentTarget.open)}
                >
                  <summary>
                    <span>{t('进阶设置')}</span>
                    {!original && <span className="form-advanced-id mono">{id}</span>}
                  </summary>
                  <div className="form-advanced-body">
                    {!original && (
                      <label>
                        {renderLabelTitle(t('ID（可修改）'), true)}
                        <input
                          id="asset-field-id"
                          className="mono"
                          value={id}
                          aria-required="true"
                          aria-invalid={Boolean(fieldErrors.id)}
                          aria-describedby={fieldErrors.id ? 'asset-error-id' : undefined}
                          onChange={(event) => {
                            clearFieldError('id');
                            setId(event.target.value);
                            setIdEdited(true);
                          }}
                        />
                        {fieldErrors.id && (
                          <span id="asset-error-id" className="field-error" role="alert">
                            {fieldErrors.id}
                          </span>
                        )}
                      </label>
                    )}
                    {advancedFieldKeys.map(renderField)}
                    {['status', 'source', 'confidence'].map(renderField)}
                  </div>
                </details>

                <div className="form-reason-section">
                  <label>
                    {renderLabelTitle(t('操作原因'), true)}
                    <input
                      id="asset-field-reason"
                      required
                      value={reason}
                      placeholder={t('例如：登记新主机、更新服务配置')}
                      onChange={(event) => setReason(event.target.value)}
                    />
                  </label>
                </div>

                {error && (
                  <div className="error" role="alert" id="asset-form-error" tabIndex={-1}>
                    {error}
                  </div>
                )}
              </div>

              <div className="modal-actions">
                <Button type="button" variant="ghost" className="ghost" onClick={dismiss}>
                  {t('取消')}
                </Button>
                <Button type="submit" loading={busy}>
                  {t(original ? '保存修改' : '创建')}
                </Button>
              </div>
            </form>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
