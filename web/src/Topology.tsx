import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { useTranslation } from 'react-i18next';
import { mountFlow, unmountFlow } from './Flow.jsx';
import { openConfirm } from './components/ui/dialog-service';
import { drawLayers, siteOf, isInstance, type Layers, type DrawGraph } from './topology-model.js';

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
            <strong>{currentSite.name}</strong>
            <small>
              {tx('站点', 'Site')} · {hostList.filter((n) => !isInstance(n.kind)).length}{' '}
              {tx('台设备', 'devices')} · {hostList.filter((n) => isInstance(n.kind)).length}{' '}
              {tx('个实例', 'instances')} ·{' '}
              {
                data.nodes.filter(
                  (n) =>
                    n.type === 'service' &&
                    (currentSite.id === '__unassigned__' ? !siteOf(n, byID) : siteOf(n, byID) === currentSite.id)
                ).length
              }{' '}
              {tx('个服务', 'services')}
            </small>
          </header>
          <div className="topology-site-scroll">
            {[...groups].map(([locationID, hosts]) => (
              <section key={locationID}>
                <h3>{byID.get(locationID)?.name || currentSite.name}</h3>
                <div className="topology-host-grid">
                  {hosts.map((host) => {
                    const descendantsList = descendants(host.id);
                    const virtual = descendantsList.filter((n) => n.type === 'host' && isInstance(n.kind));
                    const services = descendantsList.filter((n) => n.type === 'service');
                    const isOpen = expanded.has(host.id) || level !== 'physical';
                    return (
                      <div className="topology-host-card" key={host.id}>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggle(host.id);
                          }}
                          aria-expanded={isOpen}
                        >
                          <strong>{host.name}</strong>
                          <small>
                            {kindName(host.kind)}
                            {host.ip ? ' · ' + host.ip : ''} · {virtual.length} {tx('个实例', 'instances')} ·{' '}
                            {services.length} {tx('个服务', 'services')}
                          </small>
                        </button>
                        <button
                          type="button"
                          className="ghost"
                          onClick={(e) => {
                            e.stopPropagation();
                            open(host.id, 'host');
                          }}
                        >
                          {tx('查看', 'View')}
                        </button>
                        {isOpen && (
                          <div className="topology-host-children">
                            {virtual.map((vm) => (
                              <div key={vm.id}>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    toggle(vm.id);
                                  }}
                                >
                                  {vm.name} · {kindName(vm.kind)}
                                </button>
                                <button
                                  type="button"
                                  className="ghost"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    open(vm.id, 'host');
                                  }}
                                >
                                  {tx('查看', 'View')}
                                </button>
                                {(level === 'all' || expanded.has(vm.id)) && (
                                  <small>
                                    {descendants(vm.id)
                                      .filter((n) => n.type === 'service')
                                      .map((n) => n.name)
                                      .join('、')}
                                  </small>
                                )}
                              </div>
                            ))}
                            {(level === 'all' || expanded.has(host.id)) &&
                              data.nodes
                                .filter((n) => n.type === 'service' && n.host_id === host.id)
                                .map((n) => (
                                  <button
                                    key={n.id}
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setFocus(n.id);
                                    }}
                                  >
                                    {n.name} · {tx('服务', 'Service')}
                                  </button>
                                ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        </div>
      );
      details.push({
        id: currentSite.id,
        name: currentSite.name,
        type: 'location',
        label,
        width: site ? 800 : 460,
        height: 390,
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

  useEffect(() => {
    unmountFlow();
    if (graph && canvas.current) {
      mountFlow(
        canvas.current,
        graph,
        (id, type) => {
          setFocus(id);
          if (view === 'assets' && (type === 'host' || type === 'location')) {
            setExpanded((previous) => {
              const next = new Set(previous);
              if (next.has(id)) next.delete(id);
              else next.add(id);
              return next;
            });
          } else {
            open(id, type);
          }
        },
        'LR'
      );
    }
    return () => unmountFlow();
  }, [graph, view]);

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
            '选择站点并逐层展开；点击主机展开子资产，选择聚焦对象查看访问或影响。',
            'Choose a site and expand its assets. Select a focus for access or impact.'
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
      <div ref={canvas} className="flow-container topology-flow" />
    </>
  );
}
