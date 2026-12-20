import type {
  BuiltinShapeKind,
  FlowData,
  FlowEdgeData,
  FlowNodeData,
  ShapeKind,
} from "./data.js";
import type { ShapeStyle } from "./Shape.js";
import type { FlowLayoutOptions } from "./auto-layout.js";
import type { PortDir } from "./FlowEdge.js";
import { dominantPortDir, placeNodeInDirection } from "./geometry.js";

// createNode 操作允许的四个相对方向（与端口手柄方向一一对应）
const PORT_DIRS: readonly PortDir[] = ["top", "right", "bottom", "left"];

// 流程图结构化 AI 操作协议：语义图、校验规整与布局辅助纯函数。
// 模型工具调用、提示词与响应解析由宿主负责；包内只接受结构化 op。

// ---- 语义图 ----

// 语义节点：不含 x/y/width/height。id 缺省或冲突时由规整器补全；
// shape 只允许内置六种形状（未知值降级为 rect），role 供形状推断使用
export type AIFlowRole = "start" | "end" | "decision" | "io" | "process" | "data" | "note";

export interface AIFlowNode {
  id?: string;
  shape?: ShapeKind;
  role?: AIFlowRole;
  // 节点文本（必填，非空）
  text: string;
}

// 语义边：from/to 为节点 id（也容忍节点文本唯一匹配），text 为分支标签
// （判断节点的「是/否」「通过/驳回」等）。fromDir/toDir 可选：模型需要固定
// 某条边「从起点哪侧出、进终点哪侧」（如判断分支「是」右出、「否」下出）时
// 给出；省略则由布局器按拓扑与相对位置自动选边。仍禁止坐标类几何字段。
export interface AIFlowEdge {
  from: string;
  to: string;
  text?: string;
  fromDir?: PortDir;
  toDir?: PortDir;
}

export interface AIFlowGraph {
  nodes: AIFlowNode[];
  edges: AIFlowEdge[];
}

// 规整后的语义图：id 唯一且必填、形状已收敛到内置 kind、悬空边已剔除。
// 布局器只消费这一形态，不必再处理模型输出的脏字段
export interface NormalizedFlowNode {
  id: string;
  shape: BuiltinShapeKind;
  text: string;
}
export type NormalizedFlowGraph = {
  nodes: NormalizedFlowNode[];
  edges: AIFlowEdge[];
};

// ---- 结构化操作 ----

// 整图渲染：语义图整体替换当前画布（程序算坐标与端口方向），一条操作即一次原子变更
export interface AIFlowRenderOp {
  op: "render";
  graph: AIFlowGraph;
}

// 在参考节点的指定方向新建节点并自动连边：直接复用端口手柄快速创建函数
// （参考节点 + 方向 + 类型），不重排整张图、不动已有节点几何与视口。
// ref 为节点 id（也容忍唯一文字匹配）；shape 省略时与参考节点同类型
export interface AIFlowCreateNodeOp {
  op: "createNode";
  ref: string;
  dir: PortDir;
  shape?: BuiltinShapeKind;
  text?: string;
}

// 更新一条边的首尾/端口/分支标签：ref 定位当前连线（连线 id 或两端节点 id +
// 可选分支标签，同对节点多条分支边用标签区分），from/to 为重接后的端点节点（省略保持），fromDir/toDir 为重接后的
// 端口方向（省略按最终拓扑自动选边），text 为新的分支标签（空字符串清除，
// 省略保持）。复用门面 updateEdge，不重排整张图
export interface AIFlowUpdateEdgeOp {
  op: "updateEdge";
  ref: string | { from: string; to: string; text?: string };
  from?: string;
  to?: string;
  fromDir?: PortDir;
  toDir?: PortDir;
  text?: string;
}

// 原地替换节点形状：复用门面 replaceShape（与工具条 replaceSelected 同一
// swapShape 路径）——保留位置、尺寸、文本、id 与全部连线（两端重绑、端口
// 方向维持冻结值），不重排整张图、不动其他节点。ref 为节点 id（也容忍
// 唯一文字匹配）；shape 为目标内置形状。与 render 混用被整体拒绝
export interface AIFlowReplaceShapeOp {
  op: "replaceShape";
  ref: string;
  shape: BuiltinShapeKind;
}

// 修改节点文字：复用门面 setNodeText（与双击编辑结束同一 textCommand 历史
// 路径）——只改这一个节点的文字并重排居中，位置/尺寸/连线全部不动。ref 为
// 节点 id（也容忍唯一文字匹配，可按改前文字定位）；text 为新文字，允许空
// 字符串（画布允许无文字节点）。与 render 混用被整体拒绝
export interface AIFlowSetNodeTextOp {
  op: "setNodeText";
  ref: string;
  text: string;
}

// 删除一个节点：复用门面 removeNode（与手动 Delete 同一删除命令）——节点
// 连同其关联连线一起删除，undo 按原 z 序索引整体恢复，不重排整张图。
// ref 为节点 id（也容忍唯一文字匹配）。与 render 混用被整体拒绝
export interface AIFlowRemoveNodeOp {
  op: "removeNode";
  ref: string;
}

// 删除一条连线：复用门面 removeEdge（与手动 Delete 同一删除命令）——只摘除
// 这一条连线，两端节点与其它连线不动，undo 按原序插回。ref 为连线 id 或
// 语义定位 { from, to, text? }（同对节点多条分支边用标签区分）。
// 与 render 混用被整体拒绝
export interface AIFlowRemoveEdgeOp {
  op: "removeEdge";
  ref: string | { from: string; to: string; text?: string };
}

// 撤销最近一次变更：直接驱动既有历史链（与手动 Ctrl+Z 完全同源），可连用多次；
// 不能与 render 混用（避免"先撤销再在同一批里改图"的时序歧义）
export interface AIFlowUndoOp {
  op: "undo";
}

// 重做最近一次被撤销的变更：语义与 undo 对称
export interface AIFlowRedoOp {
  op: "redo";
}

// 读取历史：返回撤销/重做栈中各条变更的可读描述（只读，不修改画布），
// 描述并入本次 run 的 answer。用户问"刚才改了什么/做过哪些操作"时使用
export interface AIFlowHistoryOp {
  op: "history";
}

// 修改节点外观样式：style 为部分样式补丁（fill/stroke/lineWidth/color/fontSize/
// fontFamily），只需给出要改的属性，与节点当前生效样式合并后整体应用并记入
// 历史。ref 为节点 id（也容忍唯一文字匹配）。与 render/layout 混用被整体拒绝
export interface AIFlowStyleOp {
  op: "style";
  ref: string;
  style: Partial<ShapeStyle>;
}

// 整图重排：语义图不变，丢弃用户手动排版、整体走程序布局（布局参数取本次
// apply 的 options.layout）。与增量操作混用被整体拒绝
export interface AIFlowLayoutOp {
  op: "layout";
}

// 只读操作：读取当前选中节点/连线，结果并入本次 run 的 answer
export interface AIFlowSelectionOp {
  op: "selection";
}

// 纯文本回答：无需改图时直接把 text 并入本次 run 的 answer
export interface AIFlowAnswerOp {
  op: "answer";
  text: string;
}

export type AIFlowOp =
  | AIFlowRenderOp
  | AIFlowCreateNodeOp
  | AIFlowUpdateEdgeOp
  | AIFlowReplaceShapeOp
  | AIFlowSetNodeTextOp
  | AIFlowRemoveNodeOp
  | AIFlowRemoveEdgeOp
  | AIFlowStyleOp
  | AIFlowLayoutOp
  | AIFlowSelectionOp
  | AIFlowAnswerOp
  | AIFlowUndoOp
  | AIFlowRedoOp
  | AIFlowHistoryOp;

export interface AIFlowApplyOptions {
  layout?: FlowLayoutOptions;
}

export interface AIFlowApplyResult {
  graph: AIFlowGraph;
  data: FlowData;
  answer?: string;
  applied: number;
  steps: AIFlowStep[];
}

// 单条操作的执行反馈：便于定位"说了撤销却没反应"类问题（无可撤销变更、
// 与改图操作混用被拒等）
export interface AIFlowStep {
  op: AIFlowOp;
  // 可读描述："撤销最近一次变更" / "按语义图重绘（5 个节点、4 条连线）"
  label: string;
  // applied = 已执行；skipped = 无实际变化（如没有可撤销的变更）
  status: "applied" | "skipped";
}

// ---- 形状推断（纯函数，导出便于测试）----

const BUILTIN_SHAPES: BuiltinShapeKind[] = [
  "rect",
  "diamond",
  "ellipse",
  "parallelogram",
  "hexagon",
  "database",
];

const ROLE_SHAPE: Record<AIFlowRole, BuiltinShapeKind> = {
  start: "ellipse",
  end: "ellipse",
  decision: "diamond",
  io: "parallelogram",
  process: "rect",
  data: "database",
  note: "rect",
};

// 形状兜底：合法内置 kind 优先，其次 role，最后按文本语义推断。
// 模型即使完全省略 shape 也能得到符合流程图惯例的形状。
export function inferFlowShape(node: {
  shape?: unknown;
  role?: unknown;
  text: string;
}): BuiltinShapeKind {
  const shape = typeof node.shape === "string" ? node.shape.toLowerCase() : "";
  if (BUILTIN_SHAPES.includes(shape as BuiltinShapeKind)) {
    return shape as BuiltinShapeKind;
  }
  if (typeof node.role === "string" && node.role in ROLE_SHAPE) {
    return ROLE_SHAPE[node.role as AIFlowRole];
  }
  const t = node.text.trim();
  if (/^(开始|结束|起点|终点|start|end)$/i.test(t)) return "ellipse";
  if (/[?？]|是否|判断|校验|检查|通过|满足条件/.test(t)) return "diamond";
  if (/输入|输出|读取|打印|录入|导出|上报/.test(t)) return "parallelogram";
  if (/数据库|存储|数据表|\bdb\b/i.test(t)) return "database";
  return "rect";
}

// 当前画布 → 语义图：剥掉坐标与尺寸（x/y/width/height），但保留每条边当前
// 实际的出入端口方向（fromDir/toDir）——模型改图时据此原样带回未变更边的
// 走向，只有需要改走向的边才调整方向，避免整图重绘把连线接错侧。
// 供提示词上下文与「在现有图上修改」使用。
export function toSemanticGraph(data: FlowData): AIFlowGraph {
  return {
    nodes: data.nodes.map((n) => ({
      id: n.id,
      shape: n.shape,
      text: n.text,
    })),
    edges: data.edges.map((e) => ({
      from: e.from,
      to: e.to,
      ...(e.text ? { text: e.text } : {}),
      ...(e.fromDir ? { fromDir: e.fromDir } : {}),
      ...(e.toDir ? { toDir: e.toDir } : {}),
    })),
  };
}

// 几何保留合并：把布局器算出的绝对数据（laid）与当前画布数据（current）按 id
// 对位——已有节点沿用当前坐标/尺寸/端口方向，仅套用形状与文字变更（效果等同
// 工具条 replaceSelected 的「原地改形状」）；新增节点复用端口手柄快速创建的同一
// 份几何 placeNodeInDirection：由布局里的相对方位推断手柄方向，沿该方向在相邻
// 已落位节点外侧以 CLICK_CREATE_GAP 落位（「在 a 下面加节点」= 点击 a 下方手柄），
// 链式新增依次沿前序新节点继续落位。多父/孤立/会重叠等复杂拓扑退回锚点平移
// （相邻共有节点位移均值，无则全局均值）。新增连线保留语义边显式给出的
// 端口方向（没有则由 FlowEdge 按实际位置自动选边）。用户手动排好的版式
// 不再被程序分层布局整体打回。
export function mergeFlowGeometry(current: FlowData, laid: FlowData): FlowData {
  type Geom = { x: number; y: number; width: number; height: number };
  const geomOf = (n: FlowNodeData): Geom => ({
    x: n.x,
    y: n.y,
    width: n.width ?? 160,
    height: n.height ?? 99,
  });
  const overlaps = (p: { x: number; y: number }, size: Geom, other: Geom) =>
    p.x < other.x + other.width &&
    p.x + size.width > other.x &&
    p.y < other.y + other.height &&
    p.y + size.height > other.y;

  const curById = new Map<string, FlowNodeData>();
  for (const n of current.nodes) if (n.id) curById.set(n.id, n);
  const laidById = new Map<string, FlowNodeData>();
  for (const n of laid.nodes) if (n.id) laidById.set(n.id, n);

  // 已落位节点的几何与最终节点数据：初始为所有已有节点（当前几何）
  const placed = new Map<string, Geom>();
  const resultById = new Map<string, FlowNodeData>();
  const deltaById = new Map<string, { dx: number; dy: number }>();
  let sumDx = 0;
  let sumDy = 0;
  for (const n of laid.nodes) {
    if (!n.id) continue;
    const cur = curById.get(n.id);
    if (!cur) continue;
    const merged: FlowNodeData = {
      ...cur,
      shape: n.shape,
      text: n.text,
      width: cur.width ?? n.width,
      height: cur.height ?? n.height,
    };
    resultById.set(n.id, merged);
    placed.set(n.id, geomOf(merged));
    const delta = { dx: cur.x - n.x, dy: cur.y - n.y };
    deltaById.set(n.id, delta);
    sumDx += delta.dx;
    sumDy += delta.dy;
  }
  const count = deltaById.size;
  const avgDx = count ? sumDx / count : 0;
  const avgDy = count ? sumDy / count : 0;

  // 语义图邻接表（无向）：找新增节点的相邻已落位节点
  const neighbors = new Map<string, string[]>();
  for (const e of laid.edges) {
    for (const [a, b] of [
      [e.from, e.to],
      [e.to, e.from],
    ] as const) {
      const list = neighbors.get(a) ?? [];
      list.push(b);
      neighbors.set(a, list);
    }
  }
  // 兜底锚点：相邻共有节点位移均值；无则全局均值（全新画布为 0）
  const anchorDelta = (id: string): { dx: number; dy: number } => {
    const deltas: { dx: number; dy: number }[] = [];
    for (const nid of neighbors.get(id) ?? []) {
      const d = deltaById.get(nid);
      if (d) deltas.push(d);
    }
    if (!deltas.length) return { dx: avgDx, dy: avgDy };
    return {
      dx: deltas.reduce((s, d) => s + d.dx, 0) / deltas.length,
      dy: deltas.reduce((s, d) => s + d.dy, 0) / deltas.length,
    };
  };

  // 逐个落位新增节点：恰好一个已落位邻居时走手柄几何；否则锚点平移
  for (const n of laid.nodes) {
    if (!n.id || resultById.has(n.id)) continue;
    const geom = geomOf(n);
    const adjacent = (neighbors.get(n.id) ?? []).filter((id) => placed.has(id));
    let pos: { x: number; y: number } | null = null;
    // 全新画布（无任何共有节点）没有「保留既有版式」的前提，整图交给布局器，
    // 不套用手柄间距覆盖布局器的层间距
    if (deltaById.size > 0 && adjacent.length === 1) {
      const src = adjacent[0]!;
      const srcLaid = laidById.get(src);
      if (srcLaid) {
        const dir = dominantPortDir(geomOf(srcLaid), geom);
        const candidate = placeNodeInDirection(placed.get(src)!, dir, geom);
        // 与任何已落位节点重叠（多父汇聚/同父多子）时不用手柄几何，退回兜底
        if (![...placed.values()].some((g) => overlaps(candidate, geom, g))) {
          pos = candidate;
        }
      }
    }
    if (!pos) {
      const { dx, dy } = anchorDelta(n.id);
      pos = { x: n.x + dx, y: n.y + dy };
    }
    const merged: FlowNodeData = { ...n, x: Math.round(pos.x), y: Math.round(pos.y) };
    resultById.set(n.id, merged);
    placed.set(n.id, geomOf(merged));
  }

  // 连线按「两端 + 标签」建多重集索引：同对节点多条带标签分支边也能区分
  const edgeKey = (e: { from: string; to: string; text?: string }) =>
    `${e.from}\u0000${e.to}\u0000${e.text ?? ""}`;
  const dirByKey = new Map<string, FlowEdgeData[]>();
  for (const e of current.edges) {
    const list = dirByKey.get(edgeKey(e)) ?? [];
    list.push(e);
    dirByKey.set(edgeKey(e), list);
  }
  return {
    nodes: laid.nodes.map((n) => resultById.get(n.id ?? "") ?? n),
    edges: laid.edges.map((e) => {
      // 既有连线沿用冻结的端口方向；新连线保留语义边显式方向，没有则由
      // FlowEdge 按实际位置选边
      const cur = dirByKey.get(edgeKey(e))?.shift();
      return cur ? { ...e, fromDir: cur.fromDir, toDir: cur.toDir } : e;
    }),
  };
}

// ---- 输出规整 ----

// 校验并规整 LLM 返回的语义图：补齐/去重 id、推断形状、丢弃悬空边、去重重复边。
// 与 mindmap 的 normalizeAIOps 同策略——脏字段直接抛错（不做部分应用），
// 但引用不存在的边属于常见模型失误，静默丢弃更符合「能生成就先出图」的体验。
export function normalizeAIFlowGraph(raw: unknown): NormalizedFlowGraph {
  const data = raw as { nodes?: unknown; edges?: unknown } | null;
  if (!data || !Array.isArray(data.nodes)) {
    throw new Error("AI 返回格式错误：缺少 nodes 数组");
  }
  const used = new Set<string>();
  let seq = 0;
  const nextId = (): string => {
    let id: string;
    do {
      id = `n${++seq}`;
    } while (used.has(id));
    used.add(id);
    return id;
  };
  const nodes: NormalizedFlowNode[] = [];
  for (let i = 0; i < data.nodes.length; i++) {
    const n = data.nodes[i] as AIFlowNode | null;
    // text 允许空串或缺省（画布本身允许无文字节点，原样回显不得判脏）；
    // 仅非字符串才算脏字段整体抛错
    if (!n || (n.text !== undefined && typeof n.text !== "string")) {
      throw new Error(`AI 返回的 nodes[${i}] 缺少非空 text`);
    }
    const given = typeof n.id === "string" && n.id.trim() ? n.id.trim() : "";
    // 重复 id / 缺失 id 一律重新分配，避免语义图中两个节点互相覆盖
    const id = given && !used.has(given) ? given : nextId();
    used.add(id);
    nodes.push({ id, shape: inferFlowShape(n), text: (n.text ?? "").trim() });
  }

  // 引用解析：id 优先，其次按唯一文本匹配（模型常用节点文本当 from/to）
  const byId = new Set(nodes.map((n) => n.id));
  const textHits = new Map<string, string[]>();
  for (const n of nodes) {
    const key = n.text.trim();
    textHits.set(key, [...(textHits.get(key) ?? []), n.id]);
  }
  const resolveRef = (ref: unknown): string | null => {
    if (typeof ref !== "string" || !ref.trim()) return null;
    const r = ref.trim();
    if (byId.has(r)) return r;
    const hits = textHits.get(r);
    return hits?.length === 1 ? hits[0]! : null;
  };

  const edges: AIFlowEdge[] = [];
  const seen = new Set<string>();
  // 出入端口方向：合法值保留（布局器按显式方向落边），非法值静默丢弃——
  // 模型写错方向不应让整次 render 失败，退回自动选边即可
  const dirOf = (v: unknown): PortDir | undefined => {
    const d = typeof v === "string" ? v.trim().toLowerCase() : "";
    return PORT_DIRS.includes(d as PortDir) ? (d as PortDir) : undefined;
  };
  const rawEdges = Array.isArray(data.edges) ? data.edges : [];
  for (const e of rawEdges as Array<AIFlowEdge | null>) {
    const from = resolveRef(e?.from);
    const to = resolveRef(e?.to);
    if (!from || !to) continue;
    const text = typeof e?.text === "string" && e.text.trim() ? e.text.trim() : undefined;
    const fromDir = dirOf(e?.fromDir);
    const toDir = dirOf(e?.toDir);
    const key = `${from}→${to}:${text ?? ""}`;
    if (seen.has(key)) continue;
    seen.add(key);
    edges.push({
      from,
      to,
      ...(text ? { text } : {}),
      ...(fromDir ? { fromDir } : {}),
      ...(toDir ? { toDir } : {}),
    });
  }
  return { nodes, edges };
}

// 校验并规整结构化操作序列：render 的语义图当场规整（脏字段整体抛错），
// undo/redo/history 无载荷，未知 op 抛错
export function normalizeAIFlowOps(raw: unknown): AIFlowOp[] {
  const ops = Array.isArray(raw) ? raw : raw && typeof raw === "object" && Array.isArray((raw as { ops?: unknown }).ops) ? (raw as { ops: unknown[] }).ops : null;
  if (!ops) throw new Error("操作格式错误：应为操作数组");
  // 空批量合法（不产生任何变更与历史记录），与「空批量不产生记录」的测试语义一致
  const isObj = (v: unknown): v is Record<string, unknown> => {
    if (!v || typeof v !== "object" || Array.isArray(v)) return false;
    const proto = Object.getPrototypeOf(v);
    return proto === Object.prototype || proto === null;
  };
  const keys = (v: Record<string, unknown>, allowed: readonly string[], no: string) => {
    if (Object.keys(v).some((k) => !allowed.includes(k))) throw new Error(`AI 操作包含不支持的字段${no}`);
  };
  const graph = (v: unknown, no: string): NormalizedFlowGraph => {
    if (!isObj(v) || !Array.isArray(v.nodes)) throw new Error(`AI render 操作缺少 nodes 数组${no}`);
    keys(v, ["nodes", "edges", "op"], no);
    if (v.edges !== undefined && !Array.isArray(v.edges)) throw new Error(`AI render 的 edges 应为数组${no}`);
    if (v.nodes.length > 50_000 || (v.edges?.length ?? 0) > 50_000) throw new Error(`AI render 图超出节点或连线限制${no}`);
    for (const n of v.nodes) {
      if (!isObj(n)) throw new Error(`AI render 节点格式非法${no}`);
      // 放行几何字段：模型常顺手带上 x/y/width/height，布局器会重算，
      // normalizeAIFlowGraph 统一剥离，不影响结果
      keys(n, ["id", "shape", "role", "text", "x", "y", "width", "height"], no);
      if (n.text !== undefined && typeof n.text !== "string") throw new Error(`AI render 节点 text 非法${no}`);
      if (n.id !== undefined && typeof n.id !== "string") throw new Error(`AI render 节点 id 非法${no}`);
    }
    for (const e of v.edges ?? []) {
      if (!isObj(e)) throw new Error(`AI render 连线格式非法${no}`);
      keys(e, ["from", "to", "text", "fromDir", "toDir"], no);
      if (typeof e.from !== "string" || typeof e.to !== "string" || (e.text !== undefined && typeof e.text !== "string") ||
          (e.fromDir !== undefined && typeof e.fromDir !== "string") || (e.toDir !== undefined && typeof e.toDir !== "string")) {
        throw new Error(`AI render 连线字段类型非法${no}`);
      }
    }
    return normalizeAIFlowGraph(v);
  };
  const validated = ops.map((rawItem, i): AIFlowOp => {
    const no = `（第 ${i + 1} 项）`;
    if (!isObj(rawItem) || typeof rawItem.op !== "string") throw new Error(`AI 返回了未知操作类型${no}`);
    const op = rawItem;
    if (op.op === "undo" || op.op === "redo" || op.op === "history") {
      keys(op, ["op"], no);
      return { op: op.op };
    }
    if (op.op === "selection") {
      keys(op, ["op"], no);
      return { op: "selection" };
    }
    if (op.op === "answer") {
      keys(op, ["op", "text"], no);
      if (typeof op.text !== "string" || !op.text.trim()) {
        throw new Error(`AI answer 操作缺少 text${no}`);
      }
      return { op: "answer", text: op.text };
    }
    if (op.op === "layout") {
      keys(op, ["op"], no);
      return { op: "layout" };
    }
    if (op.op === "style") {
      keys(op, ["op", "ref", "style"], no);
      const ref = typeof op.ref === "string" ? op.ref.trim() : "";
      if (!ref) throw new Error(`AI style 操作缺少 ref${no}`);
      if (!isObj(op.style) || !Object.keys(op.style).length) {
        throw new Error(`AI style 操作的 style 应为非空对象${no}`);
      }
      const normalized: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(op.style)) {
        const valid =
          k === "color" || k === "fill" || k === "stroke" || k === "fontFamily"
            ? typeof v === "string" && !!v.trim()
            : k === "lineWidth" || k === "fontSize"
              ? typeof v === "number" && Number.isFinite(v)
              : false;
        if (!valid) throw new Error(`AI style 操作的 style.${k} 值非法${no}`);
        normalized[k] = v;
      }
      return { op: "style", ref, style: normalized as Partial<ShapeStyle> };
    }
    if (op.op === "render") {
      keys(op, ["op", "graph", "nodes", "edges"], no);
      const source = op.graph ?? (Array.isArray(op.nodes) ? op : undefined);
      if (!source) throw new Error(`AI render 操作缺少 graph${no}`);
      return { op: "render", graph: graph(source, no) };
    }
    if (op.op === "createNode") {
      keys(op, ["op", "ref", "dir", "shape", "role", "text"], no);
      if (op.shape !== undefined && typeof op.shape !== "string") throw new Error(`AI createNode 的 shape 非法${no}`);
      if (op.role !== undefined && typeof op.role !== "string") throw new Error(`AI createNode 的 role 非法${no}`);
      const ref = typeof op.ref === "string" ? op.ref.trim() : "";
      const dir = typeof op.dir === "string" ? op.dir.toLowerCase() : "";
      if (!ref) throw new Error(`AI createNode 操作缺少 ref${no}`);
      if (!PORT_DIRS.includes(dir as PortDir)) {
        throw new Error(`AI createNode 操作的 dir 非法${no}: ${dir}`);
      }
      // 文字可为空（画布允许无文字节点）；非字符串视为脏字段
      if (op.text !== undefined && typeof op.text !== "string") {
        throw new Error(`AI createNode 操作的 text 不是字符串${no}`);
      }
      const text = typeof op.text === "string" ? op.text.trim() : "";
      // shape 省略 → 门面默认与参考节点同类型；给出时经内置形状推断收敛
      const shape =
        op.shape === undefined
          ? undefined
          : inferFlowShape({ shape: op.shape, role: op.role, text });
      return {
        op: "createNode",
        ref,
        dir: dir as PortDir,
        ...(shape ? { shape } : {}),
        text,
      };
    }
    if (op.op === "replaceShape") {
      keys(op, ["op", "ref", "shape"], no);
      // shape 必须是内置形状（这里就是要精确换成的目标，不能像 nodes[].shape
      // 那样静默降级为 rect，否则模型笔误会被无声替换成矩形）
      const ref = typeof op.ref === "string" ? op.ref.trim() : "";
      if (!ref) throw new Error(`AI replaceShape 操作缺少 ref${no}`);
      const shape = typeof op.shape === "string" ? op.shape.toLowerCase() : "";
      if (!BUILTIN_SHAPES.includes(shape as BuiltinShapeKind)) {
        throw new Error(`AI replaceShape 操作的 shape 非法${no}: ${String(op.shape)}`);
      }
      return { op: "replaceShape", ref, shape: shape as BuiltinShapeKind };
    }
    if (op.op === "setNodeText") {
      keys(op, ["op", "ref", "text"], no);
      // ref 必填；text 必须是字符串（可为空串，画布允许无文字节点）
      const ref = typeof op.ref === "string" ? op.ref.trim() : "";
      if (!ref) throw new Error(`AI setNodeText 操作缺少 ref${no}`);
      if (typeof op.text !== "string") {
        throw new Error(`AI setNodeText 操作的 text 不是字符串${no}`);
      }
      return { op: "setNodeText", ref, text: op.text };
    }
    if (op.op === "removeNode") {
      keys(op, ["op", "ref"], no);
      const ref = typeof op.ref === "string" ? op.ref.trim() : "";
      if (!ref) throw new Error(`AI removeNode 操作缺少 ref${no}`);
      return { op: "removeNode", ref };
    }
    if (op.op === "removeEdge") {
      keys(op, ["op", "ref"], no);
      // ref 为连线 id，或 { from, to, text? } 语义定位（复用 updateEdge 的
      // ref 校验语义：from/to 必填非空字符串，text 可选）
      const r = op.ref;
      const str = (v: unknown): string | undefined =>
        typeof v === "string" && v.trim() ? v.trim() : undefined;
      if (typeof r === "string") {
        if (!r.trim()) throw new Error(`AI removeEdge 操作缺少 ref${no}`);
        return { op: "removeEdge", ref: r.trim() };
      }
      const rec = r as Record<string, unknown> | null;
      const from = str(rec?.from);
      const to = str(rec?.to);
      if (!from || !to) {
        throw new Error(`AI removeEdge 操作缺少 ref.from / ref.to${no}`);
      }
      const text = str(rec?.text);
      return {
        op: "removeEdge",
        ref: { from, to, ...(text ? { text } : {}) },
      };
    }
    if (op.op === "updateEdge") {
      keys(op, ["op", "ref", "from", "to", "fromDir", "toDir", "text"], no);
      // ref 为连线 id（字符串）或 { from, to, text? } 语义定位（与 removeEdge
      // 的 ref 校验语义一致：对象形式下 from/to 必填非空字符串）
      if (typeof op.ref === "string") {
        if (!op.ref.trim()) throw new Error(`AI updateEdge 操作缺少 ref${no}`);
      } else if (!isObj(op.ref)) {
        throw new Error(`AI updateEdge 操作缺少 ref${no}`);
      }
      const r = isObj(op.ref) ? op.ref : null;
      const str = (v: unknown): string | undefined =>
        typeof v === "string" && v.trim() ? v.trim() : undefined;
      // 字符串 ref = 连线 id，原样透传；对象 ref = 两端语义定位
      const refId = typeof op.ref === "string" ? op.ref.trim() : undefined;
      const refFrom = str(r?.from);
      const refTo = str(r?.to);
      if (!refId && (!refFrom || !refTo)) {
        throw new Error(`AI updateEdge 操作缺少 ref.from / ref.to${no}`);
      }
      if (r) keys(r, ["from", "to", "text"], no);
      const dirOf = (v: unknown, field: string): PortDir | undefined => {
        if (v === undefined) return undefined;
        const d = typeof v === "string" ? v.toLowerCase() : "";
        if (!PORT_DIRS.includes(d as PortDir)) {
          throw new Error(`AI updateEdge 操作的 ${field} 非法${no}: ${String(v)}`);
        }
        return d as PortDir;
      };
      const refText = str(r?.text);
      const nextFrom = str(op.from);
      const nextTo = str(op.to);
      const nextFromDir = dirOf(op.fromDir, "fromDir");
      const nextToDir = dirOf(op.toDir, "toDir");
      // 分支标签：省略保持不变；空字符串表示清除（须与「不改」显式区分），
      // 非字符串视为脏字段
      let nextText: string | undefined;
      if (op.text !== undefined) {
        if (typeof op.text !== "string") {
          throw new Error(`AI updateEdge 操作的 text 不是字符串${no}`);
        }
        nextText = op.text.trim();
      }
      return {
        op: "updateEdge",
        ref: refId ?? { from: refFrom!, to: refTo!, ...(refText ? { text: refText } : {}) },
        ...(nextFrom ? { from: nextFrom } : {}),
        ...(nextTo ? { to: nextTo } : {}),
        ...(nextFromDir ? { fromDir: nextFromDir } : {}),
        ...(nextToDir ? { toDir: nextToDir } : {}),
        ...(nextText !== undefined ? { text: nextText } : {}),
      };
    }
    throw new Error(`AI 返回了未知操作类型${no}: ${String(op.op)}`);
  });
  const isControl = (o: AIFlowOp) => o.op === "undo" || o.op === "redo";
  const isCanvasOp = (o: AIFlowOp) =>
    o.op === "render" ||
    o.op === "layout" ||
    o.op === "createNode" ||
    o.op === "updateEdge" ||
    o.op === "replaceShape" ||
    o.op === "setNodeText" ||
    o.op === "style" ||
    o.op === "removeNode" ||
    o.op === "removeEdge";
  if (validated.some(isControl) && validated.some(isCanvasOp))
    throw new Error("AI 的 undo/redo 操作不能与改图操作混用，请分开执行");
  if (
    validated.some((o) => o.op === "render" || o.op === "layout") &&
    validated.some((o) => o.op === "createNode" || o.op === "updateEdge" || o.op === "replaceShape" || o.op === "setNodeText" || o.op === "style" || o.op === "removeNode" || o.op === "removeEdge")
  )
    throw new Error("AI 的增量操作不能与整图重绘或重排混用，请分开执行");
  return validated;
}

// 结构化操作已由 normalizeAIFlowOps 校验，控制器不再解析模型文本。
