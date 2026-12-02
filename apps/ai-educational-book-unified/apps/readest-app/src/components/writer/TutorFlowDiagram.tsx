export interface TutorFlowNode {
  id: string;
  label: string;
  level: number;
  order: number;
}

export interface TutorFlowEdge {
  from: string;
  to: string;
}

export interface TutorFlowchart {
  direction: 'TB' | 'LR';
  nodes: TutorFlowNode[];
  edges: TutorFlowEdge[];
  levelCount: number;
  maxNodesPerLevel: number;
}

const MAX_NODES = 8;
const MAX_EDGES = 10;
const MAX_LEVELS = 6;
const MAX_NODES_PER_LEVEL = 4;
const NODE_WIDTH = 172;
const NODE_HEIGHT = 64;
const GAP_X = 48;
const GAP_Y = 36;
const MARGIN = 20;

export function parseTutorFlowchart(source: string): TutorFlowchart | null {
  const lines = source
    .replace(/\r/g, '')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('%%'));
  const header = lines.shift()?.match(/^(?:flowchart|graph)\s+(TB|TD|LR)$/i);
  if (!header || lines.length < 1 || lines.length > MAX_EDGES) return null;

  const direction: TutorFlowchart['direction'] = header[1]!.toUpperCase() === 'LR' ? 'LR' : 'TB';
  const nodes = new Map<string, { id: string; label: string; explicitLabel: boolean }>();
  const edges: TutorFlowEdge[] = [];
  const edgeKeys = new Set<string>();
  const edgePattern =
    /^([A-Za-z][A-Za-z0-9_-]{0,15})(?:\[([^\]\r\n]{1,64})\])?\s*-->\s*([A-Za-z][A-Za-z0-9_-]{0,15})(?:\[([^\]\r\n]{1,64})\])?$/;

  const addNode = (id: string, rawLabel?: string): boolean => {
    const label = rawLabel?.trim().replace(/\s+/g, ' ');
    if (rawLabel !== undefined && (!label || Array.from(label).length > 60)) return false;
    const existing = nodes.get(id);
    if (!existing) {
      nodes.set(id, { id, label: label || id, explicitLabel: Boolean(label) });
    } else if (label && existing.explicitLabel && existing.label !== label) {
      return false;
    } else if (label && !existing.explicitLabel) {
      existing.label = label;
      existing.explicitLabel = true;
    }
    return nodes.size <= MAX_NODES;
  };

  for (const line of lines) {
    const match = edgePattern.exec(line);
    if (!match) return null;
    const from = match[1];
    const fromLabel = match[2];
    const to = match[3];
    const toLabel = match[4];
    if (!from || !to || !addNode(from, fromLabel) || !addNode(to, toLabel)) return null;
    const key = from + '->' + to;
    if (!edgeKeys.has(key)) {
      edgeKeys.add(key);
      edges.push({ from, to });
    }
  }

  if (nodes.size < 2 || edges.length < 1) return null;
  const incoming = new Map([...nodes.keys()].map((id) => [id, 0]));
  const outgoing = new Map([...nodes.keys()].map((id) => [id, [] as string[]]));
  for (const edge of edges) {
    incoming.set(edge.to, (incoming.get(edge.to) ?? 0) + 1);
    outgoing.get(edge.from)?.push(edge.to);
  }
  const roots = [...incoming].filter(([, count]) => count === 0).map(([id]) => id);
  if (roots.length !== 1) return null;

  const levels = new Map<string, number>([[roots[0]!, 0]]);
  const queue = [roots[0]!];
  for (let cursor = 0; cursor < queue.length; cursor += 1) {
    const from = queue[cursor];
    if (!from) continue;
    const nextLevel = (levels.get(from) ?? 0) + 1;
    for (const to of outgoing.get(from) ?? []) {
      levels.set(to, Math.max(levels.get(to) ?? 0, nextLevel));
      incoming.set(to, (incoming.get(to) ?? 0) - 1);
      if (incoming.get(to) === 0) queue.push(to);
    }
  }
  if (queue.length !== nodes.size) return null;
  for (const edge of edges) {
    if (levels.get(edge.to) !== (levels.get(edge.from) ?? -2) + 1) return null;
  }

  const groups = new Map<number, string[]>();
  for (const id of nodes.keys()) {
    const level = levels.get(id);
    if (level === undefined) return null;
    const group = groups.get(level) ?? [];
    group.push(id);
    groups.set(level, group);
  }
  const levelCount = Math.max(...groups.keys()) + 1;
  const maxNodesPerLevel = Math.max(...[...groups.values()].map((group) => group.length));
  if (levelCount > MAX_LEVELS || maxNodesPerLevel > MAX_NODES_PER_LEVEL) return null;

  const order = new Map([...nodes.keys()].map((id, index) => [id, index]));
  return {
    direction,
    nodes: [...nodes.values()].map((node) => ({
      id: node.id,
      label: node.label,
      level: levels.get(node.id) ?? 0,
      order: order.get(node.id) ?? 0,
    })),
    edges,
    levelCount,
    maxNodesPerLevel,
  };
}

function wrapLabel(label: string): string[] {
  const chars = Array.from(label);
  const chunks: string[] = [];
  for (let offset = 0; offset < chars.length && chunks.length < 3; offset += 18) {
    chunks.push(chars.slice(offset, offset + 18).join(''));
  }
  if (chars.length > 54 && chunks.length === 3) {
    chunks[2] = chunks[2]!.slice(0, 17) + '…';
  }
  return chunks;
}

export function TutorFlowDiagram({ source }: { source: string }) {
  const chart = parseTutorFlowchart(source);
  if (!chart) return null;

  const groups = new Map<number, TutorFlowNode[]>();
  for (const node of chart.nodes) {
    const group = groups.get(node.level) ?? [];
    group.push(node);
    groups.set(node.level, group);
  }
  for (const group of groups.values()) group.sort((left, right) => left.order - right.order);

  const width =
    chart.direction === 'LR'
      ? MARGIN * 2 + chart.levelCount * NODE_WIDTH + (chart.levelCount - 1) * GAP_X
      : MARGIN * 2 + chart.maxNodesPerLevel * NODE_WIDTH + (chart.maxNodesPerLevel - 1) * GAP_X;
  const height =
    chart.direction === 'LR'
      ? MARGIN * 2 + chart.maxNodesPerLevel * NODE_HEIGHT + (chart.maxNodesPerLevel - 1) * GAP_Y
      : MARGIN * 2 + chart.levelCount * NODE_HEIGHT + (chart.levelCount - 1) * GAP_Y;
  const positions = new Map<string, { x: number; y: number }>();

  for (const [level, group] of groups) {
    group.forEach((node, slot) => {
      positions.set(
        node.id,
        chart.direction === 'LR'
          ? { x: MARGIN + level * (NODE_WIDTH + GAP_X), y: MARGIN + slot * (NODE_HEIGHT + GAP_Y) }
          : { x: MARGIN + slot * (NODE_WIDTH + GAP_X), y: MARGIN + level * (NODE_HEIGHT + GAP_Y) },
      );
    });
  }

  return (
    <figure className='my-2 rounded-lg border border-base-300 p-2' aria-label='학습 흐름도'>
      <svg
        role='img'
        aria-label='AI 학습 흐름도'
        viewBox={`0 0 ${width} ${height}`}
        className='h-auto max-h-80 w-full text-base-content'
      >
        <title>AI 학습 흐름도</title>
        {chart.edges.map((edge) => {
          const from = positions.get(edge.from);
          const to = positions.get(edge.to);
          if (!from || !to) return null;
          const x1 = chart.direction === 'LR' ? from.x + NODE_WIDTH : from.x + NODE_WIDTH / 2;
          const y1 = chart.direction === 'LR' ? from.y + NODE_HEIGHT / 2 : from.y + NODE_HEIGHT;
          const x2 = chart.direction === 'LR' ? to.x : to.x + NODE_WIDTH / 2;
          const y2 = chart.direction === 'LR' ? to.y + NODE_HEIGHT / 2 : to.y;
          const lineX2 = chart.direction === 'LR' ? x2 - 8 : x2;
          const lineY2 = chart.direction === 'LR' ? y2 : y2 - 8;
          const arrowPoints =
            chart.direction === 'LR'
              ? `${x2 - 10},${y2 - 5} ${x2},${y2} ${x2 - 10},${y2 + 5}`
              : `${x2 - 5},${y2 - 10} ${x2},${y2} ${x2 + 5},${y2 - 10}`;
          return (
            <g key={edge.from + '->' + edge.to} aria-hidden='true'>
              <line x1={x1} y1={y1} x2={lineX2} y2={lineY2} stroke='currentColor' strokeWidth='2' />
              <polygon points={arrowPoints} fill='currentColor' />
            </g>
          );
        })}
        {chart.nodes.map((node) => {
          const position = positions.get(node.id);
          if (!position) return null;
          const lines = wrapLabel(node.label);
          const startY = position.y + NODE_HEIGHT / 2 - ((lines.length - 1) * 16) / 2 + 5;
          return (
            <g key={node.id}>
              <rect
                x={position.x}
                y={position.y}
                width={NODE_WIDTH}
                height={NODE_HEIGHT}
                rx='10'
                fill='rgba(127, 127, 127, 0.08)'
                stroke='currentColor'
                strokeWidth='1.5'
              />
              <text
                x={position.x + NODE_WIDTH / 2}
                y={startY}
                textAnchor='middle'
                fontSize='13'
                fill='currentColor'
              >
                {lines.map((line, index) => (
                  <tspan key={index} x={position.x + NODE_WIDTH / 2} dy={index === 0 ? 0 : 16}>
                    {line}
                  </tspan>
                ))}
              </text>
            </g>
          );
        })}
      </svg>
      <figcaption className='sr-only'>시각 학습용으로 렌더링한 Mermaid 흐름도</figcaption>
    </figure>
  );
}
