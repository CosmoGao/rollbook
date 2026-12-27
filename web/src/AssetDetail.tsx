import React, { useEffect, useRef, useState } from 'react';
import { createRoot, Root } from 'react-dom/client';
import * as Dialog from '@radix-ui/react-dialog';
import { MoreHorizontal } from 'lucide-react';
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import { deviceStatus, monitorLabel } from './monitor-fields';
import { MonitorRows } from './Monitor';
import { HostParts } from './PartMoves';
import { DeleteGroupForm } from './DeleteGroupForm';
import { Button } from './components/ui/button';
import { Badge, StatusBadge } from './components/ui/badge';
import { CopyButton } from './components/ui/copy-button';
import { DropdownMenu, DropdownMenuSeparator } from './components/ui/dropdown-menu';
import { openPrompt } from './components/ui/dialog-service';
import { showToast } from './components/ui/toast';
import { formFields, openAssetForm } from './AssetForm';
import { mountFlow, unmountFlow } from './Flow.jsx';
import { formatDateTime } from './lib/format';
import { actionLabel, actionTone, fieldLabel } from './lib/field-labels';

type Asset = {
  id: string;
  type: string;
  name: string;
  rev: number;
  status?: string;
  warranty_expires?: string;
  fields?: Record<string, any>;
  [key: string]: any;
};
type API = <T>(path: string, options?: RequestInit) => Promise<T>;
type Props = {
  id: string;
  type?: string;
  api: API;
  t: (value: string) => string;
  enumLabel: (field: string, value: string) => string;
  types: Record<string, string>;
  open: (id: string, type?: string) => void;
  navigate: (view: string) => void;
};
let root: Root | undefined;

export function unmountDetail() {
  unmountFlow();
  if (root) {
    root.unmount();
    root = undefined;
  }
}

export function mountDetail(target: Element, props: Props) {
  unmountDetail();
  root = createRoot(target);
  root.render(<Detail {...props} />);
}

const fmt = (value: any) =>
  value == null || value === '' ? '—' : typeof value === 'object' ? JSON.stringify(value) : String(value);

const viaIDs = (value: any): string[] => {
  try {
    const parsed = typeof value === 'string' ? JSON.parse(value) : value;
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
};

const safeLink = (value: any) => {
  try {
    const url = new URL(String(value));
    return ['http:', 'https:'].includes(url.protocol) && url.host ? url.href : null;
  } catch {
    return null;
  }
};

const TIME_FIELDS = new Set(['created_at', 'updated_at', 'verified_at', 'checked_at', 'expires_at']);
const MONO_FIELDS = new Set([
  'id',
  'rev',
  'address',
  'cidr',
  'gateway',
  'dhcp_range',
  'mac',
  'port',
  'bind',
  'vlan_id',
  'public_ipv4_addr',
  'public_ipv6',
  'ddns',
  'current_version',
  'latest_version',
  'os_version',
  'config_path',
  'url',
  'mgmt_url',
  'docs_url',
  'latest_url',
  'host_id',
  'service_id',
  'network_id',
  'location_id',
  'parent_id',
  'parent_host_id',
  'uplink_id',
  'router_id',
  'edge_device_id',
  'from_id',
  'to_id',
  'target_id',
  'item_ref',
  'eol_date',
  '宿主IP',
]);

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="section">
      <div className="section-header">
        <h2>{title}</h2>
      </div>
      {children}
    </section>
  );
}

function Modal({
  title,
  close,
  busy,
  children,
}: {
  title: string;
  close: () => void;
  busy: boolean;
  children: React.ReactNode;
}) {
  const en = document.documentElement.lang.startsWith('en');
  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open && !busy) close();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="modal-backdrop" />
        <Dialog.Content
          className="modal radix-modal"
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            document.querySelector<HTMLButtonElement>('.detail-more-trigger')?.focus();
          }}
        >
          <Dialog.Close disabled={busy} className="modal-close" aria-label={en ? 'Close' : '关闭'}>
            ×
          </Dialog.Close>
          <Dialog.Title asChild>
            <h2>{title}</h2>
          </Dialog.Title>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function Detail(props: Props) {
  const { id, api, t, enumLabel, types, open, navigate } = props;
  const en = document.documentElement.lang.startsWith('en');
  const [object, setObject] = useState<Asset | null>(null);
  const [detail, setDetail] = useState<any>(null);
  const [extra, setExtra] = useState<any>(null);
  const [related, setRelated] = useState<Record<string, Asset>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [version, setVersion] = useState(0);
  const [moreOpen, setMoreOpen] = useState(false);
  const [dialog, setDialog] = useState('');
  const [deleteStep, setDeleteStep] = useState<1 | 2>(1);
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [noteKind, setNoteKind] = useState('运维笔记');
  const [options, setOptions] = useState<Record<string, boolean>>({});
  const [preview, setPreview] = useState<any>(null);
  const [impact, setImpact] = useState<any>(null);
  const [physicalImpact, setPhysicalImpact] = useState<any>(null);
  const [physicalHost, setPhysicalHost] = useState<Asset | null>(null);
  const [hierarchy, setHierarchy] = useState<Asset[]>([]);
  const [viaNames, setViaNames] = useState<Record<string, string>>({});
  const [operation, setOperation] = useState('');
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState<'graph' | 'access'>('graph');
  const [topologyError, setTopologyError] = useState('');
  const canvas = useRef<HTMLDivElement>(null);
  const deleteCancelRef = useRef<HTMLButtonElement>(null);
  const refresh = () => setVersion((value) => value + 1);

  useEffect(() => {
    if (dialog === 'delete' && deleteStep === 2) {
      // 破坏性二步确认默认聚焦取消按钮
      deleteCancelRef.current?.focus();
    }
  }, [dialog, deleteStep]);

  useEffect(() => {
    let live = true;
    setLoading(true);
    setError('');
    Promise.all([
      api<Asset>('/api/assets/' + encodeURIComponent(id)),
      api<any>('/api/assets/' + encodeURIComponent(id) + '/detail'),
    ])
      .then(async ([asset, info]) => {
        let more: any = null;
        let objects: Asset[] = [];
        if (asset.type === 'service') more = await api('/api/services/' + encodeURIComponent(id));
        else if (asset.type === 'location' && asset.fields?.kind === '站点')
          more = await api('/api/sites/' + encodeURIComponent(id));
        else if (['host', 'network'].includes(asset.type))
          more = await api(
            '/api/' + (asset.type === 'host' ? 'hosts' : 'networks') + '/' + encodeURIComponent(id) + '/inventory'
          );
        if (asset.type === 'location' || ['host', 'network'].includes(asset.type)) {
          const ids = [
            ...(more?.uplinks || []),
            ...(more?.networks || []),
            ...(more?.routers || []),
            ...(more?.hosts || []),
            ...(more?.services || []),
            ...(more?.ips || []),
            ...(more?.router_id ? [more.router_id] : []),
          ];
          objects = await Promise.all(
            [...new Set<string>(ids)].map((value) => api<Asset>('/api/assets/' + encodeURIComponent(value)))
          );
        }
        const chain: Asset[] = [];
        const visited = new Set<string>([asset.id]);
        let next = asset.type === 'service' ? more?.host?.id : asset.type === 'host' ? asset.fields?.parent_host_id : null;
        while (next && !visited.has(next) && chain.length < 32) {
          visited.add(next);
          let parent: Asset;
          try {
            parent = await api<Asset>('/api/assets/' + encodeURIComponent(next));
          } catch {
            break;
          }
          chain.unshift(parent);
          next = parent.fields?.parent_host_id;
        }
        const locationID =
          asset.type === 'location'
            ? asset.fields?.parent_id
            : (asset.type === 'service' ? more?.host : asset)?.fields?.location_id;
        if (locationID) {
          const locs: Asset[] = [];
          next = locationID;
          while (next && !visited.has(next) && locs.length < 32) {
            visited.add(next);
            let parent: Asset;
            try {
              parent = await api<Asset>('/api/assets/' + encodeURIComponent(next));
            } catch {
              break;
            }
            locs.unshift(parent);
            next = parent.fields?.parent_id;
          }
          chain.unshift(...locs);
        }
        const via = [
          ...new Set<string>([
            ...(more?.endpoints || []).flatMap((endpoint: Asset) => viaIDs(endpoint.fields?.via_json)),
            ...(more?.dependencies || [])
              .filter((dependency: Asset) => dependency.fields?.from_id === id)
              .map((dependency: Asset) => dependency.fields?.to_id)
              .filter(Boolean),
          ]),
        ];
        const names: Record<string, string> = {};
        await Promise.all(
          via.map(async (value) => {
            try {
              names[value] = (await api<Asset>('/api/assets/' + encodeURIComponent(value))).name;
            } catch {
              names[value] = value;
            }
          })
        );
        let impactData: any = null;
        if (!asset.fields?.monitor && ['host', 'service'].includes(asset.type)) {
          try {
            impactData = await api(
              '/api/' + (asset.type === 'host' ? 'hosts' : 'services') + '/' + encodeURIComponent(id) + '/impact?recursive=1'
            );
          } catch {}
        }
        const ancestor =
          asset.type === 'service'
            ? [...chain].reverse().find((item) => item.type === 'host' && ['物理机', 'NAS'].includes(item.fields?.kind))
            : undefined;
        let ancestorImpact: any = null;
        if (ancestor) {
          try {
            ancestorImpact = await api('/api/hosts/' + encodeURIComponent(ancestor.id) + '/impact?recursive=1');
          } catch {}
        }
        if (live) {
          setPhysicalHost(ancestor || null);
          setPhysicalImpact(ancestorImpact);
          setObject(asset);
          setDetail(info);
          setExtra(more);
          setRelated(Object.fromEntries(objects.map((value) => [value.id, value])));
          setHierarchy(chain);
          setViaNames(names);
          setImpact(impactData);
          setLoading(false);
        }
      })
      .catch((e) => {
        if (live) {
          setError(String(e instanceof Error ? e.message : e));
          setLoading(false);
        }
      });
    return () => {
      live = false;
    };
  }, [id, version]);

  useEffect(() => {
    if (!object || object.fields?.monitor || !['host', 'service'].includes(object.type)) return;
    let live = true;
    unmountFlow();
    setTopologyError('');
    const base = '/api/' + (object.type === 'host' ? 'hosts' : 'services') + '/' + encodeURIComponent(id) + '/topology';
    api<any>(base + (view === 'access' ? '?view=access&depth=1' : '?depth=1'))
      .then((graph) => {
        if (live && canvas.current) {
          const edges = (graph.edges || []).filter((edge: any) => edge.from === id || edge.to === id);
          const nodes = new Set([id, ...edges.flatMap((edge: any) => [edge.from, edge.to])]);
          mountFlow(
            canvas.current,
            {
              ...graph,
              edges,
              nodes: [...nodes],
              details: (graph.details || []).filter((node: any) => nodes.has(node.id)),
            },
            open,
            view === 'access' ? 'LR' : 'TB'
          );
        }
      })
      .catch((e) => {
        if (live) setTopologyError(String(e));
      });
    return () => {
      live = false;
      unmountFlow();
    };
  }, [object?.id, view, version]);

  const close = () => {
    setDialog('');
    setDeleteStep(1);
    setReason('');
    setNote('');
    setBusy(false);
    setError('');
  };

  const run = async (task: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await task();
      close();
      refresh();
    } catch (e) {
      setError(String(e instanceof Error ? e.message : e));
      setBusy(false);
    }
  };

  const verify = async () => {
    if (!object) return;
    const value = await openPrompt({
      title: t('标记核实'),
      description: `${object.name} (${object.id})`,
      label: t('核实原因'),
      placeholder: t('核实原因'),
      required: true,
      confirmLabel: t('确认核实'),
      cancelLabel: t('取消'),
      presets: en
        ? ['Routine inspection', 'On-site verification', 'Change review']
        : ['例行巡检', '现场核实', '变更复核'],
    });
    if (!value) return;
    await run(async () => {
      await api('/api/assets/' + encodeURIComponent(id) + '/verify', {
        method: 'POST',
        body: JSON.stringify({ rev: object.rev, reason: value }),
      });
      showToast({ message: t('已核实'), tone: 'success' });
    });
  };

  const startOffline = async () => {
    setError('');
    try {
      const result = await api<any>('/api/hosts/' + encodeURIComponent(id) + '/offline');
      setPreview(result.preview);
      setImpact(result.preview?.impact || impact);
      setOperation(result.operation_id || '');
      setOptions({});
      setDialog(object?.status === '停用' ? 'restore' : 'offline');
    } catch (e) {
      setError(String(e));
    }
  };

  const act = () => {
    if (!object) return;
    if (dialog === 'delete') {
      if (deleteStep === 1) {
        if (!reason.trim()) return;
        setError('');
        setDeleteStep(2);
        return;
      }
      void run(async () => {
        await api('/api/assets/' + encodeURIComponent(id), {
          method: 'DELETE',
          body: JSON.stringify({ rev: object.rev, reason: reason.trim() }),
        });
        navigate('assets');
      });
    } else if (dialog === 'note') {
      void run(() =>
        api('/api/notes', {
          method: 'POST',
          body: JSON.stringify({ id, rev: object.rev, kind: noteKind, body_md: note, reason }),
        })
      );
    } else if (dialog === 'offline') {
      void run(() =>
        api('/api/hosts/' + encodeURIComponent(id) + '/offline', {
          method: 'POST',
          body: JSON.stringify({ rev: object.rev, reason, options }),
        })
      );
    } else if (dialog === 'restore') {
      void run(() =>
        api('/api/hosts/' + encodeURIComponent(id) + '/restore', {
          method: 'POST',
          body: JSON.stringify({ operation_id: operation, reason }),
        })
      );
    }
  };

  const rows = (fields: Record<string, any>, type: string) =>
    Object.entries(fields || {})
      .filter(([key, value]) => !(fields.monitor && key === 'resources_json' && value === '{}'))
      .filter(([key, value]) => !['fields', 'aliases', 'tags', 'monitor'].includes(key) && value != null && value !== '')
      .map(([key, value]) => {
        const text =
          key === 'via_json'
            ? viaIDs(value)
                .map((vid) => viaNames[vid] || vid)
                .join(' → ') || '—'
            : fmt(value);
        const label =
          (key === 'kind' && ['location', 'host', 'endpoint', 'note'].includes(type)) ||
          ['status', 'source', 'confidence', 'assign', 'net_role', 'public_ipv4'].includes(key)
            ? enumLabel(key, text)
            : text;
        const href = ['url', 'mgmt_url', 'docs_url', 'latest_url'].includes(key) ? safeLink(value) : null;
        const isTime = TIME_FIELDS.has(key) && typeof value === 'string';
        const isMono = MONO_FIELDS.has(key);
        const copyable = ['address', 'cidr', 'url', 'mgmt_url', 'docs_url', 'latest_url', '宿主IP', 'id'].includes(key);
        return (
          <div className="kv" key={key}>
            <span>{fieldLabel(key, en)}</span>
            <span className="field-value">
              {href ? (
                <a href={href} target="_blank" rel="noopener noreferrer" className="mono">
                  {label}
                </a>
              ) : isTime ? (
                <time dateTime={value} title={value} className="mono">
                  {formatDateTime(value, en)}
                </time>
              ) : (
                <span className={isMono ? 'mono' : undefined}>{label}</span>
              )}
              {copyable && text !== '—' && (
                <CopyButton
                  value={text}
                  en={en}
                  iconOnly
                  ariaLabel={t('复制') + ' ' + text}
                />
              )}
            </span>
          </div>
        );
      });

  const list = (title: string, items: any[], description?: (value: Asset) => React.ReactNode) => (
    <Section title={t(title)}>
      {items?.length ? (
        items.map((item, index) => {
          const asset = typeof item === 'string' ? related[item] : item;
          if (!asset) return null;
          const titleText =
            asset.type === 'change'
              ? String(asset.fields?.reason || '').trim() ||
                actionLabel(String(asset.fields?.action || asset.name || ''), en)
              : asset.name || asset.id;
          return (
            <div className="row" key={asset.id || index}>
              <div className="row-main">
                <strong>{titleText}</strong>
                <small>{description?.(asset) || <span className="mono">{asset.id}</span>}</small>
              </div>
              <div className="controls">
                {asset.type === 'ip' && asset.fields?.address && (
                  <CopyButton
                    value={asset.fields.address}
                    en={en}
                    iconOnly
                    ariaLabel={t('复制') + ' ' + asset.fields.address}
                  />
                )}
                <Button variant="link" size="compact" onClick={() => open(asset.id, asset.type)}>
                  {t('查看')}
                </Button>
              </div>
            </div>
          );
        })
      ) : (
        <div className="empty">{t('暂无记录')}</div>
      )}
    </Section>
  );

  const markdown = (value: string) => {
    const html = DOMPurify.sanitize(marked.parse(value || '', { async: false }) as string, {
      FORBID_TAGS: ['img', 'iframe', 'form', 'input', 'button', 'style', 'svg', 'math'],
    });
    const doc = new DOMParser().parseFromString(html, 'text/html');
    for (const link of doc.querySelectorAll('a')) {
      const href = safeLink(link.getAttribute('href'));
      if (!href) link.replaceWith(document.createTextNode(link.textContent));
      else {
        link.href = href;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
      }
    }
    return doc.body.innerHTML;
  };

  if (loading) return <div className="notice">{t('正在加载…')}</div>;
  if (!object) return <div className="error">{error}</div>;

  const pick = (ids: string[]) => ids?.map((value) => related[value]).filter(Boolean) || [];
  const physicalHostIDs = new Set<string>(
    [physicalHost?.id, ...(physicalImpact?.hosts || []).map((item: any) => item.object?.id)].filter(Boolean)
  );
  const physicalServices = (physicalImpact?.services || []).filter((item: any) =>
    physicalHostIDs.has(item.object?.fields?.host_id)
  );
  const physicalDependents = (physicalImpact?.services || []).filter(
    (item: any) => !physicalHostIDs.has(item.object?.fields?.host_id)
  );
  const affectedHostIDs = new Set<string>([
    object.id,
    ...(impact?.hosts || []).map((item: any) => item.object?.id),
  ]);
  const hostedServices = (impact?.services || []).filter((item: any) =>
    affectedHostIDs.has(item.object?.fields?.host_id)
  );
  const outsideDependents = (impact?.services || []).filter(
    (item: any) => !affectedHostIDs.has(item.object?.fields?.host_id)
  );

  const statusValue = object.status || '在用';
  const monitor = object.fields?.monitor;
  const statusText = object.retired_at ? (en ? 'Retired' : '已退役') : enumLabel('status', statusValue);

  return (
    <>
      <div className="hero detail-hero">
        <nav className="detail-breadcrumb" aria-label={t('资产详情')}>
          <button type="button" onClick={() => navigate('assets')}>
            {t('资产')}
          </button>
          <span>/</span>
          <button
            type="button"
            onClick={() =>
              navigate(
                object.type === 'host'
                  ? 'hosts'
                  : object.type === 'network'
                    ? 'networks'
                    : object.type === 'location'
                      ? 'sites'
                      : 'services'
              )
            }
          >
            {t(types[object.type] || object.type)}
          </button>
          {hierarchy.map((parent) => (
            <React.Fragment key={parent.id}>
              <span>/</span>
              <button type="button" onClick={() => open(parent.id, parent.type)}>
                {parent.name}
              </button>
            </React.Fragment>
          ))}
          <span>/</span>
          <span aria-current="page">{object.name || id}</span>
        </nav>
        <div className="detail-header-bar">
          <div className="detail-header-main">
            <div className="detail-title-row">
              <h1>
                {object.type === 'change'
                  ? actionLabel(String(object.fields?.action || object.name || ''), en)
                  : object.name || id}
              </h1>
              <Badge tone="selected">{t(types[object.type] || object.type)}</Badge>
              <StatusBadge {...deviceStatus(monitor, statusValue, statusText, en)} />
            </div>
            <div className="detail-id-row">
              <span className="muted mono detail-id">{id}</span>
              <CopyButton value={id} en={en} iconOnly ariaLabel={t('复制') + ' ' + id} />
            </div>
            {object.type === 'host' && (
              <p className="muted detail-host-summary">
                {[
                  enumLabel('kind', object.fields?.kind),
                  object.fields?.model || '—',
                  (monitor && hierarchy.find((a) => a.id === object.fields?.location_id)?.name) ||
                    object.site_name || object.fields?.location_id || t('未归属站点'),
                  [object.aliases?.join('、'), object.tags?.join('、')].filter(Boolean).join(' '),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            )}
          </div>
          <div className="controls detail-actions">
            {formFields[object.type] && object.type !== 'note' && (
              <Button
                onClick={() => openAssetForm(object.type, object, api, t, enumLabel, types, open)}
              >
                {t('编辑')}
              </Button>
            )}
            {object.type === 'host' && !monitor && (
              <>
                <Button
                  variant="outline"
                  onClick={() =>
                    openAssetForm('service', null, api, t, enumLabel, types, open, { host_id: object.id })
                  }
                >
                  {t('加服务')}
                </Button>
                <Button
                  variant="outline"
                  onClick={() =>
                    openAssetForm('ip', null, api, t, enumLabel, types, open, { host_id: object.id })
                  }
                >
                  {t('加 IP')}
                </Button>
              </>
            )}
            <DropdownMenu
              open={moreOpen}
              onOpenChange={setMoreOpen}
              className="detail-more-menu"
              menuClassName="detail-more-popover"
              triggerClassName="ui-button ui-button-outline detail-more-trigger"
              triggerLabel={t('更多操作')}
              triggerContent={
                <>
                  <span>{t('更多')}</span>
                  <MoreHorizontal size={16} aria-hidden="true" />
                </>
              }
              align="right"
            >
              <button
                type="button"
                role="menuitem"
                className="dropdown-item"
                onClick={() => {
                  setMoreOpen(false);
                  void verify();
                }}
              >
                {t('标记核实')}
              </button>
              <button
                type="button"
                role="menuitem"
                className="dropdown-item"
                onClick={() => {
                  setMoreOpen(false);
                  setDialog('note');
                }}
              >
                {t('加笔记')}
              </button>
              {object.type === 'host' && !object.retired_at && (
                <button
                  type="button"
                  role="menuitem"
                  className="dropdown-item"
                  onClick={() => {
                    setMoreOpen(false);
                    void startOffline();
                  }}
                >
                  {t(object.status === '停用' ? '恢复设备/实例' : '停用设备/实例')}
                </button>
              )}
              {!monitor && (
                <>
                  <DropdownMenuSeparator />
                  <button
                    type="button"
                    role="menuitem"
                    className="dropdown-item dropdown-item-danger"
                    onClick={() => {
                      setMoreOpen(false);
                      setDeleteStep(1);
                      setError('');
                      setDialog('delete');
                    }}
                  >
                    {t('删除')}
                  </button>
                </>
              )}
            </DropdownMenu>
          </div>
        </div>
      </div>
      {error && !dialog && <div className="error">{error}</div>}
      {!monitor && ['host', 'service'].includes(object.type) && (
        <div className="detail-first-screen">
          <div className="detail-grid">
            <Section title={t('访问方式')}>
              {object.type === 'service' ? (
                extra?.endpoints?.length ? (
                  extra.endpoints.map((item: Asset) => (
                    <div className="access-item" key={item.id}>
                      <strong>{item.name}</strong>
                      <div className="access-url">
                        {safeLink(item.fields?.url) ? (
                          <a
                            href={safeLink(item.fields?.url)!}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="mono"
                          >
                            {item.fields?.url}
                          </a>
                        ) : (
                          <span className="mono">{fmt(item.fields?.url)}</span>
                        )}
                        {item.fields?.url && (
                          <CopyButton
                            value={String(item.fields.url)}
                            en={en}
                            iconOnly
                            ariaLabel={t('复制') + ' ' + String(item.fields.url)}
                          />
                        )}
                      </div>
                      <small>
                        {viaIDs(item.fields?.via_json)
                          .map((value) => viaNames[value] || value)
                          .join(' → ')}
                      </small>
                    </div>
                  ))
                ) : (
                  <p className="muted">{t('暂无访问入口')}</p>
                )
              ) : (
                <div className="access-url">
                  {safeLink(object.fields?.mgmt_url) ? (
                    <>
                      <a
                        href={safeLink(object.fields?.mgmt_url)!}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mono"
                      >
                        {object.fields?.mgmt_url}
                      </a>
                      <CopyButton
                        value={String(object.fields?.mgmt_url || '')}
                        en={en}
                        iconOnly
                        ariaLabel={t('复制') + ' ' + String(object.fields?.mgmt_url || '')}
                      />
                    </>
                  ) : (
                    <p>{t('查看关联服务与入口')}</p>
                  )}
                </div>
              )}
              <Button variant="outline" onClick={() => setView('access')}>
                {t('查看访问链')}
              </Button>
            </Section>
            <Section title={t('部署与依赖')}>
              <p>
                {t('宿主链')}：
                {hierarchy
                  .filter((item) => item.type === 'host')
                  .map((item) => item.name)
                  .join(' → ') || '—'}
              </p>
              {object.type === 'service' && (
                <p>
                  {t('依赖')}：
                  {(extra?.dependencies || [])
                    .filter((item: Asset) => item.fields?.from_id === id)
                    .map((item: Asset) => viaNames[item.fields?.to_id] || item.fields?.to_id)
                    .join('、') || '—'}
                </p>
              )}
            </Section>
          </div>
          <Section title={t('影响面')}>
            {object.type === 'service' ? (
              <div className="impact-scenarios">
                <div className="impact-scenario">
                  <h3>{t('本服务停机')}</h3>
                  <p>
                    {t('直接入口不可用')}：
                    {(impact?.endpoints || []).map((item: any) => item.object?.name).join('、') || t('无')}
                  </p>
                  <p>
                    {t('依赖此服务，需评估')}：
                    {(impact?.services || []).map((item: any) => item.object?.name).join('、') || t('无')}
                  </p>
                </div>
                <div className="impact-scenario">
                  <h3>
                    {t('上层物理机停机')}
                    {physicalHost ? ' · ' + physicalHost.name : ''}
                  </h3>
                  {physicalHost ? (
                    <>
                      <p>
                        {t('子主机中断')}：<span className="mono">{physicalImpact?.hosts?.length || 0}</span> ·{' '}
                        {t('服务中断')}：<span className="mono">{physicalServices.length}</span> ·{' '}
                        {t('入口受影响')}：<span className="mono">{physicalImpact?.endpoints?.length || 0}</span>
                      </p>
                      <p>
                        {(physicalImpact?.hosts || []).map((item: any) => item.object?.name).join('、') ||
                          physicalHost.name}
                      </p>
                      {physicalDependents.length > 0 && (
                        <p>
                          {t('外部依赖需评估')}：
                          {physicalDependents.map((item: any) => item.object?.name).join('、')}
                        </p>
                      )}
                    </>
                  ) : (
                    <p>{t('未找到上层物理机')}</p>
                  )}
                </div>
              </div>
            ) : (
              <>
                <div className="impact-summary">
                  {(['hosts', 'services', 'endpoints'] as const).map((key, index) => (
                    <div key={key}>
                      <strong className="mono">
                        {key === 'services' ? hostedServices.length : impact?.[key]?.length || 0}
                      </strong>
                      <span>{t(['子主机', '服务', '入口'][index])}</span>
                    </div>
                  ))}
                </div>
                {!!outsideDependents.length && (
                  <p>
                    {t('外部依赖需评估')}：{outsideDependents.map((item: any) => item.object?.name).join('、')}
                  </p>
                )}
                {!!impact?.hosts?.length && (
                  <div className="impact-hosts">
                    <h3>{t('子主机及其服务')}</h3>
                    {impact.hosts.map((item: any) => {
                      const hosted = (impact?.services || []).filter(
                        (service: any) => service.object?.fields?.host_id === item.object?.id
                      );
                      return (
                        <div className="impact-host-row" key={item.object.id}>
                          <button type="button" onClick={() => open(item.object.id, 'host')}>
                            {item.object.name}
                          </button>
                          <span>
                            {hosted.length
                              ? hosted.map((service: any) => (
                                  <button
                                    type="button"
                                    key={service.object.id}
                                    onClick={() => open(service.object.id, 'service')}
                                  >
                                    {service.object.name}
                                  </button>
                                ))
                              : t('暂无服务')}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            )}
          </Section>
          <Button
            variant="outline"
            onClick={() => {
              const params = new URLSearchParams({ focus: id, view: 'impact' });
              navigate('topology');
              history.replaceState({}, '', '/topology?' + params);
              window.dispatchEvent(new CustomEvent('rollbook:topology-focus', { detail: { id, view: 'impact' } }));
            }}
          >
            {t('在拓扑中聚焦')}
          </Button>
        </div>
      )}
      {monitor && (
        <div className="detail-grid">
          <Section title={monitorLabel('monitor', en)}>
            <MonitorRows en={en} monitor={monitor} />
          </Section>
          <Section title={en ? 'Purchase, warranty and replacement' : '采购、保修与更换'}>
            <MonitorRows en={en} monitor={monitor} expires={object.warranty_expires} plan />
            <a href={'/assets?tab=plans&as_of=' + (monitor.replace_on || '')}>{en ? 'Quarterly plans' : '季度更新清单'}</a>
          </Section>
        </div>
      )}
      {object.type === 'host' && !monitor && (
        <HostParts api={api} en={en} host={object} items={detail?.parts || []} open={open} refresh={refresh} />
      )}
      <details className="audit-details">
        <summary>{t('基本字段与审计信息')}</summary>
        <Section title={t('基本字段')}>{rows(object, object.type)}</Section>
      </details>
      {object.type === 'service' && (
        <>
          <Section title={t('服务信息')}>
            {rows(
              {
                ...object.fields,
                宿主: extra?.host?.name,
                宿主IP: (extra?.ips || []).map((item: Asset) => item.fields?.address).join('、') || '—',
              },
              object.type
            )}
          </Section>
          <div className="detail-grid">
            {list('端口', extra?.ports || [], (item) => (
              <>
                <span className="mono">
                  {fmt(item.fields?.bind)}:{fmt(item.fields?.port)}/{fmt(item.fields?.protocol)}
                </span>{' '}
                · {fmt(item.fields?.purpose)}
              </>
            ))}
            {list('访问入口', extra?.endpoints || [], (item) => (
              <>
                <span className="mono">{fmt(item.fields?.url)}</span> · {t('经由 ')}
                {viaIDs(item.fields?.via_json)
                  .map((value) => viaNames[value] || value)
                  .join(' → ') || '—'}
              </>
            ))}
          </div>
          {list('依赖', extra?.dependencies || [])}
          {list('版本', extra?.versions || [], (item) => (
            <>
              {t('当前 ')}
              <span className="mono">{fmt(item.fields?.current_version)}</span> · {t('最新 ')}
              <span className="mono">{fmt(item.fields?.latest_version)}</span> · {fmt(item.fields?.version_state)}
            </>
          ))}
        </>
      )}
      {object.type === 'location' && object.fields?.kind !== '站点' && (
        <Section title={t('资产信息')}>{rows(object.fields || {}, object.type)}</Section>
      )}
      {object.type === 'location' && object.fields?.kind === '站点' && (
        <>
          {pick(extra?.uplinks || []).map((item) => (
            <Section key={item.id} title={t('网络接入 · ') + item.name}>
              {rows(item.fields || {}, item.type)}
            </Section>
          ))}
          {list('网段', pick(extra?.networks || []), (item) => (
            <>
              <span className="mono">{fmt(item.fields?.cidr)}</span> · {t('网关')}{' '}
              <span className="mono">{fmt(item.fields?.gateway)}</span>
            </>
          ))}
          {list('路由器', pick(extra?.routers || []))}
          {list('主机', pick(extra?.hosts || []))}
        </>
      )}
      {['host', 'network'].includes(object.type) && (
        <>
          <Section title={t('资产信息')}>{rows(object.fields || {}, object.type)}</Section>
          {object.type === 'network' && extra?.router_id && list('路由器', pick([extra.router_id]))}
          {object.type === 'network' && extra?.occupancy && (
            <>
              <Section title={t('网段占用')}>
                <p>
                  <span className="mono">{extra.occupancy.cidr}</span> · {t('网关')}{' '}
                  <span className="mono">{extra.occupancy.gateway || '—'}</span> · DHCP{' '}
                  <span className="mono">{extra.occupancy.dhcp_range || '—'}</span>
                </p>
                <p className="occupancy-next-line">
                  <span>
                    {t('下一个可分配 IP')}：
                    <span className="mono">{extra.occupancy.next_available || t('无空闲地址')}</span>
                  </span>
                  {extra.occupancy.next_available && (
                    <CopyButton
                      value={extra.occupancy.next_available}
                      en={en}
                      iconOnly
                      ariaLabel={t('复制') + ' ' + extra.occupancy.next_available}
                    />
                  )}
                </p>
              </Section>
              <Section title={t('已用地址')}>
                {extra.occupancy.used?.map((item: any, index: number) => (
                  <div className="row occupancy-row" key={index}>
                    <span className="ip-copy-wrap">
                      <strong className="mono">{item.address}</strong>
                      <CopyButton
                        value={item.address}
                        en={en}
                        iconOnly
                        ariaLabel={t('复制') + ' ' + item.address}
                      />
                    </span>
                    <span className="mono muted">
                      {item.host_id} · {item.ip_id}
                    </span>
                    {item.conflict && <StatusBadge status="冲突" label={t('冲突')} className="tag conflict" />}
                  </div>
                ))}
              </Section>
              <Section title={t('空闲地址范围')}>
                {extra.occupancy.free?.length ? (
                  extra.occupancy.free.map((item: any, index: number) => (
                    <div className="row mono" key={index}>
                      {item.start === item.end ? item.start : `${item.start} – ${item.end}`}
                    </div>
                  ))
                ) : (
                  <div className="empty">{t('无空闲地址')}</div>
                )}
              </Section>
            </>
          )}
          {object.type === 'host' ? (
            <>
              {extra?.ips?.length ? (
                list('IP 地址', pick(extra.ips), (item) => <span className="mono">{fmt(item.fields?.address)}</span>)
              ) : !monitor && (
                <Section title={t('IP 地址')}>
                  <p className="muted">{t('未登记 IP')}</p>
                </Section>
              )}
              {!monitor && list('服务', pick(extra?.services || []))}
            </>
          ) : (
            list('主机', pick(extra?.hosts || []))
          )}
        </>
      )}
      {!monitor && ['host', 'service'].includes(object.type) && (
        <Section title={t('拓扑与访问链')}>
          <div className="controls topology-controls">
            <Button
              variant="outline"
              className={view === 'graph' ? 'selected' : ''}
              onClick={() => setView('graph')}
            >
              {t('分层拓扑')}
            </Button>
            <Button
              variant="outline"
              className={view === 'access' ? 'selected' : ''}
              onClick={() => setView('access')}
            >
              {t('访问链')}
            </Button>
          </div>
          {topologyError && <div className="error">{topologyError}</div>}
          <div ref={canvas} className="topology-canvas" />
        </Section>
      )}
      <Section title={t('笔记')}>
        {detail?.notes?.length ? (
          detail.notes.map((item: Asset, index: number) => (
            <article className="detail-entry" key={index}>
              <strong>
                {enumLabel('kind', item.fields?.kind)} · {item.fields?.author || item.created_by} ·{' '}
                <time dateTime={item.created_at} title={item.created_at} className="mono">
                  {formatDateTime(item.created_at, en)}
                </time>
              </strong>
              <div
                className="markdown"
                dangerouslySetInnerHTML={{ __html: markdown(item.fields?.body_md) }}
              />
            </article>
          ))
        ) : (
          <div className="empty">{t('暂无记录')}</div>
        )}
      </Section>
      {list('凭据引用', detail?.credentials || [], (item) => (
        <>
          <span className="mono">
            {fmt(item.fields?.vault)} / {fmt(item.fields?.item_ref)}
          </span>{' '}
          · {fmt(item.fields?.purpose)}
        </>
      ))}
      <details className="audit-details">
        <summary>{t('变更记录')}</summary>
        {list('变更记录', detail?.changes || [], (item) => {
          const action = String(item.fields?.action || item.name || '');
          return (
            <span className="detail-change-meta">
              <Badge tone={actionTone(action)}>{actionLabel(action, en)}</Badge>{' '}
              <span className="mono">{fmt(item.fields?.actor_key_name || item.fields?.actor)}</span> ·{' '}
              <time dateTime={item.created_at} title={item.created_at} className="mono">
                {formatDateTime(item.created_at, en)}
              </time>
            </span>
          );
        })}
      </details>
      {list('反向引用', detail?.referenced_by || [], (item) => `${t(types[item.type] || item.type)} · ${item.name}`)}
      {dialog === 'delete' && ['service', 'endpoint', 'port', 'version'].includes(object.type) ? (
        <Modal title={(en ? 'Delete' : '删除') + ' ' + object.name} close={close} busy={busy}>
          <DeleteGroupForm
            asset={object}
            api={api}
            types={types}
            busy={busy}
            setBusy={setBusy}
            close={close}
            onDeleted={() => navigate(object.type === 'service' ? 'services' : 'assets')}
          />
        </Modal>
      ) : dialog && (
        <Modal
          title={
            t(
              (
                {
                  delete: '删除',
                  note: '添加笔记',
                  offline: '停用设备/实例 · 预览影响',
                  restore: '恢复设备/实例',
                } as Record<string, string>
              )[dialog]
            ) + (dialog === 'delete' ? ' ' + object.name : '')
          }
          close={close}
          busy={busy}
        >
          <form
            onSubmit={(event) => {
              event.preventDefault();
              act();
            }}
          >
            {dialog === 'delete' && deleteStep === 1 && (
              <>
                <p className="muted">
                  {t('删除后无法撤销。请先填写删除原因，下一步确认永久删除。被引用时会列出引用方。')}
                </p>
                <label>
                  {t('操作原因')}
                  <input
                    required
                    placeholder={t('删除原因')}
                    value={reason}
                    onChange={(event) => setReason(event.target.value)}
                  />
                </label>
              </>
            )}
            {dialog === 'delete' && deleteStep === 2 && (
              <div className="delete-step-summary">
                <p>
                  <strong>{object.name}</strong> (<span className="mono">{object.id}</span>)
                </p>
                <p>
                  {t('删除原因')}：{reason}
                </p>
                <p>{t('此操作将永久删除该资产且无法撤销。')}</p>
              </div>
            )}
            {dialog === 'note' && (
              <>
                <label>
                  {t('类型')}
                  <select value={noteKind} onChange={(event) => setNoteKind(event.target.value)}>
                    {['运维笔记', '故障', '决策', '待办'].map((value) => (
                      <option key={value} value={value}>
                        {enumLabel('kind', value)}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  {t('内容')}
                  <textarea required value={note} onChange={(event) => setNote(event.target.value)} />
                </label>
              </>
            )}
            {dialog === 'offline' && (
              <>
                {[
                  ['hosts', '子主机'],
                  ['services', '服务'],
                  ['endpoints', '入口'],
                ].map(([key, label]) => (
                  <p className="muted" key={key}>
                    {t(label)}：
                    {(preview?.impact?.[key] || preview?.[key] || [])
                      .map((item: any) => item.object?.name || item.name)
                      .join('、') || t('无')}
                  </p>
                ))}
                <p className="muted">{t('以下选项仅作用于当前主机的直接对象')}</p>
                <p className="muted">
                  IP：
                  <span className="mono">
                    {(preview?.ips || []).map((item: Asset) => item.fields?.address || item.name).join('、') ||
                      t('无')}
                  </span>
                </p>
                {[
                  ['services', '连带停用服务'],
                  ['ips', '释放 IP'],
                  ['endpoints', '标记入口不可用'],
                ].map(([key, label]) => (
                  <label className="check-row" key={key}>
                    <input
                      type="checkbox"
                      checked={!!options[key]}
                      onChange={(event) =>
                        setOptions((previous) => ({ ...previous, [key]: event.target.checked }))
                      }
                    />
                    <span>{t(label)}</span>
                  </label>
                ))}
              </>
            )}
            {dialog !== 'delete' && (
              <label>
                {t('操作原因')}
                <input
                  required
                  placeholder={t(
                    dialog === 'offline' ? '停用原因' : dialog === 'restore' ? '恢复原因' : '原因'
                  )}
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                />
              </label>
            )}
            {error && (
              <div className="error" role="alert">
                {error}
              </div>
            )}
            <div className="modal-actions">
              {dialog === 'delete' && deleteStep === 2 ? (
                <>
                  <Button
                    type="button"
                    variant="ghost"
                    disabled={busy}
                    onClick={() => {
                      setError('');
                      setDeleteStep(1);
                    }}
                  >
                    {t('返回修改原因')}
                  </Button>
                  <Button ref={deleteCancelRef} type="button" variant="outline" onClick={close}>
                    {t('取消')}
                  </Button>
                  <Button type="submit" variant="destructive" loading={busy}>
                    {t('确认永久删除')}
                  </Button>
                </>
              ) : (
                <>
                  <Button type="button" variant="ghost" onClick={close}>
                    {t('取消')}
                  </Button>
                  <Button
                    type="submit"
                    variant={['delete', 'offline'].includes(dialog) ? 'destructive' : 'default'}
                    loading={busy}
                  >
                    {t(
                      (
                        {
                          delete: '继续删除',
                          note: '保存笔记',
                          offline: '确认停用',
                          restore: '恢复',
                        } as Record<string, string>
                      )[dialog]
                    )}
                  </Button>
                </>
              )}
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
