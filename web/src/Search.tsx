import { partLabel } from './part-fields';
import React, { useEffect, useRef, useState } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { QueryClientProvider, useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Button } from './components/ui/button';
import { Badge, StatusBadge } from './components/ui/badge';
import { CopyButton } from './components/ui/copy-button';
import { enumLabel } from './catalog-i18n';
import { queryClient } from './lib/query-client';
import { typeLabel } from './lib/field-labels';

type Asset = {
  id: string;
  type: string;
  name: string;
  status?: string;
  retired_at?: string;
  reserved_for?: string;
  site_id?: string;
  site_name?: string;
  host_id?: string;
  host_name?: string;
  primary_ip?: string;
  kind?: string;
  services?: string[];
  endpoints?: string[];
};
type API = <T>(path: string) => Promise<T>;
let root: Root | undefined;

const TYPE_ORDER = [
  'host',
  'service',
  'network',
  'ip',
  'location',
  'endpoint',
  'uplink',
  'credential',
  'note',
  'port',
  'version',
  'dependency',
];

export function unmountSearch() {
  if (root) {
    root.unmount();
    root = undefined;
  }
}

export function mountSearch(
  target: Element,
  api: API,
  onOpen: (id: string, type: string) => void,
  initialTerm = ''
) {
  unmountSearch();
  root = createRoot(target);
  root.render(
    <QueryClientProvider client={queryClient}>
      <Search api={api} onOpen={onOpen} initialTerm={initialTerm} />
    </QueryClientProvider>
  );
}

function safeURL(value: string) {
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) && url.host && !url.username && !url.password
      ? url.href
      : null;
  } catch {
    return null;
  }
}

function Search({
  api,
  onOpen,
  initialTerm,
}: {
  api: API;
  onOpen: (id: string, type: string) => void;
  initialTerm: string;
}) {
  const { i18n } = useTranslation();
  const en = i18n.language.startsWith('en');
  const [term, setTerm] = useState(initialTerm);
  const [debounced, setDebounced] = useState(() => initialTerm.trim());
  const [typeFilter, setTypeFilter] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(term.trim()), 220);
    return () => clearTimeout(timer);
  }, [term]);

  useEffect(() => {
    setTypeFilter('');
  }, [debounced]);

  useEffect(() => {
    const listener = (event: Event) => setTerm((event as CustomEvent<string>).detail);
    window.addEventListener('rollbook:search', listener);
    if (innerWidth > 767) document.querySelector<HTMLInputElement>('.search-box input')?.focus();
    return () => window.removeEventListener('rollbook:search', listener);
  }, []);

  const update = (value: string) => {
    setTerm(value);
    window.dispatchEvent(new CustomEvent('rollbook:search-term', { detail: value }));
  };

  const query = useQuery({
    queryKey: ['search', debounced],
    enabled: !!debounced,
    queryFn: () => api<Asset[]>('/api/search?q=' + encodeURIComponent(debounced)),
  });

  const card = (item: Asset) => {
    const statusValue = item.status || '在用';
    const statusText =
      statusValue === '停用'
        ? en
          ? 'Inactive'
          : '停用'
        : statusValue === '计划中'
          ? en
            ? 'Planned'
            : '计划中'
          : en
            ? 'Active'
            : '在用';
    return (
      <article
        key={item.id}
        className="card search-answer"
        role="button"
        tabIndex={0}
        onClick={() => onOpen(item.id, item.type)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && event.target === event.currentTarget) {
            // 切换页面后焦点会进入弹窗，阻止同一次 Enter 再激活新焦点。
            event.preventDefault();
            onOpen(item.id, item.type);
          }
        }}
      >
        <div className="search-card-head">
          <Badge tone="selected" className="tag">
            {typeLabel(item.type, en)}
          </Badge>
          <StatusBadge status={statusValue} label={item.retired_at ? (en ? 'Retired' : '已退役') : item.type === 'part' ? partLabel(item.reserved_for ? 'active' : statusValue, en) : statusText} />
        </div>
        <div className="card-title">{item.name || item.id}</div>
        {item.type === 'part' && <div className="mono">{item.id}</div>}
        {item.site_name && (
          <div className="search-context">
            <span>{en ? 'Site' : '所属站点'}：</span>
            <span>{item.site_name}</span>
          </div>
        )}
        {item.host_name && item.type !== 'host' && (
          <div className="search-context">
            <span>{item.type === 'part' ? (en ? 'Device' : '设备') : en ? 'Host' : '宿主'}：</span>
            <span>{item.host_name}</span>
          </div>
        )}
        {item.primary_ip && (
          <div className="search-context">
            <span>{en ? 'Primary IP' : '主 IP'}：</span>
            <span className="ip-copy-wrap">
              <span className="mono">{item.primary_ip}</span>
              <CopyButton
                value={item.primary_ip}
                en={en}
                iconOnly
                stopPropagation
                ariaLabel={(en ? 'Copy ' : '复制 ') + item.primary_ip}
              />
            </span>
          </div>
        )}
        {!!item.services?.length && (
          <div className="search-context">
            <span>{en ? 'Services' : '运行服务'}：</span>
            <span>{item.services.join('、')}</span>
          </div>
        )}
        {!!item.endpoints?.length && (
          <div className="search-context">
            <span>{en ? 'Access' : '访问方式'}：</span>
            {item.endpoints.map((address) => (
              <span className="search-url-line" key={address}>
                {safeURL(address) ? (
                  <a
                    href={safeURL(address)!}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mono"
                    onClick={(event) => event.stopPropagation()}
                  >
                    {address}
                  </a>
                ) : (
                  <span className="mono">{address}</span>
                )}
                <CopyButton
                  value={address}
                  en={en}
                  iconOnly
                  stopPropagation
                  ariaLabel={(en ? 'Copy ' : '复制 ') + address}
                />
              </span>
            ))}
          </div>
        )}
        {item.kind && <div className="muted search-card-kind">{enumLabel('kind', item.kind)}</div>}
      </article>
    );
  };

  const hits = query.data || [];
  const typeCounts = new Map<string, number>();
  for (const item of hits) {
    typeCounts.set(item.type, (typeCounts.get(item.type) || 0) + 1);
  }
  const availableTypes = [...typeCounts.keys()].sort((a, b) => {
    const ia = TYPE_ORDER.indexOf(a);
    const ib = TYPE_ORDER.indexOf(b);
    return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib) || a.localeCompare(b);
  });

  const filteredHits = typeFilter ? hits.filter((item) => item.type === typeFilter) : hits;
  const primary = filteredHits.filter((item) => !['dependency', 'version', 'port'].includes(item.type));
  const secondary = filteredHits.filter((item) => ['dependency', 'version', 'port'].includes(item.type));

  return (
    <>
      <div className="hero">
        <h1>{en ? 'Find a service or asset' : '找到你需要的服务'}</h1>
        <p className="muted">
          {en
            ? 'Search by IP, domain, port, service name, or alias.'
            : '搜索 IP、域名、端口、服务名称或别名。'}
        </p>
      </div>
      <form
        className="search-box"
        role="search"
        onSubmit={(event) => {
          event.preventDefault();
          setDebounced(term.trim());
        }}
      >
        <input
          ref={inputRef}
          type="search"
          value={term}
          onChange={(event) => update(event.target.value)}
          placeholder={en ? 'IP, service, or site name' : 'IP、服务或站点名称'}
          aria-label={en ? 'Search services and assets' : '搜索服务和资产'}
          autoComplete="off"
        />
        {term && (
          <button
            className="search-clear"
            type="button"
            aria-label={en ? 'Clear search' : '清空搜索'}
            onClick={() => {
              update('');
              inputRef.current?.focus();
            }}
          >
            ×
          </button>
        )}
        <button type="submit">{en ? 'Search' : '搜索'}</button>
      </form>
      {!debounced ? null : query.isLoading ? (
        <div className="notice">{en ? 'Searching…' : '正在搜索…'}</div>
      ) : query.isError ? (
        <div className="error" role="alert">
          {en ? 'Search failed' : '搜索失败'}{' '}
          <Button variant="outline" onClick={() => query.refetch()}>
            {en ? 'Retry' : '重试'}
          </Button>
        </div>
      ) : !hits.length ? (
        <div className="empty">{en ? 'No matching records' : '没有匹配的记录'}</div>
      ) : (
        <>
          <div className="search-results-bar">
            <p className="muted">
              {en ? (
                <>
                  Found <span className="tabular-nums">{filteredHits.length}</span> results
                </>
              ) : (
                <>
                  找到 <span className="tabular-nums">{filteredHits.length}</span> 条结果
                </>
              )}
            </p>
            {availableTypes.length > 0 && (
              <div className="search-type-filters" role="group" aria-label={en ? 'Filter by type' : '按类型筛选'}>
                <button
                  type="button"
                  className="search-type-chip"
                  aria-pressed={typeFilter === ''}
                  onClick={() => setTypeFilter('')}
                >
                  <span>{en ? 'All' : '全部'}</span>
                  <span className="tab-count">{hits.length}</span>
                </button>
                {availableTypes.map((assetType) => (
                  <button
                    key={assetType}
                    type="button"
                    className="search-type-chip"
                    aria-pressed={typeFilter === assetType}
                    onClick={() => setTypeFilter(typeFilter === assetType ? '' : assetType)}
                  >
                    <span>{typeLabel(assetType, en)}</span>
                    <span className="tab-count">{typeCounts.get(assetType)}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
          {typeFilter ? (
            <div className="grid search-grid">{filteredHits.map(card)}</div>
          ) : (
            <>
              <div className="grid search-grid">{(primary.length ? primary : secondary).map(card)}</div>
              {!!primary.length && !!secondary.length && (
                <details className="section search-secondary">
                  <summary>
                    {en ? 'Dependencies, versions and ports' : '依赖、版本与端口'}（
                    <span className="tabular-nums">{secondary.length}</span>）
                  </summary>
                  <div className="grid search-grid">{secondary.map(card)}</div>
                </details>
              )}
            </>
          )}
        </>
      )}
    </>
  );
}
