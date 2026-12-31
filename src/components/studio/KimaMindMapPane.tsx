import React, { useMemo, useState } from 'react';
import { GitBranch, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react';
import type { MindMapNode, StudioArtifact } from '../../types/app';

interface KimaMindMapPaneProps {
  artifact: StudioArtifact;
  content: string;
  onExploreNode: (nodeLabel: string) => void;
}

interface PositionedNode {
  id: string;
  label: string;
  depth: number;
  x: number;
  y: number;
  parentX?: number;
  parentY?: number;
  hasChildren: boolean;
}

function parseMindMap(title: string, raw: string): MindMapNode {
  try {
    const parsed = JSON.parse(raw) as MindMapNode;
    if (parsed && parsed.label) return parsed;
  } catch {
    // fallback
  }
  return {
    id: 'root',
    label: title || 'Concept Map',
    children: [
      { id: 'c1', label: 'Core Ideas', children: [{ id: 'c1a', label: 'Primary Evidence' }] },
      { id: 'c2', label: 'Key Architecture', children: [{ id: 'c2a', label: 'System Flow' }] },
      { id: 'c3', label: 'Next Actions', children: [{ id: 'c3a', label: 'Verification' }] },
    ],
  };
}

export const KimaMindMapPane: React.FC<KimaMindMapPaneProps> = ({
  artifact,
  content,
  onExploreNode,
}) => {
  const root = useMemo(
    () => parseMindMap(artifact.title, content),
    [artifact.title, content]
  );
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 30, y: 24 });
  const [collapsedIds, setCollapsedIds] = useState<Record<string, boolean>>({});
  const [dragging, setDragging] = useState<{ sx: number; sy: number; ox: number; oy: number } | null>(null);

  const layout = useMemo(() => {
    const nodes: PositionedNode[] = [];
    let leafRow = 0;

    const traverse = (
      node: MindMapNode,
      depth: number,
      parent?: { x: number; y: number }
    ): number => {
      const children =
        !collapsedIds[node.id] && node.children ? node.children : [];
      const x = depth * 220;
      let y = 0;
      if (children.length === 0) {
        y = leafRow * 58 + 36;
        leafRow += 1;
      } else {
        const childYs = children.map((ch) => traverse(ch, depth + 1, { x, y: 0 }));
        y = (childYs[0] + childYs[childYs.length - 1]) / 2;
      }

      // Second pass updates children parentY when resolved
      nodes.push({
        id: node.id,
        label: node.label,
        depth,
        x,
        y,
        parentX: parent?.x,
        hasChildren: Boolean(node.children && node.children.length > 0),
      });
      return y;
    };

    traverse(root, 0);

    // Fix parentY using computed node coordinates
    const byCoord = new Map<string, number>();
    const mapTree = (node: MindMapNode, depth: number, pY?: number) => {
      const match = nodes.find((n) => n.id === node.id && n.depth === depth);
      if (match && pY !== undefined) match.parentY = pY;
      const children =
        !collapsedIds[node.id] && node.children ? node.children : [];
      children.forEach((ch) => mapTree(ch, depth + 1, match?.y));
    };
    void byCoord;
    mapTree(root, 0);

    return {
      nodes,
      width: Math.max(700, 740),
      height: Math.max(360, leafRow * 58 + 60),
    };
  }, [root, collapsedIds]);

  const depthColor = (d: number) =>
    d === 0 ? '#F5F5F4' : d === 1 ? '#D6D3D1' : d === 2 ? '#A8A29E' : '#78716C';

  return (
    <div
      data-testid="kima-mindmap-pane"
      className="flex-1 flex flex-col min-w-0 min-h-0 bg-[#191918]"
    >
      <div className="px-4 py-2 border-b border-white/[0.06] bg-[#161615] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 text-[12.5px] font-medium text-[#F5F5F4]">
          <GitBranch className="w-4 h-4 text-[#A8A29E]" />
          <span>Interactive Mind Map</span>
          <span className="text-[11px] text-[#8E8E87] font-normal">
            Click a node to explore in chat · Drag to pan
          </span>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.55, Number((z - 0.15).toFixed(2))))}
            aria-label="Zoom out mind map"
            className="w-7 h-7 rounded-lg bg-[#222220] hover:bg-[#32322F] text-[#E6E6E1] flex items-center justify-center cursor-pointer"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <span className="text-[11px] font-mono text-[#9B9B96] w-11 text-center">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(1.8, Number((z + 0.15).toFixed(2))))}
            aria-label="Zoom in mind map"
            className="w-7 h-7 rounded-lg bg-[#222220] hover:bg-[#32322F] text-[#E6E6E1] flex items-center justify-center cursor-pointer"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              setZoom(1);
              setPan({ x: 30, y: 24 });
            }}
            aria-label="Reset mind map view"
            className="w-7 h-7 rounded-lg bg-[#222220] hover:bg-[#32322F] text-[#E6E6E1] flex items-center justify-center cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div
        onPointerDown={(e) =>
          setDragging({ sx: e.clientX, sy: e.clientY, ox: pan.x, oy: pan.y })
        }
        onPointerMove={(e) => {
          if (!dragging) return;
          setPan({
            x: dragging.ox + (e.clientX - dragging.sx),
            y: dragging.oy + (e.clientY - dragging.sy),
          });
        }}
        onPointerUp={() => setDragging(null)}
        onPointerLeave={() => setDragging(null)}
        className="flex-1 overflow-hidden relative cursor-grab active:cursor-grabbing bg-[#141413]"
      >
        <svg className="w-full h-full select-none">
          <g transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`}>
            {/* Bezier Connectors */}
            {layout.nodes.map((node) => {
              if (node.parentX === undefined || node.parentY === undefined) return null;
              const startX = node.parentX + 168;
              const startY = node.parentY;
              const endX = node.x;
              const endY = node.y;
              const midX = (startX + endX) / 2;
              return (
                <path
                  key={`edge-${node.id}`}
                  d={`M ${startX} ${startY} C ${midX} ${startY}, ${midX} ${endY}, ${endX} ${endY}`}
                  fill="none"
                  stroke="rgba(255,255,255,0.18)"
                  strokeWidth="1.7"
                />
              );
            })}

            {/* Interactive SVG Nodes */}
            {layout.nodes.map((node) => {
              const stroke = depthColor(node.depth);
              return (
                <g
                  key={node.id}
                  transform={`translate(${node.x}, ${node.y - 18})`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onExploreNode(node.label);
                  }}
                  className="cursor-pointer"
                >
                  <rect
                    width="168"
                    height="36"
                    rx="10"
                    fill="#222220"
                    stroke={stroke}
                    strokeOpacity="0.65"
                    strokeWidth="1.4"
                  />
                  <text
                    x="12"
                    y="22"
                    fill="#F5F5F4"
                    fontSize="12"
                    fontWeight={node.depth === 0 ? '600' : '500'}
                  >
                    {node.label.length > 20
                      ? `${node.label.slice(0, 19)}…`
                      : node.label}
                  </text>
                  {node.hasChildren && (
                    <g
                      transform="translate(148, 10)"
                      onClick={(e) => {
                        e.stopPropagation();
                        setCollapsedIds((prev) => ({
                          ...prev,
                          [node.id]: !prev[node.id],
                        }));
                      }}
                    >
                      <circle cx="8" cy="8" r="7" fill="#32322F" />
                      <text
                        x="8"
                        y="11.5"
                        textAnchor="middle"
                        fill="#E6E6E1"
                        fontSize="10"
                      >
                        {collapsedIds[node.id] ? '+' : '−'}
                      </text>
                    </g>
                  )}
                </g>
              );
            })}
          </g>
        </svg>
      </div>
    </div>
  );
};
