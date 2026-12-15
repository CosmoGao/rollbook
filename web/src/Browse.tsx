import React, { useEffect, useState } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { Button } from './components/ui/button';
import { StatusBadge } from './components/ui/badge';
import { CatalogTable } from './components/ui/catalog';
import { HostTree, TreeAsset } from './components/HostTree';
import { useTranslation } from 'react-i18next';

type Asset = {
  id: string;
  type: string;
  name: string;
  status?: string;
  site_id?: string;
  site_name?: string;
  primary_ip?: string;
  kind?: string;
  fields?: Record<string, any>;
};
type API = <T>(path: string) => Promise<T>;
let root: Root | undefined;

export function unmountBrowse() {
  if (root) {
    root.unmount();
    root = undefined;
  }
}

export function mountBrowse(
  target: Element,
  view: 'sites' | 'hosts' | 'networks',
  api: API,
  open: (id: string, type: string) => void,
  enumLabel: (field: string, value: string) => string
) {
  unmountBrowse();
  root = createRoot(target);
  root.render(<Browse view={view} api={api} open={open} enumLabel={enumLabel} />);
}

function Browse({
  view,
  api,
  open,
  enumLabel,
}: {
  view: 'sites' | 'hosts' | 'networks';
  api: API;
  open: (id: string, type: string) => void;
  enumLabel: (field: string, value: string) => string;
}) {
  const { i18n } = useTranslation();
  const en = i18n.language.startsWith('en');
  const tx = (zh: string, english: string) => (en ? english : zh);
  const [mode, setMode] = useState<'list' | 'tree'>('tree');
  const [items, setItems] = useState<Asset[]>([]);
  const [services, setServices] = useState<Asset[]>([]);
  const [ips, setIPs] = useState<Asset[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = () => {
    setLoading(true);
    setError('');
    const type = { sites: 'location', hosts: 'host', networks: 'network' }[view];
    Promise.all([
      api<Asset[]>('/api/browse?type=' + type),
      ...(view === 'hosts' ? ['service', 'ip'].map((value) => api<Asset[]>('/api/browse?type=' + value)) : []),
    ])
      .then(([assets, other, addresses]) => {
        setItems(view === 'sites' ? assets.filter((item) => item.fields?.kind === '站点') : assets);
        setServices(other || []);
        setIPs(addresses || []);
        setLoading(false);
      })
      .catch((e) => {
        setError(String(e));
        setLoading(false);
      });
  };

  useEffect(load, [view]);

  const title = {
    sites: tx('站点', 'Sites'),
    hosts: tx('设备与主机', 'Devices & hosts'),
    networks: tx('网段', 'Networks'),
  }[view];

  return (
    <>
      <div className="hero">
        <h1>{title}</h1>
        <p className="muted">
          {view === 'sites'
            ? tx('查看接入、网段与路由设备。', 'View uplinks, networks and routers.')
            : tx('按资产浏览清册。', 'Browse the catalog by asset.')}
        </p>
      </div>
      {view === 'hosts' && (
        <div className="filter-toolbar">
          <div className="view-switch" role="group" aria-label={tx('主机视图', 'Host view')}>
            <Button variant={mode === 'list' ? 'default' : 'outline'} aria-pressed={mode === 'list'} onClick={() => setMode('list')}>
              {tx('列表', 'List')}
            </Button>
            <Button variant={mode === 'tree' ? 'default' : 'outline'} aria-pressed={mode === 'tree'} onClick={() => setMode('tree')}>
              {tx('树', 'Tree')}
            </Button>
          </div>
        </div>
      )}
      {loading ? (
        <div className="notice">{tx('正在加载…', 'Loading…')}</div>
      ) : error ? (
        <div className="error" role="alert">
          {error} <Button onClick={load}>{tx('重试', 'Retry')}</Button>
        </div>
      ) : !items.length ? (
        <div className="empty">{tx('暂无记录', 'No records yet')}</div>
      ) : view === 'hosts' && mode === 'list' ? (
        <CatalogTable headers={[tx('名称', 'Name'), tx('类型', 'Type'), tx('状态', 'Status'), 'ID']}>
          {items.map((item) => {
            const statusValue = item.status || '在用';
            return (
              <tr key={item.id} className="card" onClick={() => open(item.id, item.type)}>
                <td className="table-name">{item.name}</td>
                <td>{enumLabel('kind', item.fields?.kind || '')}</td>
                <td>
                  <StatusBadge status={statusValue} label={enumLabel('status', statusValue)} />
                </td>
                <td className="mono">{item.id}</td>
              </tr>
            );
          })}
        </CatalogTable>
      ) : view === 'hosts' ? (
        <HostTree
          hosts={items as TreeAsset[]}
          services={services as TreeAsset[]}
          ips={ips as TreeAsset[]}
          open={open}
          enumLabel={enumLabel}
          en={en}
        />
      ) : (
        <div className="grid">
          {items.map((item) => (
            <article
              className="card"
              key={item.id}
              tabIndex={0}
              role="button"
              onClick={() => open(item.id, item.type)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') open(item.id, item.type);
              }}
            >
              <span className="tag">{title}</span>
              <div className="card-title">{item.name}</div>
              <div className="muted mono">{view === 'networks' ? item.fields?.cidr : item.id}</div>
            </article>
          ))}
        </div>
      )}
    </>
  );
}
