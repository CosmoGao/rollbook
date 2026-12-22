import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { useTranslation } from 'react-i18next';
import { ChevronRight } from 'lucide-react';
import { mountFlow, unmountFlow } from './Flow.jsx';
import { TopologyInspector } from './components/TopologyInspector';
import { openConfirm } from './components/ui/dialog-service';
import { drawLayers, siteOf, isInstance, type LayerNode, type Layers, type DrawGraph } from './topology-model.js';

type API = <T>(path: string, options?: RequestInit) => Promise<T>;
type Graph = {
  nodes: string[];
  details: { id: string; name: string; type: string; kind?: string }[];
  edges: { from: string; to: string; kind: string }[];
};
type Impact = {
  root: { id: string; name: string; type: string };
  hosts: { object: { id: string; name: string; type: string }; path: string[] }[];
  services: { object: { id: string; name: string; type: string }; path: string[] }[];
  endpoints: { object: { id: string; name: string; type: string }; path: string[] }[];
};

function scrollSiteCard(event: React.KeyboardEvent<HTMLDivElement>) {
  if (event.target !== event.currentTarget) return;
  const card = event.currentTarget;
  const max = card.scrollHeight - card.clientHeight;
  if (max <= 0) return;
  let next: number;
  switch (event.key) {
    case 'ArrowDown':
      next = card.scrollTop + 40;
      break;
    case 'ArrowUp':
      next = card.scrollTop - 40;
      break;
    case 'PageDown':
      next = card.scrollTop + card.clientHeight * 0.9;
      break;
    case 'PageUp':
      next = card.scrollTop - card.clientHeight * 0.9;
      break;
    case 'End':
      next = max;
      break;
    case 'Home':
      next = 0;
      break;
    case ' ':
      next = card.scrollTop + (event.shiftKey ? -1 : 1) * card.clientHeight * 0.9;
      break;
    default:
      return;
  }
  event.preventDefault();
  event.stopPropagation();
  card.scrollTop = Math.max(0, Math.min(max, next));
}

let root: Root | undefined;
export function unmountTopology() {
  unmountFlow();
  if (root) {
    root.unmount();
    root = undefined;
  }
}

export function mountTopology(
  target: Element,
  api: API,
  open: (id: string, type: string) => void
) {
  unmountTopology();
  root = createRoot(target);
  root.render(<Topology api={api} open={open} />);
}

function Topology({ api, open }: { api: API; open: (id: string, type: string) => void }) {
  const { i18n } = useTranslation();
  const en = i18n.language.startsWith('en');
  const tx = (zh: string, english: string) => (en ? english : zh);
  const initial = new URLSearchParams(location.search);
  const kindName = (kind?: string) =>
    en
      ? (
          {
            物理机: 'Physical',
            虚拟机: 'VM',
            网络设备: 'Network device',
            容器: 'Container',
            智能电视: 'Smart TV',
            游戏机: 'Game console',
            机顶盒与播放器: 'Media player',
            音箱与音频设备: 'Audio device',
            摄像头与门铃: 'Camera and doorbell',
            打印与扫描设备: 'Printer and scanner',
            智能家居中枢与网关: 'Smart home hub',
            家电: 'Appliance',
            传感器与控制器: 'Sensor and controller',
            其他设备: 'Other device',
            显示器: 'Monitor',
            机柜: 'Rack',
            房间: 'Room',
            站点: 'Site',
          } as Record<string, string>
        )[kind || ''] ||
        kind ||
        'Host'
      : kind || '主机';

  const [site, setSite] = useState(initial.get('site') || '');
  const [focus, setFocus] = useState(initial.get('focus') || '');
  const [view, setView] = useState<'assets' | 'access' | 'impact'>(
    initial.get('view') === 'impact' ? 'impact' : initial.get('view') === 'access' ? 'access' : 'assets'
  );
  const [level, setLevel] = useState<'physical' | 'virtual' | 'all'>('physical');
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [inspectedId, setInspectedId] = useState<string>('');
  const [data, setData] = useState<Layers | null>(null);
  const [graph, setGraph] = useState<DrawGraph | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const canvas = useRef<HTMLDivElement>(null);
  const request = useRef(0);

  useEffect(() => {
    let live = true;
    // 旧服务端过渡期使用三次 browse，避免前后端发布顺序造成空白拓扑。
    const fallback = () =>
      Promise.all(
        ['location', 'host', 'service'].map((type) =>
          api<{ id: string; name: string; type: string; fields?: Record<string, string> }[]>(
            '/api/browse?type=' + type
          )
        )
      ).then(
        (groups) =>
          ({
            nodes: groups.flat().map((item) => ({
              id: item.id,
              name: item.name,
              type: item.type as 'location' | 'host' | 'service',
              kind: item.fields?.kind,
              parent_id: item.fields?.parent_host_id || item.fields?.parent_id,
              location_id: item.fields?.location_id,
              host_id: item.fields?.host_id,
            })),
            edges: [],
          }) as Layers
      );
    api<Layers>('/api/topology/layers')
      .then((result) => (Array.isArray(result?.nodes) ? result : fallback()))
      .catch(fallback)
      .then((result) => {
        if (live) {
          setData(result);
          setLoading(false);
        }
      })
      .catch((e) => {
        if (live) {
          setError(String(e));
          setLoading(false);
        }
      });
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    const handler = (event: Event) => {
      const detail = (event as CustomEvent<{ id: string; view: string }>).detail;
      if (detail?.id) {
        setFocus(detail.id);
        setInspectedId(detail.id);
        setView(detail.view === 'impact' ? 'impact' : detail.view === 'access' ? 'access' : 'assets');
      }
    };
    window.addEventListener('rollbook:topology-focus', handler);
    return () => window.removeEventListener('rollbook:topology-focus', handler);
  }, []);

  const byID = useMemo(() => new Map((data?.nodes || []).map((n) => [n.id, n])), [data]);
  const sites = useMemo(() => (data?.nodes || []).filter((n) => n.type === 'location' && n.kind === '站点'), [data]);
  const hasUnassigned = useMemo(
    () => !!data?.nodes.some((n) => n.type === 'host' && !siteOf(n, byID)),
    [data, byID]
  );
  const choices = useMemo(
    () =>
      (data?.nodes || []).filter(
        (n) =>
          (n.type === 'host' || n.type === 'service') &&
          (!site || (site === '__unassigned__' ? !siteOf(n, byID) : siteOf(n, byID) === site))
      ),
    [data, site, byID]
  );

  const grouped = useMemo((): DrawGraph => {
    if (!data) return { details: [], edges: [] };
    const orphans = data.nodes.some((n) => n.type === 'host' && !siteOf(n, byID));
    const shown = [
      ...sites,
      ...(orphans
        ? [{ id: '__unassigned__', name: tx('未归属站点', 'Unassigned site'), type: 'location' as const, kind: '站点' }]
        : []),
    ].filter((n) => !site || n.id === site);
    const details: DrawGraph['details'] = [];
    const descendants = (id: string) => {
      const seen = new Set<string>([id]);
      const queue = [id];
      while (queue.length) {
        const parent = queue.shift()!;
        for (const node of data.nodes) {
          if ((node.parent_id || node.host_id) === parent && !seen.has(node.id)) {
            seen.add(node.id);
            queue.push(node.id);
          }
        }
      }
      return [...seen].map((key) => byID.get(key)!).filter(Boolean);
    };
    const toggle = (id: string) =>
      setExpanded((previous) => {
        const next = new Set(previous);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
      });

    for (const currentSite of shown) {
      const hostList = data.nodes.filter(
        (n) =>
          n.type === 'host' &&
          (currentSite.id === '__unassigned__' ? !siteOf(n, byID) : siteOf(n, byID) === currentSite.id)
      );
      const physical = hostList.filter(
        (n) => !isInstance(n.kind) || !n.parent_id || !hostList.some((parent) => parent.id === n.parent_id)
      );
      const groups = new Map<string, typeof physical>();
      for (const host of physical) {
        const id = byID.has(host.location_id || '') ? host.location_id! : currentSite.id;
        groups.set(id, [...(groups.get(id) || []), host]);
      }

      const siteServicesCount = data.nodes.filter(
        (n) =>
          n.type === 'service' &&
          (currentSite.id === '__unassigned__' ? !siteOf(n, byID) : siteOf(n, byID) === currentSite.id)
      ).length;

      // 按内容估算更合理的站点卡片高度，避免小站点出现冗余大面积空白或笨重写死滚动条
      const cardWidth = site ? 820 : 500;
      let estimatedHeight = 96;
      if (groups.size === 0) {
        estimatedHeight = 148;
      } else {
        for (const [, hosts] of groups) {
          estimatedHeight += 58;
          for (let i = 0; i < hosts.length; i += 2) {
            const pair = [hosts[i], hosts[i + 1]].filter(Boolean);
            const rowHeight = Math.max(
              ...pair.map((host) => {
                const desc = descendants(host.id).filter((n) => n.id !== host.id);
                const vmCount = desc.filter((n) => n.type === 'host' && isInstance(n.kind)).length;
                const directSvcCount = data.nodes.filter((n) => n.type === 'service' && n.host_id === host.id).length;
                const isOpen = expanded.has(host.id) || level !== 'physical';
                const nameLines = Math.max(1, Math.ceil(host.name.length / (site ? 28 : 16)));
                let h = 72 + (nameLines - 1) * 20;
                if (isOpen && (vmCount > 0 || directSvcCount > 0)) {
                  h += 16 + vmCount * 44 + directSvcCount * 38;
                }
                return h;
              })
            );
            estimatedHeight += rowHeight + 8;
          }
        }
      }
      const maxCardHeight = site ? 500 : 440;
      const cardHeight = Math.max(148, Math.min(maxCardHeight, estimatedHeight));

      const label = (
        <div
          className="topology-site-card nowheel nopan"
          role="region"
          aria-label={`${currentSite.name} ${tx('站点内容', 'site contents')}`}
          tabIndex={0}
          onKeyDown={scrollSiteCard}
          onClick={(event) => event.stopPropagation()}
        >
          <header>
            <button
              type="button"
              className="topology-site-title"
              data-node-id={currentSite.id}
              onClick={(event) => {
                event.stopPropagation();
                setInspectedId(currentSite.id);
              }}
            >
              <strong>{currentSite.name}</strong>
            </button>
            <small className="tabular-nums">
              {tx('站点', 'Site')} · {hostList.filter((n) => !isInstance(n.kind)).length}{' '}
              {tx('台设备', 'devices')} · {hostList.filter((n) => isInstance(n.kind)).length}{' '}
              {tx('个实例', 'instances')} · {siteServicesCount} {tx('个服务', 'services')}
            </small>
          </header>
          <div className="topology-site-scroll">
            {groups.size === 0 ? (
              <p className="topology-site-empty muted">{tx('该站点暂无设备或实例', 'No devices or instances in this site')}</p>
            ) : (
              [...groups].map(([locationID, hosts]) => (
                <section key={locationID}>
                  <h3>{byID.get(locationID)?.name || currentSite.name}</h3>
                  <div className="topology-host-grid">
                    {hosts.map((host) => {
                      const descendantsList = descendants(host.id).filter((n) => n.id !== host.id);
                      const virtual = descendantsList.filter((n) => n.type === 'host' && isInstance(n.kind));
                      const services = descendantsList.filter((n) => n.type === 'service');
                      const directServices = data.nodes.filter((n) => n.type === 'service' && n.host_id === host.id);
                      const hasChildren = virtual.length > 0 || directServices.length > 0;
                      const isOpen = expanded.has(host.id) || level !== 'physical';
                      return (
                        <div className="topology-host-card" key={host.id} data-node-id={host.id}>
                          <div className="topology-host-row">
                            <button
                              type="button"
                              className="topology-host-trigger"
                              onClick={(e) => {
                                e.stopPropagation();
                                setInspectedId(host.id);
                              }}
                            >
                              <span className="topology-host-head">
                                <strong>{host.name}</strong>
                                <span className="topology-kind-pill">{kindName(host.kind)}</span>
                              </span>
                              <span className="topology-host-meta">
                                {host.ip && <span className="mono topology-host-ip">{host.ip}</span>}
                                {virtual.length > 0 && (
                                  <span className="topology-count-chip tabular-nums">
                                    {virtual.length} {tx('实例', 'VMs')}
                                  </span>
                                )}
                                {services.length > 0 && (
                                  <span className="topology-count-chip tabular-nums">
                                    {services.length} {tx('服务', 'svc')}
                                  </span>
                                )}
                              </span>
                            </button>
                            {hasChildren && (
                              <button
                                type="button"
                                className="topology-expand-btn"
                                aria-expanded={isOpen}
                                aria-label={
                                  isOpen
                                    ? tx(`收起 ${host.name}`, `Collapse ${host.name}`)
                                    : tx(`展开 ${host.name}`, `Expand ${host.name}`)
                                }
                                onClick={(e) => {
                                  e.stopPropagation();
                                  toggle(host.id);
                                }}
                              >
                                <ChevronRight size={16} aria-hidden="true" />
                              </button>
                            )}
                          </div>
                          {isOpen && hasChildren && (
                            <div className="topology-host-children">
                              {virtual.map((vm) => {
                                const vmServices = descendants(vm.id).filter((n) => n.type === 'service');
                                const vmOpen = level === 'all' || expanded.has(vm.id);
                                return (
                                  <div className="topology-child-block" key={vm.id}>
                                    <div className="topology-child-row" data-node-id={vm.id}>
                                      <button
                                        type="button"
                                        className="topology-child-trigger"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setInspectedId(vm.id);
                                        }}
                                      >
                                        <span className="topology-child-name">{vm.name}</span>
                                        <span className="topology-kind-pill">{kindName(vm.kind)}</span>
                                        {vm.ip && <span className="mono topology-child-ip">{vm.ip}</span>}
                                        {vmServices.length > 0 && (
                                          <span className="topology-count-chip tabular-nums">
                                            {vmServices.length} {tx('服务', 'svc')}
                                          </span>
                                        )}
                                      </button>
                                      {vmServices.length > 0 && (
                                        <button
                                          type="button"
                                          className="topology-expand-btn topology-expand-btn-sm"
                                          aria-expanded={vmOpen}
                                          aria-label={
                                            vmOpen
                                              ? tx(`收起 ${vm.name}`, `Collapse ${vm.name}`)
                                              : tx(`展开 ${vm.name}`, `Expand ${vm.name}`)
                                          }
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            toggle(vm.id);
                                          }}
                                        >
                                          <ChevronRight size={14} aria-hidden="true" />
                                        </button>
                                      )}
                                    </div>
                                    {vmOpen && vmServices.length > 0 && (
                                      <div className="topology-child-services">
                                        {vmServices.map((svc) => (
                                          <button
                                            key={svc.id}
                                            type="button"
                                            className="topology-service-item"
                                            data-node-id={svc.id}
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              setInspectedId(svc.id);
                                            }}
                                          >
                                            <span>{svc.name}</span>
                                            <small>{tx('服务', 'Service')}</small>
                                          </button>
                                        ))}
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                              {directServices.map((svc) => (
                                <button
                                  key={svc.id}
                                  type="button"
                                  className="topology-service-item"
                                  data-node-id={svc.id}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setInspectedId(svc.id);
                                  }}
                                >
                                  <span>{svc.name}</span>
                                  <small>{tx('服务', 'Service')}</small>
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </section>
              ))
            )}
          </div>
        </div>
      );
      details.push({
        id: currentSite.id,
        name: currentSite.name,
        type: 'location',
        label,
        width: cardWidth,
        height: cardHeight,
      });
    }
    const edges = new Map<string, { from: string; to: string; kind: string; count: number }>();
    for (const edge of data.edges) {
      const a = byID.get(edge.from);
      const b = byID.get(edge.to);
      if (!a || !b) continue;
      const from = siteOf(a, byID);
      const to = siteOf(b, byID);
      if (!from || !to || from === to || !shown.some((n) => n.id === from) || !shown.some((n) => n.id === to)) {
        continue;
      }
      const pair = [from, to].sort();
      const key = pair.join('|');
      const old = edges.get(key);
      if (old) old.count++;
      else edges.set(key, { from: pair[0], to: pair[1], kind: '站点互通', count: 1 });
    }
    return { details, edges: [...edges.values()] };
  }, [data, site, sites, byID, expanded, level, en]);

  useEffect(() => {
    const token = ++request.current;
    setError('');
    if (!data) return;
    if (view === 'assets') {
      setGraph(focus ? drawLayers(data, site, level, expanded, focus) : grouped);
      return;
    }
    if (!focus) {
      setGraph(null);
      return;
    }
    const selected = byID.get(focus);
    if (!selected || !['host', 'service'].includes(selected.type)) {
      setGraph(null);
      return;
    }
    if (view === 'access') {
      setGraph(null);
      api<Graph>(
        '/api/' + (selected.type === 'host' ? 'hosts' : 'services') + '/' + encodeURIComponent(focus) + '/topology?view=access&depth=1'
      )
        .then((result) => {
          if (token !== request.current) return;
          const allowed = new Set(result.nodes?.length ? result.nodes : (result.details || []).map((n) => n.id));
          setGraph({
            details: (result.details || [])
              .filter((n) => allowed.has(n.id))
              .map((n) => ({
                ...n,
                name: byID.get(n.id)?.url || (byID.get(n.id)?.ip ? n.name + ' · ' + byID.get(n.id)?.ip : n.name),
                focus: n.id === focus,
              })),
            edges: result.edges || [],
          });
        })
        .catch((e) => {
          if (token === request.current) setError(String(e));
        });
    } else {
      setGraph(null);
      api<Impact>(
        '/api/' + (selected.type === 'host' ? 'hosts' : 'services') + '/' + encodeURIComponent(focus) + '/impact?recursive=1'
      )
        .then((result) => {
          if (token !== request.current) return;
          const items = [
            result.root,
            ...(result.hosts || []).map((x) => x.object),
            ...(result.services || []).map((x) => x.object),
            ...(result.endpoints || []).map((x) => x.object),
          ];
          const details = [
            ...new Map(
              items.map((n) => [
                n.id,
                {
                  id: n.id,
                  name: byID.get(n.id)?.url || n.name,
                  type: n.type,
                  kind: byID.get(n.id)?.kind,
                  focus: n.id === focus,
                },
              ])
            ).values(),
          ];
          const edges = new Map<string, { from: string; to: string; kind: string; count: number }>();
          for (const group of [result.hosts || [], result.services || [], result.endpoints || []]) {
            for (const item of group) {
              for (let i = 0; i < item.path.length - 1; i++) {
                const from = item.path[i];
                const to = item.path[i + 1];
                if (!details.some((n) => n.id === from) || !details.some((n) => n.id === to)) continue;
                const key = from + '|' + to;
                const old = edges.get(key);
                if (old) old.count++;
                else edges.set(key, { from, to, kind: '影响', count: 1 });
              }
            }
          }
          setGraph({ details, edges: [...edges.values()] });
        })
        .catch((e) => {
          if (token === request.current) setError(String(e));
        });
    }
  }, [data, site, level, expanded, focus, view, byID, grouped]);

  const viewportKey = `${view}|${site}|${focus}`;

  useEffect(() => {
    if (graph && canvas.current) {
      mountFlow(
        canvas.current,
        graph,
        (id) => {
          setInspectedId(id);
        },
        'LR',
        viewportKey
      );
    } else {
      unmountFlow();
    }
  }, [graph, viewportKey]);

  useEffect(() => {
    return () => unmountFlow();
  }, []);

  // 轻量同步选中高亮属性，不重新挂载 ReactFlow，保留滚动与缩放视口
  useEffect(() => {
    const container = canvas.current;
    if (!container) return;
    container.querySelectorAll<HTMLElement>('[data-inspected="true"]').forEach((el) => {
      el.removeAttribute('data-inspected');
    });
    if (!inspectedId) return;
    const escaped = CSS.escape(inspectedId);
    container.querySelectorAll<HTMLElement>(`[data-node-id="${escaped}"], .react-flow__node[data-id="${escaped}"]`).forEach((el) => {
      el.setAttribute('data-inspected', 'true');
    });
  }, [inspectedId, graph]);

  const inspectedNode = useMemo<LayerNode | null>(() => {
    if (!inspectedId) return null;
    if (inspectedId === '__unassigned__') {
      return {
        id: '__unassigned__',
        name: tx('未归属站点', 'Unassigned site'),
        type: 'location',
        kind: '站点',
      };
    }
    const found = byID.get(inspectedId);
    if (found) return found;
    const fallback = graph?.details.find((item) => item.id === inspectedId);
    if (!fallback) return null;
    const type = (['location', 'host', 'service', 'endpoint'].includes(fallback.type)
      ? fallback.type
      : 'host') as LayerNode['type'];
    return {
      id: fallback.id,
      name: fallback.name,
      type,
      kind: fallback.kind,
    };
  }, [inspectedId, byID, graph, en]);

  const updateURL = (nextSite = site, nextFocus = focus, nextView = view) => {
    const params = new URLSearchParams();
    if (nextSite) params.set('site', nextSite);
    if (nextFocus) params.set('focus', nextFocus);
    if (nextView !== 'assets') params.set('view', nextView);
    history.replaceState({}, '', '/topology' + (params.size ? '?' + params : ''));
  };

  const chooseSite = (value: string) => {
    setSite(value);
    if (focus && value && byID.get(focus) && siteOf(byID.get(focus)!, byID) !== value) {
      setFocus('');
      updateURL(value, '');
    } else {
      updateURL(value);
    }
  };

  const chooseFocus = (value: string) => {
    setFocus(value);
    updateURL(site, value);
  };

  const chooseView = (value: 'assets' | 'access' | 'impact') => {
    setView(value);
    updateURL(site, focus, value);
  };

  const chooseLevel = async (value: 'physical' | 'virtual' | 'all') => {
    if (value === 'all' && !focus) {
      const confirmed = await openConfirm({
        title: tx('展开全部节点', 'Expand all nodes'),
        description: tx('全部展开可能产生大量节点，确定继续吗？', 'Expand every node? This may be a large graph.'),
        confirmLabel: tx('继续展开', 'Expand all'),
        cancelLabel: tx('取消', 'Cancel'),
      });
      if (!confirmed) return;
    }
    setLevel(value);
  };

  return (
    <>
      <div className="hero">
        <h1>{tx('拓扑', 'Topology')}</h1>
        <p className="muted">
          {tx(
            '选择站点并逐层展开；点击任意节点在右侧检视详情与跳转访问链或影响面。',
            'Choose a site and expand assets; click any node to inspect details, access paths, or impact.'
          )}
        </p>
      </div>
      <div className="topology-toolbar">
        <label>
          {tx('站点', 'Site')}
          <select aria-label={tx('站点', 'Site')} value={site} onChange={(e) => chooseSite(e.target.value)}>
            <option value="">{tx('全部站点', 'All sites')}</option>
            {hasUnassigned && <option value="__unassigned__">{tx('未归属站点', 'Unassigned site')}</option>}
            {sites.map((n) => (
              <option key={n.id} value={n.id}>
                {n.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          {tx('聚焦对象', 'Focus')}
          <select
            aria-label={tx('聚焦对象', 'Focus')}
            value={focus}
            onChange={(e) => chooseFocus(e.target.value)}
          >
            <option value="">{tx('请选择', 'Select')}</option>
            {choices.map((n) => (
              <option key={n.id} value={n.id}>
                {n.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          {tx('展开到', 'Expand to')}
          <select
            aria-label={tx('展开到', 'Expand to')}
            value={level}
            onChange={(e) => void chooseLevel(e.target.value as typeof level)}
          >
            <option value="physical">{tx('设备与独立实例', 'Devices and independent instances')}</option>
            <option value="virtual">{tx('展开部署实例', 'Expand deployment instances')}</option>
            <option value="all">{tx('全部（含服务与入口）', 'All, including services and endpoints')}</option>
          </select>
        </label>
      </div>
      <div className="topology-tabs" role="tablist" aria-label={tx('拓扑视图', 'Topology view')}>
        {(
          [
            ['assets', '资产分层', 'Assets'],
            ['access', '访问链', 'Access path'],
            ['impact', '影响面', 'Impact'],
          ] as const
        ).map(([value, zh, english]) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={view === value}
            onClick={() => chooseView(value)}
          >
            {tx(zh, english)}
          </button>
        ))}
      </div>
      {loading && <div className="notice">{tx('正在加载…', 'Loading…')}</div>}
      {error && (
        <div className="error" role="alert">
          {error}
        </div>
      )}
      {!loading && !error && view !== 'assets' && !focus && (
        <div className="empty">
          {tx(
            '先选择服务或主机，再查看' + (view === 'access' ? '访问链' : '影响面'),
            'Select a service or host first'
          )}
        </div>
      )}
      {!loading && !error && view === 'assets' && !graph?.details.length && (
        <div className="empty">{tx('该站点暂无资产', 'No assets at this site')}</div>
      )}
      <div className={'topology-workspace' + (inspectedNode ? ' has-inspector' : '')}>
        <div ref={canvas} className="flow-container topology-flow" />
        {inspectedNode && (
          <TopologyInspector
            node={inspectedNode}
            allNodes={data?.nodes || []}
            byID={byID}
            en={en}
            onClose={() => setInspectedId('')}
            onSelectNode={(id) => setInspectedId(id)}
            onOpenDetail={(id, type) => open(id, type)}
            onFocusNode={(id, type) => {
              if (type === 'location') {
                const targetSite = byID.get(id)?.kind === '站点' ? id : siteOf(byID.get(id)!, byID) || '';
                setSite(targetSite);
                setFocus('');
                setView('assets');
                updateURL(targetSite, '', 'assets');
              } else {
                setFocus(id);
                setView('assets');
                updateURL(site, id, 'assets');
              }
            }}
            onViewAccess={(id) => {
              setFocus(id);
              setView('access');
              updateURL(site, id, 'access');
            }}
            onViewImpact={(id) => {
              setFocus(id);
              setView('impact');
              updateURL(site, id, 'impact');
            }}
          />
        )}
      </div>
    </>
  );
}
