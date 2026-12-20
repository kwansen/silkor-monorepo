// bundled 构建内置 worker shim（主入口 elkjs 会静态引用可选依赖 web-worker，
// 浏览器打包器无法解析）；API 与 elk-api 一致，Node 与浏览器均可运行。
import ELK from "elkjs/lib/elk.bundled.js";
import type { ElkNode, ElkExtendedEdge, ElkEdgeSection, ElkPoint } from "elkjs/lib/elk-api.js";
import type { App, Plugin } from "@silkor/core";
import type { AIFlowGraph } from "./ai-protocol.js";
import { normalizeAIFlowGraph } from "./ai-protocol.js";
import type { FlowData, FlowEdgeData, FlowNodeData } from "./data.js";
import type { FlowLayoutOptions } from "./auto-layout.js";
import type { PortDir } from "./FlowEdge.js";
import { FLOW_AUTO_LAYOUT_CAPABILITY } from "./flow-layout-capability.js";
import type { FlowAutoLayoutCapability } from "./flow-layout-capability.js";

// ELK 自动布局能力：把语义图编译成 ELK 图，由 ELK layered 算法做分层/交叉
// 最小化/正交绕障路由，再把结果映射回 FlowData。官方默认实现，按能力键注册，
// 第三方可用同名能力键覆盖（App.provide 替换 + uninstall 恢复）。
//
// 与内置 layoutFlowGraph 的分工（见 FlowChart.renderAIGraph）：
// - 全新画布（无共有节点可对位）走 ELK，拿成熟的布局质量；
// - 已有画布增删节点时保留手动版式，不走 ELK（mergeFlowGeometry 用内置布局
//   结果做锚点参考）。这样"手动四向编辑"与"自动布局"各自在自己的路径里成立。

const SIDE: Record<PortDir, string> = {
  top: "NORTH",
  right: "EAST",
  bottom: "SOUTH",
  left: "WEST",
};
const DIRS: readonly PortDir[] = ["top", "right", "bottom", "left"];

// 端口 id 以 `__${方向}` 结尾，供输出反查；只给语义边显式指定的端点建端口，
// 其余端点让 ELK 按拓扑自由选边（与手动四向编辑的"意图"语义一致）。
function pointToDir(
  node: { x: number; y: number; width?: number; height?: number },
  point: ElkPoint,
): PortDir {
  const cx = node.x + (node.width ?? 160) / 2;
  const cy = node.y + (node.height ?? 99) / 2;
  const dx = point.x - cx;
  const dy = point.y - cy;
  // 与 dominantPortDir 同口径：主导轴定边，符号定具体方向
  return Math.abs(dx) >= Math.abs(dy)
    ? dx >= 0 ? "right" : "left"
    : dy >= 0 ? "bottom" : "top";
}

// 从 ELK 边段中恢复两端端口方向：显式端口经 port id 反查，隐式端口按
// startPoint/endPoint 相对节点中心的主导方向推断（冻结方向必须显式落库）。
function edgeDirs(
  section: ElkEdgeSection | undefined,
  fromNode: FlowNodeData,
  toNode: FlowNodeData,
  explicit: { fromDir?: PortDir; toDir?: PortDir },
): { fromDir: PortDir; toDir: PortDir } {
  if (explicit.fromDir && explicit.toDir) {
    return { fromDir: explicit.fromDir, toDir: explicit.toDir };
  }
  const sides = section
    ? {
        from: section.incomingShape,
        to: section.outgoingShape,
      }
    : { from: undefined, to: undefined };
  const fromPortDir = sides.from
    ? DIRS.find((d) => sides.from!.endsWith(`_${d}`))
    : undefined;
  const toPortDir = sides.to
    ? DIRS.find((d) => sides.to!.endsWith(`_${d}`))
    : undefined;
  const fromDir =
    explicit.fromDir ??
    fromPortDir ??
    (section ? pointToDir(fromNode, section.startPoint) : "bottom");
  const toDir =
    explicit.toDir ??
    toPortDir ??
    (section ? pointToDir(toNode, section.endPoint) : "top");
  return { fromDir, toDir };
}

export async function layoutFlowGraphWithELK(
  graph: AIFlowGraph,
  options: FlowLayoutOptions = {},
): Promise<FlowData> {
  const g = normalizeAIFlowGraph(graph);
  if (!g.nodes.length) return { nodes: [], edges: [] };

  const direction = options.direction ?? "TB";
  const nodeWidth = Math.max(40, options.nodeWidth ?? 160);
  const nodeHeight = Math.max(30, options.nodeHeight ?? 99);
  // 与手动四向新建的 CLICK_CREATE_GAP=80 同口径，四向观感统一
  const layerGap = Math.max(56, options.layerGap ?? 80);
  const nodeGap = Math.max(8, options.nodeGap ?? 80);
  const origin = options.origin ?? { x: 80, y: 80 };

  // ELK 方向：DOWN 对应 TB（自上而下），RIGHT 对应 LR（自左向右）
  const children: ElkNode[] = g.nodes.map((n) => ({
    id: n.id,
    width: nodeWidth,
    height: nodeHeight,
  }));
  const edges: ElkExtendedEdge[] = g.edges.map((e, i) => ({
    id: `e${i}`,
    sources: [e.from],
    targets: [e.to],
  }));

  // 语义边显式方向：给对应端点挂 FIXED_SIDE 端口，强制 ELK 从该侧出入。
  // 只给显式指定的端点建端口，其余端点让 ELK 按拓扑自由选边。
  const withPorts = new Map<string, Set<PortDir>>();
  const addPort = (nodeId: string, dir: PortDir) => {
    const set = withPorts.get(nodeId) ?? new Set<PortDir>();
    set.add(dir);
    withPorts.set(nodeId, set);
  };
  g.edges.forEach((e) => {
    if (e.fromDir) addPort(e.from, e.fromDir);
    if (e.toDir) addPort(e.to, e.toDir);
  });
  for (const child of children) {
    const dirs = withPorts.get(child.id);
    if (!dirs?.size) continue;
    child.layoutOptions = { "elk.portConstraints": "FIXED_SIDE" };
    child.ports = [...dirs].map((d) => ({
      id: `${child.id}__${d}`,
      layoutOptions: { "elk.port.side": SIDE[d] },
    }));
  }
  edges.forEach((edge, i) => {
    const e = g.edges[i]!;
    if (e.fromDir) edge.sources = [`${e.from}__${e.fromDir}`];
    if (e.toDir) edge.targets = [`${e.to}__${e.toDir}`];
  });

  const elk = new ELK();
  const laid = await elk.layout({
    id: "root",
    layoutOptions: {
      "elk.algorithm": "layered",
      "elk.direction": direction === "LR" ? "RIGHT" : "DOWN",
      "elk.edgeRouting": "ORTHOGONAL",
      "elk.spacing.nodeNode": String(nodeGap),
      "elk.layered.spacing.nodeNodeBetweenLayers": String(layerGap),
      // 重心法 + 网络单纯形：交叉少、父子对齐好（内置布局器的弱项）
      "elk.layered.crossingMinimization.strategy": "LAYER_SWEEP",
      "elk.layered.nodePlacement.strategy": "NETWORK_SIMPLEX",
      "elk.layered.considerModelOrder.strategy": "NODES_AND_EDGES",
      // 环打断用 DFS：把"重试"类回边（指回已访问节点的边）向上绕行，
      // 保持主干顺流而下；默认 GREEDY 会反转前进边，导致首层混入下游节点
      "elk.layered.cycleBreaking.strategy": "DEPTH_FIRST",
      "elk.layered.unnecessaryBendpoints": "true",
    },
    children,
    edges,
  });

  // ELK 坐标（未加 origin）用于从边段端点反查端口方向——端点与节点必须在
  // 同一坐标系比较；FlowData 坐标才加 origin，两者不能混用。
  const elkPosById = new Map(
    (laid.children ?? []).map((n) => [
      n.id,
      { x: n.x ?? 0, y: n.y ?? 0, width: nodeWidth, height: nodeHeight },
    ]),
  );

  // ---- 视觉对齐后处理（只动副轴，层轴保持 ELK 原值）----
  // ELK 的 spacing 只是最小约束（层内间隙不均），也不会把层作为整块居中；
  // 与内置布局器同口径：层内按 ELK 已定的左右顺序等距重排，再按层宽全局居中。
  // 边只落 fromDir/toDir 不落路径点，路由由渲染器按新位置重算，挪副轴是安全的。
  // 注意：隐式端口方向必须用 ELK 原始坐标推断（那是 ELK 真实的路由决策），
  // 对齐挪动副轴后端点相对节点中心的主导方向可能翻转，不能拿对齐后的坐标反推。
  const isTB = direction !== "LR";
  const sectionById = new Map(
    (laid.edges ?? []).flatMap((e) =>
      (e.sections ?? []).map((s) => [e.id, s] as const),
    ),
  );
  const edgeData: FlowEdgeData[] = g.edges.map((e, i) => {
    const fromNode = elkPosById.get(e.from)!;
    const toNode = elkPosById.get(e.to)!;
    const { fromDir, toDir } = edgeDirs(
      sectionById.get(`e${i}`),
      fromNode,
      toNode,
      e,
    );
    return {
      from: e.from,
      to: e.to,
      fromDir,
      toDir,
      ...(e.text ? { text: e.text } : {}),
    };
  });

  const crossNodeSize = isTB ? nodeWidth : nodeHeight;
  const byLayer = new Map<number, { id: string; cross: number }[]>();
  for (const [id, n] of elkPosById) {
    const main = isTB ? n.y : n.x;
    const list = byLayer.get(main) ?? [];
    list.push({ id, cross: isTB ? n.x : n.y });
    byLayer.set(main, list);
  }
  const layers = [...byLayer.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([, list]) => list);
  const layerWidths = layers.map(
    (list) =>
      list.length * crossNodeSize + Math.max(0, list.length - 1) * nodeGap,
  );
  const maxWidth = Math.max(0, ...layerWidths);
  layers.forEach((list, l) => {
    list.sort((a, b) => a.cross - b.cross);
    const width = layerWidths[l]!;
    let cursor = (maxWidth - width) / 2;
    for (const item of list) {
      const pos = elkPosById.get(item.id)!;
      if (isTB) pos.x = cursor;
      else pos.y = cursor;
      cursor += crossNodeSize + nodeGap;
    }
  });

  // ---- 父子链对齐（参照 mermaid layered 的 alignPorts 思路）----
  // 唯一父 → 唯一子的 1:1 直链，子节点直接对到父节点同列，连线成一条直线；
  // 分支/汇合节点保持等距槽位不动。对齐后按 ELK 已定顺序做前向+后向推挤，
  // 保证层内不重叠不乱序（与 desired 的偏差交给推挤收敛）。
  const childCount = new Map<string, number>();
  const parentCount = new Map<string, number>();
  const parentOf = new Map<string, string>();
  for (const e of g.edges) {
    childCount.set(e.from, (childCount.get(e.from) ?? 0) + 1);
    parentCount.set(e.to, (parentCount.get(e.to) ?? 0) + 1);
    if (!parentOf.has(e.to)) parentOf.set(e.to, e.from);
  }
  const setCross = (item: { id: string; cross: number }, v: number) => {
    item.cross = v;
    const pos = elkPosById.get(item.id)!;
    if (isTB) pos.x = v;
    else pos.y = v;
  };
  const getCross = (id: string) => {
    const pos = elkPosById.get(id)!;
    return isTB ? pos.x : pos.y;
  };
  for (let l = 1; l < layers.length; l++) {
    const list = layers[l]!;
    const prevIds = new Set(layers[l - 1]!.map((i) => i.id));
    // 等距/居中后同步 cross，再叠加 desired（1:1 链取父列，其余保持槽位）
    for (const item of list) item.cross = getCross(item.id);
    for (const item of list) {
      if ((parentCount.get(item.id) ?? 0) !== 1) continue;
      const parent = parentOf.get(item.id)!;
      if ((childCount.get(parent) ?? 0) !== 1 || !prevIds.has(parent)) continue;
      item.cross = getCross(parent);
    }
    // 保持 ELK 已定顺序（不按 desired 重排，避免引入新的边交叉），
    // 前向推挤保证左界，后向推挤保证右界（保序、最小间隙）
    const step = crossNodeSize + nodeGap;
    for (let i = 1; i < list.length; i++) {
      const min = list[i - 1]!.cross + step;
      if (list[i]!.cross < min) setCross(list[i]!, min);
    }
    for (let i = list.length - 2; i >= 0; i--) {
      const max = list[i + 1]!.cross - step;
      if (list[i]!.cross > max) setCross(list[i]!, max);
    }
  }

  const nodes: FlowNodeData[] = g.nodes.map((n) => {
    const p = elkPosById.get(n.id) ?? { x: 0, y: 0 };
    return {
      id: n.id,
      shape: n.shape,
      x: Math.round(p.x + origin.x),
      y: Math.round(p.y + origin.y),
      width: nodeWidth,
      height: nodeHeight,
      text: n.text,
    };
  });

  return { nodes, edges: edgeData };
}

// 官方 ELK 布局插件：install 时按能力键注册，第三方插件后装即可覆盖。
export class ElkAutoLayout implements Plugin {
  install(app: App) {
    const impl: FlowAutoLayoutCapability = {
      layout: (graph, options) => layoutFlowGraphWithELK(graph, options),
    };
    app.provide(FLOW_AUTO_LAYOUT_CAPABILITY, impl, {
      provider: "flowchart.elk-auto-layout",
    });
  }
}
