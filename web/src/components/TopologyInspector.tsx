import React, { useEffect, useMemo } from 'react';
import { ChevronRight, ExternalLink, Focus, GitBranch, Network, ShieldAlert, X } from 'lucide-react';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { CopyButton } from './ui/copy-button';
import { enumLabel } from '../catalog-i18n';
import { typeLabel } from '../lib/field-labels';
import { isInstance, parentOf, siteOf, type LayerNode } from '../topology-model';

type TopologyInspectorProps = {
  node: LayerNode;
  allNodes: LayerNode[];
  byID: Map<string, LayerNode>;
  en: boolean;
  onClose: () => void;
  onSelectNode: (id: string) => void;
  onOpenDetail: (id: string, type: string) => void;
  onFocusNode: (id: string, type: string) => void;
  onViewAccess: (id: string) => void;
  onViewImpact: (id: string) => void;
};

function safeURL(value?: string): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) && url.host && !url.username && !url.password
      ? url.href
      : null;
  } catch {
    return null;
  }
}

export function TopologyInspector({
  node,
  allNodes,
  byID,
  en,
  onClose,
  onSelectNode,
  onOpenDetail,
  onFocusNode,
  onViewAccess,
  onViewImpact,
}: TopologyInspectorProps) {
  const tx = (zh: string, english: string) => (en ? english : zh);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      if (document.querySelector('[role="dialog"]')) return;
      event.preventDefault();
      onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const isUnassigned = node.id === '__unassigned__';
  const siteId = siteOf(node, byID);
  const siteNode = siteId && siteId !== node.id ? byID.get(siteId) : undefined;
  const parentId = parentOf(node, byID);
  const parentNode =
    parentId && parentId !== node.id && parentId !== siteId ? byID.get(parentId) : undefined;

  const { childHosts, childServices, childEndpoints, childLocations } = useMemo(() => {
    if (isUnassigned) {
      return {
        childLocations: [] as LayerNode[],
        childHosts: allNodes.filter((n) => n.type === 'host' && !siteOf(n, byID)),
        childServices: [] as LayerNode[],
        childEndpoints: [] as LayerNode[],
      };
    }
    if (node.type === 'location') {
      const locs = allNodes.filter((n) => n.type === 'location' && n.parent_id === node.id);
      const hosts =
        node.kind === '站点'
          ? allNodes.filter(
              (n) =>
                n.type === 'host' &&
                siteOf(n, byID) === node.id &&
                (!isInstance(n.kind) || !n.parent_id || !byID.has(n.parent_id))
            )
          : allNodes.filter((n) => n.type === 'host' && n.location_id === node.id);
      return {
        childLocations: locs,
        childHosts: hosts,
        childServices: [] as LayerNode[],
        childEndpoints: [] as LayerNode[],
      };
    }
    if (node.type === 'host') {
      return {
        childLocations: [] as LayerNode[],
        childHosts: allNodes.filter((n) => n.type === 'host' && n.parent_id === node.id),
        childServices: allNodes.filter((n) => n.type === 'service' && n.host_id === node.id),
        childEndpoints: [] as LayerNode[],
      };
    }
    if (node.type === 'service') {
      return {
        childLocations: [] as LayerNode[],
        childHosts: [] as LayerNode[],
        childServices: [] as LayerNode[],
        childEndpoints: allNodes.filter((n) => n.type === 'endpoint' && n.host_id === node.id),
      };
    }
    return {
      childLocations: [] as LayerNode[],
      childHosts: [] as LayerNode[],
      childServices: [] as LayerNode[],
      childEndpoints: [] as LayerNode[],
    };
  }, [allNodes, byID, isUnassigned, node]);

  const directChildren = [...childLocations, ...childHosts, ...childServices, ...childEndpoints];
  const safeNodeUrl = safeURL(node.url);

  // 对于 endpoint，如果其宿主是 service 或 host，也支持跳转到该宿主的访问链 / 影响面
  const graphTargetId =
    node.type === 'host' || node.type === 'service'
      ? node.id
      : node.type === 'endpoint' && node.host_id && ['host', 'service'].includes(byID.get(node.host_id)?.type || '')
        ? node.host_id
        : '';

  return (
    <aside
      className="topology-inspector"
      aria-label={tx('节点检视抽屉', 'Node inspector')}
      data-inspected-id={node.id}
    >
      <div className="topology-inspector-head">
        <div className="topology-inspector-title-group">
          <div className="topology-inspector-badges">
            <Badge tone="selected">{typeLabel(node.type, en)}</Badge>
            {node.kind && <Badge tone="neutral">{enumLabel('kind', node.kind)}</Badge>}
          </div>
          <h2>{node.name}</h2>
          {!isUnassigned && (
            <div className="topology-inspector-id">
              <span className="mono">{node.id}</span>
              <CopyButton
                value={node.id}
                en={en}
                iconOnly
                ariaLabel={(en ? 'Copy ' : '复制 ') + node.id}
              />
            </div>
          )}
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="topology-inspector-close"
          aria-label={tx('关闭检视抽屉', 'Close inspector')}
          onClick={onClose}
        >
          <X size={18} aria-hidden="true" />
        </Button>
      </div>

      <div className="topology-inspector-body">
        <dl className="topology-inspector-meta">
          {siteNode && (
            <div className="topology-inspector-row">
              <dt>{tx('所属站点', 'Site')}</dt>
              <dd>
                <button
                  type="button"
                  className="topology-inspector-link"
                  onClick={() => onSelectNode(siteNode.id)}
                >
                  {siteNode.name}
                </button>
              </dd>
            </div>
          )}
          {parentNode && (
            <div className="topology-inspector-row">
              <dt>
                {parentNode.type === 'location'
                  ? tx('所属位置', 'Location')
                  : parentNode.type === 'service'
                    ? tx('关联服务', 'Service')
                    : tx('上级宿主', 'Parent host')}
              </dt>
              <dd>
                <button
                  type="button"
                  className="topology-inspector-link"
                  onClick={() => onSelectNode(parentNode.id)}
                >
                  {parentNode.name}
                </button>
              </dd>
            </div>
          )}
          {node.ip && (
            <div className="topology-inspector-row">
              <dt>{tx('主 IP', 'Primary IP')}</dt>
              <dd>
                <span className="ip-copy-wrap">
                  <span className="mono">{node.ip}</span>
                  <CopyButton
                    value={node.ip}
                    en={en}
                    iconOnly
                    ariaLabel={(en ? 'Copy ' : '复制 ') + node.ip}
                  />
                </span>
              </dd>
            </div>
          )}
          {node.url && (
            <div className="topology-inspector-row">
              <dt>{tx('访问地址', 'Access URL')}</dt>
              <dd>
                <span className="ip-copy-wrap topology-inspector-url-wrap">
                  {safeNodeUrl ? (
                    <a
                      href={safeNodeUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mono topology-inspector-url"
                    >
                      <span>{node.url}</span>
                      <ExternalLink size={13} aria-hidden="true" />
                    </a>
                  ) : (
                    <span className="mono topology-inspector-url">{node.url}</span>
                  )}
                  <CopyButton
                    value={node.url}
                    en={en}
                    iconOnly
                    ariaLabel={(en ? 'Copy ' : '复制 ') + node.url}
                  />
                </span>
              </dd>
            </div>
          )}
        </dl>

        {directChildren.length > 0 && (
          <section className="topology-inspector-section">
            <div className="topology-inspector-section-head">
              <h3>
                {node.type === 'location'
                  ? tx('站点下级资产', 'Site assets')
                  : node.type === 'service'
                    ? tx('访问入口', 'Endpoints')
                    : tx('直接子实例与服务', 'Direct instances & services')}
              </h3>
              <span className="tab-count">{directChildren.length}</span>
            </div>
            <ul className="topology-inspector-children">
              {directChildren.map((child) => (
                <li key={child.id}>
                  <button
                    type="button"
                    className="topology-inspector-child"
                    onClick={() => onSelectNode(child.id)}
                  >
                    <div className="topology-inspector-child-main">
                      <span className="topology-inspector-child-name">{child.name}</span>
                      <span className="topology-inspector-child-sub">
                        <span>{child.kind ? enumLabel('kind', child.kind) : typeLabel(child.type, en)}</span>
                        {(child.ip || child.url) && (
                          <span className="mono">{child.ip || child.url}</span>
                        )}
                      </span>
                    </div>
                    <ChevronRight size={15} className="topology-inspector-child-arrow" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>

      <div className="topology-inspector-actions">
        {!isUnassigned && (
          <Button
            type="button"
            variant="default"
            className="topology-inspector-primary-action"
            onClick={() => onOpenDetail(node.id, node.type)}
          >
            {tx('打开资产详情', 'Open asset details')}
          </Button>
        )}
        <div className="topology-inspector-secondary-actions">
          {graphTargetId && (
            <>
              <Button
                type="button"
                variant="outline"
                onClick={() => onViewAccess(graphTargetId)}
              >
                <GitBranch size={15} aria-hidden="true" />
                <span>{tx('查看访问链', 'View access path')}</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => onViewImpact(graphTargetId)}
              >
                <ShieldAlert size={15} aria-hidden="true" />
                <span>{tx('查看影响面', 'View impact')}</span>
              </Button>
            </>
          )}
          {!isUnassigned && (node.type === 'location' || graphTargetId) && (
            <Button
              type="button"
              variant="outline"
              onClick={() => onFocusNode(graphTargetId || node.id, graphTargetId ? byID.get(graphTargetId)?.type || node.type : node.type)}
            >
              {node.type === 'location' ? (
                <Network size={15} aria-hidden="true" />
              ) : (
                <Focus size={15} aria-hidden="true" />
              )}
              <span>{tx('在拓扑中聚焦', 'Focus in topology')}</span>
            </Button>
          )}
        </div>
      </div>
    </aside>
  );
}
