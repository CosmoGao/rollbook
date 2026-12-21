import React from 'react';
import { deviceStatus } from '../monitor-fields';
import { ChevronRight } from 'lucide-react';
import { clsx } from 'clsx';
import { Button } from './ui/button';
import { StatusBadge } from './ui/badge';
import { CopyButton } from './ui/copy-button';

export type TreeAsset = {
  id: string;
  type: string;
  name: string;
  status?: string;
  retired_at?: string;
  site_id?: string;
  site_name?: string;
  primary_ip?: string;
  kind?: string;
  fields?: Record<string, any>;
};

export function HostTree({
  hosts,
  services,
  ips,
  open,
  enumLabel,
  en,
}: {
  hosts: TreeAsset[];
  services: TreeAsset[];
  ips: TreeAsset[];
  open: (id: string, type: string) => void;
  enumLabel: (field: string, value: string) => string;
  en: boolean;
}) {
  const byHost = (list: TreeAsset[], host: string) => list.filter((item) => item.fields?.host_id === host);
  const rank = (item: TreeAsset) =>
    (({ 物理机: 0, NAS: 0, 虚拟机: 1, LXC: 2, 容器: 2, 网络设备: 3 } as Record<string, number>)[
      item.fields?.kind
    ] ?? 4);
  const children = (host: TreeAsset) => [
    ...hosts
      .filter((item) => item.fields?.parent_host_id === host.id)
      .sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name)),
    ...byHost(services, host.id),
  ];
  const seen = new Set<string>();

  const node = (item: TreeAsset, depth = 0): React.ReactNode => {
    if (seen.has(item.id)) return null;
    seen.add(item.id);
    const childItems = children(item);
    const hasChildren = childItems.length > 0;
    const ipHost = item.type === 'service' ? item.fields?.host_id : item.id;
    const ipList = item.primary_ip
      ? [item.primary_ip]
      : byHost(ips, ipHost)
          .map((address) => String(address.fields?.address || ''))
          .filter(Boolean);
    const ipDisplay = ipList.join(', ');
    const statusValue = item.status || '在用';
    const monitor = item.fields?.monitor;
    const statusText = item.retired_at ? (en ? 'Retired' : '已退役') : enumLabel('status', statusValue);
    const kindText =
      item.type === 'host'
        ? enumLabel('kind', item.kind || item.fields?.kind || '')
        : en
          ? 'Service'
          : '服务';

    return (
      <details
        className={clsx('tree-node', !hasChildren && 'tree-node-leaf')}
        key={item.id}
        open={depth < 2}
      >
        <summary className="tree-row">
          <span className="tree-chevron" aria-hidden="true">
            {hasChildren ? <ChevronRight size={14} /> : <span className="tree-leaf-dot" />}
          </span>
          <span
            className="tree-title"
            onClick={(event) => {
              event.preventDefault();
              open(item.id, item.type);
            }}
          >
            {item.name}
          </span>
          <span className="tree-meta">
            {kindText && <span className="tree-kind">{kindText}</span>}
            {monitor ? <span>{item.fields?.model}</span> : ipDisplay ? (
              <span className="ip-copy-wrap tree-ip-wrap">
                <span className="mono tree-ip">{ipDisplay}</span>
                <CopyButton
                  value={ipList[0]}
                  en={en}
                  iconOnly
                  revealOnHover
                  stopPropagation
                  preventDefault
                  ariaLabel={(en ? 'Copy ' : '复制 ') + ipList[0]}
                />
              </span>
            ) : (
              <span className="tree-no-ip">{en ? 'No IP registered' : '未登记 IP'}</span>
            )}
            <StatusBadge {...deviceStatus(monitor, statusValue, statusText, en)} />
          </span>
          <Button
            variant="link"
            size="compact"
            className="tree-view-link"
            onClick={(event) => {
              event.preventDefault();
              open(item.id, item.type);
            }}
          >
            {en ? 'View' : '查看'}
          </Button>
        </summary>
        {hasChildren && (
          <div className="tree-children">{childItems.map((child) => node(child, depth + 1))}</div>
        )}
      </details>
    );
  };

  const roots = hosts
    .filter((item) => !item.fields?.parent_host_id || !hosts.some((host) => host.id === item.fields?.parent_host_id))
    .sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
  const sites = [
    ...new Map(
      roots.map((item) => [item.site_id || '', item.site_name || (en ? 'Unknown site' : '未指定站点')])
    ).entries(),
  ].sort((a, b) => a[1].localeCompare(b[1]));
  const siteSections = sites.map(([id, name]) => (
    <section className="section host-site" key={id}>
      <h2>{name}</h2>
      <div className="host-tree-list">
        {roots.filter((item) => (item.site_id || '') === id).map((item) => node(item))}
      </div>
    </section>
  ));
  const orphans = hosts.filter((item) => !seen.has(item.id));

  return (
    <div className="host-tree">
      {siteSections}
      {orphans.length > 0 && (
        <section className="section host-site">
          <div className="host-tree-list">{orphans.map((item) => node(item))}</div>
        </section>
      )}
    </div>
  );
}
