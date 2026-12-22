import React, { useId, useState } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { QueryClientProvider, useQueries, useQuery } from '@tanstack/react-query';
import { Filters, MonitorFilters } from './Monitor';
import { Monitor, deviceStatus, monitorSummary } from './monitor-fields';
import { Plans } from './Plans';
import { Parts, PartsHeading } from './Parts';
import { Button } from './components/ui/button';
import { StatusBadge } from './components/ui/badge';
import { CopyButton } from './components/ui/copy-button';
import { Tabs, CatalogTable, SkeletonRows } from './components/ui/catalog';
import { HostTree, TreeAsset } from './components/HostTree';
import { useTranslation } from 'react-i18next';
import { queryClient } from './lib/query-client';

type Asset = {
  id: string;
  type: string;
  name: string;
  status?: string;
  retired_at?: string;
  site_id?: string;
  site_name?: string;
  primary_ip?: string;
  kind?: string;
  fields?: Record<string, unknown> & { monitor?: Monitor };
};
type API = <T>(path: string, options?: RequestInit) => Promise<T>;
let root: Root | undefined;

const typeEn: Record<string, string> = {
  location: 'Sites',
  uplink: 'Uplinks',
  host: 'Devices & hosts',
  network: 'Networks',
  ip: 'IP addresses',
  service: 'Services',
  port: 'Ports',
  endpoint: 'Endpoints',
  dependency: 'Dependencies',
  version: 'Versions',
  credential: 'Credential references',
  note: 'Notes',
};
const types: Record<string, string> = {
  location: '站点',
  uplink: '网络接入',
  host: '设备与主机',
  network: '网段',
  ip: 'IP 地址',
  service: '服务',
  port: '端口',
  endpoint: '访问入口',
  dependency: '依赖',
  version: '版本',
  credential: '凭据引用',
  note: '笔记',
};
const tabs = ['location', 'host', 'network', 'service'] as const;
const isSite = (item: Asset) => item.kind === '站点' || item.fields?.kind === '站点';

function LocationCard({
  item,
  children,
  depth,
  onOpen,
  kind,
  en,
}: {
  item: Asset;
  children: React.ReactNode;
  depth: number;
  onOpen: (id: string, type: string) => void;
  kind: string;
  en: boolean;
}) {
  const [expanded, setExpanded] = useState(depth < 2);
  const childrenId = useId();
  const hasChildren = React.Children.count(children) > 0;
  return (
    <section className="asset-location-node">
      <div className="asset-location-card">
        <button type="button" className="asset-location-open" onClick={() => onOpen(item.id, item.type)}>
          <strong>{item.name}</strong>
          {kind && <small>{kind}</small>}
        </button>
        {hasChildren && (
          <button
            type="button"
            className="asset-location-expand"
            aria-label={(en ? (expanded ? 'Collapse ' : 'Expand ') : expanded ? '收起' : '展开') + item.name}
            aria-expanded={expanded}
            aria-controls={childrenId}
            onClick={() => setExpanded((value) => !value)}
          >
            {expanded ? '−' : '+'}
          </button>
        )}
      </div>
      {hasChildren && (
        <div id={childrenId} className="asset-location-children" hidden={!expanded}>
          {children}
        </div>
      )}
    </section>
  );
}

export function unmountAssets() {
  if (root) {
    root.unmount();
    root = undefined;
  }
}

export function mountAssets(
  target: Element,
  api: API,
  onCreate: (type: string, prefill?: Record<string, string>) => void,
  onOpen: (id: string, type: string) => void,
  enumLabel: (field: string, value: string) => string,
  initialType = 'location',
  initialView: 'list' | 'tree' = 'list'
) {
  unmountAssets();
  root = createRoot(target);
  root.render(
    <QueryClientProvider client={queryClient}>
      {new URLSearchParams(location.search).get('tab') === 'plans' ? (
        <Plans api={api} onOpen={onOpen} />
      ) : (
        <Assets
          api={api}
          onCreate={onCreate}
          onOpen={onOpen}
          enumLabel={enumLabel}
          initialType={initialType}
          initialView={initialView}
        />
      )}
    </QueryClientProvider>
  );
}

function Assets({
  api,
  onCreate,
  onOpen,
  enumLabel,
  initialType,
  initialView,
}: {
  api: API;
  onCreate: (type: string, prefill?: Record<string, string>) => void;
  onOpen: (id: string, type: string) => void;
  enumLabel: (field: string, value: string) => string;
  initialType: string;
  initialView: 'list' | 'tree';
}) {
  const [type, setType] = useState(
    new URLSearchParams(location.search).get('tab') === 'parts' ? 'part' : initialType
  );
  const isPart = type === 'part';
  const changeType = (value: string) => {
    if (isPart || value === 'part')
      history.replaceState({}, '', value === 'part' ? '/assets?tab=parts' : '/assets');
    setType(value);
    setView('list');
    setSearch('');
  };
  const [search, setSearch] = useState('');
  const [view, setView] = useState(initialView);
  const [kind, setKind] = useState('');
  const [site, setSite] = useState('');
  const [filters, setFilters] = useState<Filters>({});
  const monitorsOnly = type === 'host' && kind === '显示器';

  const mainTabIndex = tabs.indexOf(type as (typeof tabs)[number]);
  const tabQueries = useQueries({
    queries: tabs.map((tabType) => ({
      queryKey: ['assets', tabType],
      queryFn: () => api<Asset[]>('/api/browse?type=' + tabType),
    })),
  });
  const otherQuery = useQuery({
    queryKey: ['assets', type],
    queryFn: () => api<Asset[]>('/api/browse?type=' + type),
    enabled: mainTabIndex === -1 && !isPart,
  });
  const badPower = filters.min_usb_c_watts && !/^\d+$/.test(filters.min_usb_c_watts);
  const monitors = useQuery({
    queryKey: ['monitors', filters],
    queryFn: async () => {
      const response = await api<{ items: Asset[] }>('/api/monitors?' + new URLSearchParams(filters));
      return response.items;
    },
    enabled: monitorsOnly && !badPower,
  });
  const query = monitorsOnly ? monitors : mainTabIndex >= 0 ? tabQueries[mainTabIndex] : otherQuery;
  const sitesQuery = tabQueries[0];

  const searchQuery = useQuery({
    queryKey: ['asset-search', search],
    queryFn: () => api<Asset[]>('/api/search?q=' + encodeURIComponent(search.trim())),
    enabled: type === 'host' && !!search.trim(),
  });
  const treeEnabled = type === 'host' && view === 'tree';
  const services = useQuery({
    queryKey: ['host-tree', 'service'],
    queryFn: () => api<TreeAsset[]>('/api/browse?type=service'),
    enabled: treeEnabled,
  });
  const ips = useQuery({
    queryKey: ['host-tree', 'ip'],
    queryFn: () => api<TreeAsset[]>('/api/browse?type=ip'),
    enabled: treeEnabled,
  });
  const { i18n } = useTranslation();
  const en = i18n.language.startsWith('en');
  const label = (value: string) => (en ? typeEn[value] : types[value]);
  const matched = new Set((searchQuery.data || []).map((item) => item.id));
  const permissionDenied = [query.error, searchQuery.error, services.error, ips.error].some(
    (error) => error instanceof Error && /权限不足|permission denied/i.test(error.message)
  );
  const matchesSite = (item: Asset) => {
    const siteId = isSite(item) ? item.id : item.site_id;
    return !site || (site === '__unassigned__' ? !siteId : siteId === site);
  };
  const items = (query.data || []).filter((item) =>
    type === 'host'
      ? (!search.trim() || matched.has(item.id)) && (!kind || item.kind === kind) && matchesSite(item)
      : (item.name + ' ' + item.id + ' ' + (item.site_name || ''))
          .toLocaleLowerCase()
          .includes(search.toLocaleLowerCase())
  );

  const locationTree = (entries: Asset[]) => {
    const seen = new Set<string>();
    const node = (item: Asset, depth = 0): React.ReactNode => {
      if (seen.has(item.id)) return null;
      seen.add(item.id);
      return (
        <LocationCard
          key={item.id}
          item={item}
          depth={depth}
          onOpen={onOpen}
          kind={enumLabel('kind', item.kind || String(item.fields?.kind || ''))}
          en={en}
        >
          {entries
            .filter((child) => child.fields?.parent_id === item.id)
            .map((child) => node(child, depth + 1))}
        </LocationCard>
      );
    };
    return (
      <div className="asset-location-grid">
        {entries
          .filter(
            (item) =>
              !item.fields?.parent_id || !entries.some((parent) => parent.id === item.fields?.parent_id)
          )
          .map((item) => node(item))}
        {entries.filter((item) => !seen.has(item.id)).map((item) => node(item))}
      </div>
    );
  };

  const ipColHeader = monitorsOnly
    ? en
      ? 'Display and power'
      : '屏幕与供电'
    : type === 'host' && items.some((item) => item.fields?.monitor)
      ? en
        ? 'Primary IP / Display'
        : '主 IP / 屏幕'
      : type === 'network'
        ? 'CIDR'
        : en
          ? 'Primary IP'
          : '主 IP';
  const colHeaders = [
    en ? 'Name' : '名称',
    monitorsOnly ? (en ? 'Model' : '厂商与型号') : en ? 'Kind' : '类别',
    monitorsOnly ? (en ? 'Location' : '位置') : en ? 'Site' : '站点',
    ipColHeader,
    en ? 'Status' : '状态',
  ];

  const typeBar = (
    <div className="asset-shortcuts asset-type-bar">
      <Tabs
        items={[
          ...tabs.map((value, index) => ({
            value,
            label: label(value),
            count: tabQueries[index].isSuccess ? tabQueries[index].data.length : undefined,
          })),
          { value: 'part', label: en ? 'Hardware parts' : '硬件配件' },
        ]}
        value={type}
        onChange={changeType}
      />
      <select
        className={'asset-type-select' + (!isPart && mainTabIndex === -1 ? ' is-active' : '')}
        aria-label={en ? 'Other asset types' : '其他资产类型'}
        value={isPart || mainTabIndex >= 0 ? '' : type}
        onChange={(event) => {
          if (event.target.value) {
            changeType(event.target.value);
          }
        }}
      >
        <option value="">{en ? 'Other types' : '其他类型'}</option>
        {Object.entries(types)
          .filter(([key]) => !tabs.includes(key as (typeof tabs)[number]))
          .map(([key]) => (
            <option key={key} value={key}>
              {label(key)}
            </option>
          ))}
      </select>
    </div>
  );
  // 两种视图共用同一层级的页签，切换时保留当前按钮和键盘焦点。
  if (isPart)
    return (
      <>
        <PartsHeading api={api} en={en} onOpen={onOpen} />
        {typeBar}
        <Parts api={api} en={en} onOpen={onOpen} />
      </>
    );

  return (
    <>
      <div className="hero page-heading">
        <div>
          <h1>{en ? 'Manage assets' : '资产维护'}</h1>
          <p className="muted">
            {en ? 'View, create, and maintain catalog assets by type.' : '按类型查看、新建和维护清册。'}
          </p>
        </div>
        <div className="parts-line">
          <Button asChild variant="outline">
            <a href="/assets?tab=plans">{en ? 'Quarterly plans' : '季度更新清单'}</a>
          </Button>
          <Button
            onClick={() =>
              onCreate(type, monitorsOnly ? { kind: '显示器', location_id: filters.location_id } : undefined)
            }
          >
            {en ? 'New' : '新建'}
          </Button>
        </div>
      </div>
      {typeBar}
      <div className="filter-toolbar asset-toolbar">
        <div className={monitorsOnly ? 'filter-fields monitor-toolbar' : 'filter-fields'}>
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={en ? 'Search assets' : '搜索资产'}
            aria-label={en ? 'Search assets' : '搜索资产'}
          />
          {type === 'host' && (
            <>
              <select
                aria-label={en ? 'Device kind' : '设备类别'}
                value={kind}
                onChange={(event) => {
                  setKind(event.target.value);
                  setFilters({});
                }}
              >
                <option value="">{en ? 'All kinds' : '全部类别'}</option>
                {[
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
                ].map((value) => (
                  <option value={value} key={value}>
                    {enumLabel('kind', value)}
                  </option>
                ))}
              </select>
              <select
                aria-label={en ? 'Site' : '站点'}
                value={site}
                onChange={(event) => {
                  setSite(event.target.value);
                  const { location_id, ...rest } = filters;
                  setFilters(rest);
                }}
              >
                <option value="">{en ? 'All sites' : '全部站点'}</option>
                {(sitesQuery.data || [])
                  .filter(isSite)
                  .map((item) => (
                    <option value={item.id} key={item.id}>
                      {item.name}
                    </option>
                  ))}
                <option value="__unassigned__">{en ? 'Unassigned site' : '未归属站点'}</option>
              </select>
              {monitorsOnly && (
                <MonitorFilters
                  en={en}
                  locations={(sitesQuery.data || []).filter(matchesSite)}
                  resolutions={(tabQueries[1].data || []).flatMap(
                    (item) => item.fields?.monitor?.resolution || []
                  )}
                  filters={filters}
                  badPower={!!badPower}
                  setFilters={setFilters}
                />
              )}
            </>
          )}
          {(search || kind || site) && (
            <Button
              variant="outline"
              onClick={() => {
                setSearch('');
                setKind('');
                setSite('');
                setFilters({});
              }}
            >
              {en ? 'Clear filters' : '清空筛选'}
            </Button>
          )}
        </div>
        {type === 'host' && (
          <div className="view-switch" role="group" aria-label={en ? 'Host view' : '主机视图'}>
            <Button
              variant={view === 'list' ? 'default' : 'outline'}
              aria-pressed={view === 'list'}
              onClick={() => setView('list')}
            >
              {en ? 'List' : '列表'}
            </Button>
            <Button
              variant={view === 'tree' ? 'default' : 'outline'}
              aria-pressed={view === 'tree'}
              onClick={() => setView('tree')}
            >
              {en ? 'Tree' : '树'}
            </Button>
          </div>
        )}
      </div>
      {monitorsOnly && badPower ? (
        <p className="error" id="power-filter-error" role="alert">
          {en ? 'Enter a non-negative whole number of watts.' : '最低供电功率请填写非负整数。'}
        </p>
      ) : query.isLoading ||
        (type === 'host' && search.trim() && searchQuery.isLoading) ||
        (treeEnabled && (services.isLoading || ips.isLoading)) ? (
        <SkeletonRows />
      ) : query.isError || searchQuery.isError || (treeEnabled && (services.isError || ips.isError)) ? (
        <div className="error" role="alert">
          {permissionDenied
            ? en
              ? 'Permission denied'
              : '权限不足'
            : en
              ? 'Failed to load assets'
              : '加载失败'}{' '}
          <Button
            variant="outline"
            onClick={() => {
              query.refetch();
              services.refetch();
              ips.refetch();
            }}
          >
            {en ? 'Retry' : '重试'}
          </Button>
        </div>
      ) : items.length && type === 'location' ? (
        locationTree(items)
      ) : items.length && treeEnabled ? (
        <HostTree
          hosts={items as TreeAsset[]}
          services={services.data || []}
          ips={ips.data || []}
          open={onOpen}
          enumLabel={enumLabel}
          en={en}
        />
      ) : items.length ? (
        <CatalogTable headers={colHeaders} responsiveCards>
          {items.map((item) => {
            const monitor = item.fields?.monitor;
            const statusValue = item.status || '在用';
            const statusText = item.retired_at
              ? en
                ? 'Retired'
                : '已退役'
              : enumLabel('status', statusValue);
            const addressValue =
              item.primary_ip ||
              (item.type === 'network' && item.fields?.cidr ? String(item.fields.cidr) : '') ||
              (item.type === 'ip' && item.fields?.address ? String(item.fields.address) : '');
            return (
              <tr
                className="card"
                key={item.id}
                tabIndex={0}
                onClick={() => onOpen(item.id, item.type)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && event.target === event.currentTarget) {
                    onOpen(item.id, item.type);
                  }
                }}
              >
                <td className="table-name asset-name-cell" data-label={colHeaders[0]}>
                  {item.name}
                </td>
                <td className="asset-kind-cell" data-label={colHeaders[1]}>
                  {monitorsOnly
                    ? [monitor?.brand, item.fields?.model].filter(Boolean).join(' ') || '—'
                    : item.kind
                      ? enumLabel('kind', item.kind)
                      : label(item.type) || item.type}
                </td>
                <td className="asset-site-cell" data-label={colHeaders[2]}>
                  {monitorsOnly
                    ? sitesQuery.data?.find((x) => x.id === item.fields?.location_id)?.name ||
                      String(item.fields?.location_id)
                    : item.site_name || '—'}
                </td>
                <td
                  className={monitor ? 'asset-ip-cell monitor-spec-cell' : 'asset-ip-cell'}
                  data-label={monitor && !monitorsOnly ? (en ? 'Display' : '屏幕') : colHeaders[3]}
                >
                  {monitor ? (
                    monitorSummary(monitor, en)
                  ) : addressValue ? (
                    <span className="ip-copy-wrap">
                      <span className="mono">{addressValue}</span>
                      <CopyButton
                        value={addressValue}
                        en={en}
                        iconOnly
                        revealOnHover
                        stopPropagation
                        ariaLabel={(en ? 'Copy ' : '复制 ') + addressValue}
                      />
                    </span>
                  ) : (
                    <span className="muted">
                      {item.type === 'host' ? (en ? 'No IP registered' : '未登记 IP') : '—'}
                    </span>
                  )}
                </td>
                <td className="asset-status-cell" data-label={colHeaders[4]}>
                  <StatusBadge {...deviceStatus(monitor, statusValue, statusText, en)} />
                </td>
              </tr>
            );
          })}
        </CatalogTable>
      ) : (
        <div className="empty">
          {query.data?.length || monitorsOnly
            ? en
              ? 'No matching assets'
              : '没有匹配的资产'
            : en
              ? 'No records yet; create one here'
              : '暂无记录，可从这里新建'}
        </div>
      )}
    </>
  );
}
