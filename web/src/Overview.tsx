import React from 'react';
import { createRoot, Root } from 'react-dom/client';
import { QueryClientProvider, useQueries, useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { proposalTitle } from './proposal-summary';
import { queryClient } from './lib/query-client';
import { formatDateTime } from './lib/format';
import { actionLabel, actionTone } from './lib/field-labels';
import { Badge, StatusBadge } from './components/ui/badge';
import { Button } from './components/ui/button';

type Item = {
  id: string;
  type: string;
  name: string;
  primary_ip?: string;
  created_at?: string;
  fields?: Record<string, any>;
};
type API = <T>(path: string) => Promise<T>;
let root: Root | undefined;

export function unmountOverview() {
  if (root) {
    root.unmount();
    root = undefined;
  }
}

export function mountOverview(
  target: Element,
  api: API,
  onNavigate: (view: string) => void,
  _onSearch: (term: string) => void,
  onCreate: () => void,
  onSiteTopology: (siteID: string) => void
) {
  unmountOverview();
  root = createRoot(target);
  root.render(
    <QueryClientProvider client={queryClient}>
      <Overview
        api={api}
        onNavigate={onNavigate}
        onCreate={onCreate}
        onSiteTopology={onSiteTopology}
      />
    </QueryClientProvider>
  );
}

function Overview({
  api,
  onNavigate,
  onCreate,
  onSiteTopology,
}: {
  api: API;
  onNavigate: (view: string) => void;
  onCreate: () => void;
  onSiteTopology: (siteID: string) => void;
}) {
  const { i18n } = useTranslation();
  const en = i18n.language.startsWith('en');
  const paths = [
    '/api/changes?state=' + encodeURIComponent('待确认'),
    '/api/assets/unverified',
    '/api/versions/outdated',
    '/api/browse?type=location',
    '/api/browse?type=host',
    '/api/browse?type=service',
    '/api/browse?type=uplink',
  ];
  const queries = useQueries({
    queries: paths.map((path) => ({
      queryKey: ['overview', path],
      queryFn: () => api<Item[]>(path),
      staleTime: 10000,
    })),
  });
  const [pending, unverified, outdated, locations, hosts, services, uplinks] = queries.map(
    (q) => q.data || []
  );
  const changes = useQuery({
    queryKey: ['overview', 'changes'],
    queryFn: () => api<Item[]>('/api/changes'),
    staleTime: 10000,
  });
  const contexts = useQuery({
    queryKey: ['overview', 'contexts'],
    queryFn: () => api<Item[]>('/api/contexts?archived=false'),
    staleTime: 10000,
  });
  const locationByID = new Map(locations.map((item) => [item.id, item]));
  const siteByLocation = new Map<string, string>();
  for (const item of locations) {
    let cursor: Item | undefined = item;
    const seen = new Set<string>();
    while (cursor && !seen.has(cursor.id)) {
      seen.add(cursor.id);
      if (cursor.fields?.kind === '站点') {
        siteByLocation.set(item.id, cursor.id);
        break;
      }
      cursor = locationByID.get(cursor.fields?.parent_id);
    }
  }
  const hostByID = new Map(hosts.map((item) => [item.id, item]));
  const sites = locations
    .filter((item) => item.fields?.kind === '站点')
    .map((site) => {
      const siteHosts = hosts.filter((host) => siteByLocation.get(host.fields?.location_id) === site.id);
      const siteUplinks = uplinks.filter((uplink) => siteByLocation.get(uplink.fields?.location_id) === site.id);
      const siteServices = services.filter(
        (service) => siteByLocation.get(hostByID.get(service.fields?.host_id)?.fields?.location_id) === site.id
      );
      const uplinkIP = siteUplinks.map((u) => u.fields?.public_ipv4_addr).find(Boolean) || '';
      const entryIP = uplinkIP
        ? ''
        : siteHosts.find((h) => h.fields?.kind === '网络设备' && h.primary_ip)?.primary_ip ||
          siteHosts.find((h) => h.primary_ip)?.primary_ip ||
          '';
      return {
        site,
        hosts: siteHosts,
        uplinks: siteUplinks,
        services: siteServices,
        entryIP,
      };
    });
  const tasks = [
    { label: en ? 'Proposals to review' : '待确认提议', count: pending.length, view: 'pending' },
    { label: en ? 'Assets to verify' : '待核实对象', count: unverified.length, view: 'unverified' },
    { label: en ? 'New versions' : '有新版本', count: outdated.length, view: 'outdated' },
  ];

  return (
    <>
      <div className="hero page-heading">
        <div>
          <h1>{en ? 'Overview' : '总览'}</h1>
          <p className="muted">
            {en
              ? 'Handle what needs your attention, then see what runs at each site.'
              : '先处理要你拍板的事，再按站点看家里跑了什么。'}
          </p>
        </div>
        <button type="button" className="primary" onClick={onCreate}>
          {en ? 'Register asset' : '登记资产'}
        </button>
      </div>
      <div className="overview-layout">
        <div className="overview-main">
          <section className="section">
            <div className="section-header">
              <h2>{en ? 'Needs your attention' : '需要你处理'}</h2>
              <Button variant="link" className="overview-action-link" onClick={() => onNavigate('pending')}>
                <span>{en ? 'View all' : '查看全部'}</span>
                <span className="action-arrow" aria-hidden="true">
                  →
                </span>
              </Button>
            </div>
            <div className="overview-task-counts">
              {tasks.map(({ label, count, view }, index) => (
                <button
                  type="button"
                  key={view}
                  className="overview-task-count"
                  onClick={() => onNavigate(view)}
                >
                  <span className="overview-task-label">{label}</span>
                  <strong className="mono">
                    {queries[index].isLoading ? '…' : queries[index].isError ? '!' : count}
                  </strong>
                </button>
              ))}
            </div>
            {queries.slice(0, 3).some((q) => q.isError) && (
              <p className="error">{en ? 'Some tasks failed to load' : '部分待办加载失败'}</p>
            )}
            <div className="overview-task-list">
              {pending.slice(0, 2).map((item) => (
                <button
                  type="button"
                  key={item.id}
                  className="overview-task-row"
                  onClick={() => onNavigate('pending')}
                >
                  <StatusBadge status="待确认" label={en ? 'Review' : '待确认'} />
                  <span>
                    <strong>{proposalTitle(item, en)}</strong>
                    <small>{item.fields?.reason || item.fields?.actor || ''}</small>
                  </span>
                  <span className="overview-arrow" aria-hidden="true">
                    ›
                  </span>
                </button>
              ))}
              {outdated.slice(0, 1).map((item) => (
                <button
                  type="button"
                  key={item.id}
                  className="overview-task-row"
                  onClick={() => onNavigate('outdated')}
                >
                  <StatusBadge status="有新版本" label={en ? 'Update' : '有新版本'} />
                  <span>
                    <strong>{item.name}</strong>
                    <small className="mono">
                      {item.fields?.current_version || '—'} → {item.fields?.latest_version || '—'}
                    </small>
                  </span>
                  <span className="overview-arrow" aria-hidden="true">
                    ›
                  </span>
                </button>
              ))}
              {!pending.length && !outdated.length && !!unverified.length && (
                <button
                  type="button"
                  className="overview-task-row"
                  onClick={() => onNavigate('unverified')}
                >
                  <StatusBadge status="待核实" label={en ? 'Verify' : '待核实'} />
                  <span>
                    <strong>
                      {en
                        ? `${unverified.length} assets need verification`
                        : `${unverified.length} 项资产待核实`}
                    </strong>
                  </span>
                  <span className="overview-arrow" aria-hidden="true">
                    ›
                  </span>
                </button>
              )}
              {queries.slice(0, 3).every((q) => q.isSuccess) &&
                !pending.length &&
                !unverified.length &&
                !outdated.length && (
                  <p className="muted">{en ? 'Nothing to handle right now.' : '目前没有待处理事项。'}</p>
                )}
            </div>
          </section>
          <section className="section">
            <div className="section-header">
              <h2>{en ? 'Sites' : '站点'}</h2>
              <Button variant="link" className="overview-action-link" onClick={() => onNavigate('sites')}>
                <span>{en ? 'Browse assets' : '查看资产'}</span>
                <span className="action-arrow" aria-hidden="true">
                  →
                </span>
              </Button>
            </div>
            <div className="overview-sites">
              {sites.map(({ site, hosts: siteHosts, services: siteServices, uplinks: siteUplinks, entryIP }) => (
                <article className="overview-site" key={site.id}>
                  <div className="overview-site-head">
                    <button
                      type="button"
                      className="overview-site-name"
                      onClick={() => onNavigate('sites')}
                    >
                      {site.name}
                    </button>
                    <Button
                      variant="link"
                      className="overview-action-link"
                      onClick={() => onSiteTopology(site.id)}
                    >
                      <span>{en ? 'View topology' : '看拓扑'}</span>
                      <span className="action-arrow" aria-hidden="true">
                        →
                      </span>
                    </Button>
                  </div>
                  <p className="muted overview-site-desc">
                    {[site.fields?.city, site.fields?.description].filter(Boolean).join(' · ') ||
                      (en ? 'Site assets' : '站点资产')}
                  </p>
                  <p className="overview-site-stats">
                    <span className="tabular-nums">{siteHosts.length}</span> {en ? 'hosts' : '台主机'} ·{' '}
                    <span className="tabular-nums">{siteServices.length}</span> {en ? 'services' : '个服务'}
                    {entryIP && (
                      <>
                        {' · '}
                        <span className="mono overview-site-ip">{entryIP}</span>
                      </>
                    )}
                  </p>
                  {siteUplinks.length > 0 && (
                    <p className="muted overview-site-uplinks">
                      {en ? 'Access' : '入口'}:{' '}
                      {siteUplinks.map((item, idx) => (
                        <React.Fragment key={item.id}>
                          {idx > 0 && '；'}
                          {item.name}
                          {item.fields?.public_ipv4 && ` · ${item.fields.public_ipv4}`}
                          {item.fields?.public_ipv4_addr && (
                            <>
                              {' · '}
                              <span className="mono">{item.fields.public_ipv4_addr}</span>
                            </>
                          )}
                        </React.Fragment>
                      ))}
                    </p>
                  )}
                </article>
              ))}
              {queries[3].isSuccess && sites.length === 0 && (
                <p className="muted">{en ? 'No sites yet' : '还没有站点'}</p>
              )}
            </div>
          </section>
        </div>
        <div className="overview-aside">
          <section className="section">
            <div className="section-header">
              <h2>{en ? 'Recent changes' : '最近变更'}</h2>
              <Button variant="link" className="overview-action-link" onClick={() => onNavigate('changes')}>
                <span>{en ? 'View all' : '查看全部'}</span>
                <span className="action-arrow" aria-hidden="true">
                  →
                </span>
              </Button>
            </div>
            {changes.isLoading ? (
              <p className="muted">…</p>
            ) : changes.isError ? (
              <p className="error">{en ? 'Failed to load' : '加载失败'}</p>
            ) : changes.data?.length ? (
              <div className="overview-change-list">
                {changes.data.slice(0, 6).map((item) => {
                  const action = String(item.fields?.action || 'update');
                  const displayName = item.fields?.base_object?.name;
                  const objectId = item.fields?.object_id;
                  return (
                    <button
                      type="button"
                      className="overview-change"
                      key={item.id}
                      onClick={() => onNavigate('changes')}
                    >
                      <Badge tone={actionTone(action)}>{actionLabel(action, en)}</Badge>
                      <span className="overview-change-target">
                        <strong>{displayName || objectId || actionLabel(item.name, en)}</strong>
                        {displayName && objectId && <small className="mono">{objectId}</small>}
                      </span>
                      {item.created_at && (
                        <small className="overview-change-time">
                          <time dateTime={item.created_at} title={item.created_at} className="mono">
                            {formatDateTime(item.created_at, en)}
                          </time>
                        </small>
                      )}
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="muted">{en ? 'No recent changes' : '暂无记录'}</p>
            )}
          </section>
          <section className="section">
            <div className="section-header">
              <h2>{en ? 'Shared context' : '共享上下文'}</h2>
              <Button variant="link" className="overview-action-link" onClick={() => onNavigate('contexts')}>
                <span>{en ? 'View all' : '查看全部'}</span>
                <span className="action-arrow" aria-hidden="true">
                  →
                </span>
              </Button>
            </div>
            {contexts.isLoading ? (
              <p className="muted">…</p>
            ) : contexts.isError ? (
              <p className="error">{en ? 'Failed to load' : '加载失败'}</p>
            ) : contexts.data?.length ? (
              <div className="overview-change-list">
                {contexts.data.slice(0, 4).map((item) => (
                  <button
                    type="button"
                    className="overview-change"
                    key={item.id}
                    onClick={() => onNavigate('contexts')}
                  >
                    <span className="overview-change-target">
                      <strong className="mono">{item.fields?.key || item.name || item.id}</strong>
                      {(item.fields?.scope || item.fields?.owner) && (
                        <small>
                          {[item.fields?.scope, item.fields?.owner].filter(Boolean).join(' · ')}
                        </small>
                      )}
                    </span>
                    {item.created_at && (
                      <small className="overview-change-time">
                        <time dateTime={item.created_at} title={item.created_at} className="mono">
                          {formatDateTime(item.created_at, en)}
                        </time>
                      </small>
                    )}
                  </button>
                ))}
              </div>
            ) : (
              <p className="muted">{en ? 'No records yet' : '暂无记录'}</p>
            )}
          </section>
        </div>
      </div>
    </>
  );
}
