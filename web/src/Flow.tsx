import React, { useEffect, useState } from 'react';
import { createRoot, Root } from 'react-dom/client';
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  Node,
  Edge,
  MarkerType,
  Position,
  type ColorMode,
} from '@xyflow/react';
import dagre from 'dagre';
import '@xyflow/react/dist/style.css';

type GraphDetail = {
  id: string;
  name: string;
  type: string;
  kind?: string;
  count?: number;
  focus?: boolean;
  label?: React.ReactNode;
  width?: number;
  height?: number;
};
type GraphEdge = { from: string; to: string; kind: string; count?: number };
type Graph = { nodes?: string[]; details?: GraphDetail[]; edges?: GraphEdge[] };

let root: Root | undefined;

export function unmountFlow() {
  if (root) {
    root.unmount();
    root = undefined;
  }
}

function readColorMode(): ColorMode {
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
}

function FlowCanvas({
  nodes,
  edges,
  defaultViewport,
  showMiniMap,
  details,
  onOpen,
}: {
  nodes: Node[];
  edges: Edge[];
  defaultViewport: { x: number; y: number; zoom: number };
  showMiniMap: boolean;
  details: GraphDetail[];
  onOpen: (id: string, type: string) => void;
}) {
  const [colorMode, setColorMode] = useState<ColorMode>(readColorMode);

  useEffect(() => {
    const sync = () => setColorMode(readColorMode());
    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme'],
    });
    return () => observer.disconnect();
  }, []);

  return (
    <ReactFlow
      colorMode={colorMode}
      nodes={nodes}
      edges={edges}
      minZoom={0.05}
      defaultViewport={defaultViewport}
      nodesDraggable={false}
      onNodeClick={(_, node) =>
        onOpen(node.id, details.find((item) => item.id === node.id)?.type || node.id.split(':')[0])
      }
    >
      <Background />
      <Controls />
      {showMiniMap && <MiniMap />}
    </ReactFlow>
  );
}

export function mountFlow(
  target: Element,
  data: Graph,
  onOpen: (id: string, type: string) => void,
  direction: 'TB' | 'LR' = 'TB'
) {
  unmountFlow();
  const details: GraphDetail[] = data.details?.length
    ? data.details
    : (data.nodes || []).map((id) => ({ id, name: id, type: id.split(':')[0] }));
  const ids = new Set(details.map((item) => item.id));
  const links = (data.edges || []).filter((edge) => ids.has(edge.from) && ids.has(edge.to));
  const graph = new dagre.graphlib.Graph();
  graph.setGraph({
    rankdir: direction,
    nodesep: 42,
    ranksep: 100,
    marginx: 48,
    marginy: 48,
    ranker: 'network-simplex',
  });
  graph.setDefaultEdgeLabel(() => ({}));
  for (const item of details) graph.setNode(item.id, { width: item.width || 190, height: item.height || 66 });
  for (const edge of links) {
    if (!links.some((link) => link.kind === '包含') || ['包含', '宿主', '父主机'].includes(edge.kind)) {
      graph.setEdge(edge.from, edge.to);
    }
  }
  dagre.layout(graph);

  const english = document.documentElement.lang.startsWith('en');
  const typeLabel = (value: string) =>
    english
      ? (
          {
            location: 'Site',
            host: 'Host',
            service: 'Service',
            endpoint: 'Endpoint',
            物理机: 'Physical',
            虚拟机: 'VM',
            容器: 'Container',
            网络设备: 'Network device',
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
            站点: 'Site',
            机柜: 'Rack',
            房间: 'Room',
            桌面: 'Desk',
            服务: 'Service',
            入口: 'Endpoint',
          } as Record<string, string>
        )[value] || value
      : ({ location: '站点', host: '主机', service: '服务', endpoint: '入口' } as Record<string, string>)[
          value
        ] || value;

  const nodes: Node[] = details.map((item) => {
    const p = graph.node(item.id);
    const width = item.width || 190;
    const height = item.height || 66;
    return {
      id: item.id,
      sourcePosition: direction === 'LR' ? Position.Right : Position.Bottom,
      targetPosition: direction === 'LR' ? Position.Left : Position.Top,
      position: { x: p.x - width / 2, y: p.y - height / 2 },
      data: {
        label: item.label || (
          <span className="flow-label">
            <strong>{item.name}</strong>
            <small>
              {typeLabel(item.kind || item.type)}
              {item.count ? ' · +' + item.count : ''}
            </small>
          </span>
        ),
      },
      style: {
        width,
        height,
        border: item.focus ? '2px solid var(--color-focus)' : '1px solid var(--color-control-border)',
        borderRadius: 'var(--radius-control)',
        padding: item.label ? 0 : 8,
        background: 'var(--color-selected-bg)',
        color: 'var(--color-selected-fg)',
      },
    };
  });

  const edges: Edge[] = links.map((edge, index) => ({
    id: `${edge.from}-${edge.to}-${index}`,
    source: edge.from,
    target: edge.to,
    label: edge.kind + (edge.count && edge.count > 1 ? ' · ' + edge.count : ''),
    labelBgPadding: [6, 3],
    labelBgBorderRadius: 4,
    className: ['包含', '宿主', '父主机'].includes(edge.kind) ? 'flow-structural' : 'flow-relation',
    markerEnd: { type: MarkerType.ArrowClosed, color: 'var(--color-text-muted)' },
    style: {
      stroke: 'var(--color-text-muted)',
      strokeWidth: edge.count && edge.count > 1 ? 2 : 1,
    },
  }));

  const bounds = graph.graph();
  const width = target.clientWidth || 960;
  const height = target.clientHeight || 620;
  const zoom = Math.min(1, width / ((bounds.width || width) + 100), height / ((bounds.height || height) + 100));
  const defaultViewport = {
    x: (width - (bounds.width || width) * zoom) / 2,
    y: (height - (bounds.height || height) * zoom) / 2,
    zoom,
  };

  root = createRoot(target);
  root.render(
    <FlowCanvas
      nodes={nodes}
      edges={edges}
      defaultViewport={defaultViewport}
      showMiniMap={!details.some((item) => item.label)}
      details={details}
      onOpen={onOpen}
    />
  );
}
