import { capabilityKey } from "@silkor/core";
import type { CapabilityKey, EdgeShape, Text } from "@silkor/core";
import type { LayoutDirection, MindMapNode, Style } from "./types";

// 导图 AI 编辑的结构化操作协议、目标定位与规整纯函数。
// 宿主负责工具调用与上下文；本模块只接受/校验结构化 op，不解析模型文本。

// ---- 结构化操作 ----

// 在目标节点下插入子树：index 缺省追加到末尾（index 为插入后的兄弟位次，0 起）；
// nodes 为完整子树数据（text 必填，children/style/collapsed 递归可选）。
// target 可选：节点 id / 节点文本 / 路径（"A/B/C"）/ 带序号文本（"文本[2]"），
// 缺省为锚点节点（当前激活节点）
export interface AIMindMapAddOp {
  op: "add";
  target: string;
  index?: number;
  nodes: MindMapNode[];
}

// 修改目标节点文本
export interface AIMindMapEditOp {
  op: "edit";
  target: string;
  text: string;
}

// 移动节点子树到新父节点；不能移动到自身子树内
export interface AIMindMapMoveOp {
  op: "move";
  target: string;
  parent?: string;
  index?: number;
}

// 删除目标节点及其整个子树（根节点不可删）
export interface AIMindMapDeleteOp {
  op: "delete";
  target: string;
}

// 用完整新导图数据整体替换当前导图（重排/重构/重新生成类指令）：
// tree 为完整新树数据（根节点 text 必填，children/style/collapsed 递归可选，
// 节点可沿用原 id 或省略——省略时运行时自动生成），一条操作即一个原子变更
export interface AIMindMapRenderOp {
  op: "render";
  tree: MindMapNode;
}

export interface AIMindMapAnswerOp {
  op: "answer";
  text: string;
}

export interface AIMindMapUndoOp {
  op: "undo";
}

export interface AIMindMapRedoOp {
  op: "redo";
}

export interface AIMindMapHistoryOp {
  op: "history";
}

// 修改目标节点外观：style 为部分样式补丁（只需给出要改的属性），与节点当前
// 自定义样式（无自定义时为实际生效样式）合并后整体应用并记入历史
export interface AIMindMapStyleOp {
  op: "style";
  target: string;
  style: Partial<Style>;
}

// 折叠/展开目标节点（折叠子树隐藏，展开恢复）：不入撤销栈（与手动开关同语义）；
// target 缺省为锚点节点
export interface AIMindMapCollapseOp {
  op: "collapse";
  target?: string;
  collapsed: boolean;
}

// 调整布局方向：left 从左往右 / right 从右往左 / down 自上而下 / both 双向平衡。
// 记入历史（与手动切换同一条命令链路）
export interface AIMindMapLayoutOp {
  op: "layout";
  direction: LayoutDirection;
}

// 调整连线样式：bezier 贝塞尔 S 曲线 / path Z 字折线 / rPath 圆角折线。记入历史
export interface AIMindMapEdgeOp {
  op: "edge";
  shape: EdgeShape;
}

// 只读操作：读取当前选中节点（含激活锚点），结果并入 answer
export interface AIMindMapSelectionOp {
  op: "selection";
}

export type AIMindMapOp =
  | AIMindMapAddOp
  | AIMindMapEditOp
  | AIMindMapMoveOp
  | AIMindMapDeleteOp
  | AIMindMapRenderOp
  | AIMindMapAnswerOp
  | AIMindMapUndoOp
  | AIMindMapRedoOp
  | AIMindMapHistoryOp
  | AIMindMapStyleOp
  | AIMindMapCollapseOp
  | AIMindMapLayoutOp
  | AIMindMapEdgeOp
  | AIMindMapSelectionOp;

export interface AIEditResult {
  // 实际生效的变更条数：编辑类 run 为编译执行的命令数，undo/redo run 为成功
  // 驱动历史链的次数（被跳过的无操作不计）
  applied: number;
  ops: AIMindMapOp[];
  // 逐步执行反馈链：每条操作做了什么、落到哪个节点、是否被跳过（如改名前后相同）
  steps: AIEditStep[];
  // history 等只读操作的可读文本
  answer?: string;
}

// 单条操作的执行反馈：宿主可直接展示，便于定位"编辑看不到效果"类问题
// （同名文本匹配到其它节点 / 目标不存在整体失败 / 无变化被跳过）
export interface AIEditStep {
  op: AIMindMapOp;
  // 可读描述："在「前端」下添加 3 个子节点" / "将「测试」改为「质量保障」" / "删除「旧方案」及其 2 个子节点"
  label: string;
  // applied = 已执行；skipped = 无实际变化（如 edit 前后文本相同）
  status: "applied" | "skipped";
  // 实际解析到的目标节点（id + 文本）：文本匹配/锚点缺省时可见真实落点
  target?: { id: string; text: string };
}

// 能力键：消费方只认能力名与契约，不认提供方插件
export const AI_EDITING_CAPABILITY: CapabilityKey<AIEditingController> =
  capabilityKey<AIEditingController>("mindmap.ai");

// AI 控制器类型（能力键引用）：实现见 ai-controller.ts（此处 type-only 前向声明，
// 避免协议模块反向依赖控制器）
export type AIEditingController = import("./ai-controller").AIEditingController;

// ---- 目标定位（纯函数，导出便于测试）----

// 节点的根起路径："线性代数/行列式"（文本直连，用于消歧提示与请求上下文）
export function nodePath(node: Text): string {
  const parts: string[] = [];
  let cur: Text | null = node;
  while (cur) {
    parts.unshift(cur.text);
    cur = cur.parent as Text | null;
  }
  return parts.join("/");
}

// 先序收集树 + 批内新建节点（同名文本的全量候选）
export function collectTargetCandidates(
  root: Text,
  extra?: Iterable<Text>,
): Text[] {
  const out: Text[] = [];
  const walk = (n: Text) => {
    out.push(n);
    n.children.forEach((c) => walk(c as Text));
  };
  walk(root);
  if (extra) for (const n of extra) if (!out.includes(n)) out.push(n);
  return out;
}

// 解析定位段："矩阵" → { text: "矩阵", nth: 1 }；"矩阵[2]" → 第 2 个同名节点
export function parseTargetSegment(seg: string): { text: string; nth: number } {
  const m = seg.match(/^(.*)\[(\d+)\]$/);
  if (!m) return { text: seg, nth: 1 };
  return { text: m[1], nth: Math.max(1, parseInt(m[2], 10)) };
}

// 在候选列表中按段定位（文本精确匹配 + [n] 序号消歧，n 为 1 起的先序位次）
export function matchTargetSegment(nodes: Text[], seg: string): Text | null {
  const { text, nth } = parseTargetSegment(seg);
  const hits = nodes.filter((n) => n.text === text);
  return hits[nth - 1] ?? null;
}

// 按斜杠路径定位："线性代数/矩阵" / "线性代数/矩阵[2]/行"——从根逐段下钻。
// nodePath 产出的路径以根文本开头，首段命中根文本时跳过
export function resolveTargetByPath(root: Text, path: string): Text | null {
  let cur: Text = root;
  let segs = path
    .split("/")
    .map((s) => s.trim())
    .filter(Boolean);
  if (segs[0] === root.text) segs = segs.slice(1);
  for (const seg of segs) {
    const next = matchTargetSegment(cur.children as Text[], seg);
    if (!next) return null;
    cur = next;
  }
  return cur;
}

const MAX_TREE_DEPTH = 256;
const MAX_TREE_NODES = 50_000;

function isRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function hasOwn(target: object, key: PropertyKey) {
  return Object.prototype.hasOwnProperty.call(target, key);
}

function isAbsent(value: unknown) {
  return value === undefined || value === null;
}

function checkKeys(value: Record<string, unknown>, keys: readonly string[], no: string) {
  if (Object.keys(value).some((key) => !keys.includes(key))) {
    throw new Error(`AI 操作包含不支持的字段${no}`);
  }
}

function checkIndex(value: unknown, no: string): number | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) {
    throw new Error(`AI 操作的 index 应为非负整数${no}`);
  }
  return value;
}

function optionalTarget(value: unknown, no: string): string | undefined {
  if (isAbsent(value)) return undefined;
  if (typeof value !== "string" || !value.trim()) {
    throw new Error(`AI 操作目标应为非空节点 id / 文本 / 路径${no}`);
  }
  return value;
}

// radius 允许单个非负数或 1/2/4 个非负数（CSS 风格），padding 只接受 1-4 个非负数。
// 判定前用 Object.prototype.hasOwnProperty，不读取 getter 作为“合法数组元素”。
const isValidLength = (n: unknown): n is number =>
  typeof n === "number" && Number.isFinite(n) && n >= 0;
const STYLE_KEYS: Readonly<Record<string, "string" | "number" | "padding" | "radius">> = {
  color: "string", backgroundColor: "string", borderColor: "string", fontFamily: "string",
  fontSize: "number", fontWeight: "number", radius: "radius", borderWidth: "number",
  lineHeight: "number", padding: "padding",
};

// 校验并规整 style 各属性（键集与值类型见 STYLE_KEYS；radius/padding 支持 CSS
// 风格数组形态）。返回新对象，不改写调用方输入；非法键或值抛错
function normalizeStyleEntries(input: unknown, no: string): Record<string, unknown> {
  if (!isRecord(input)) throw new Error(`AI style 应为对象${no}`);
  const normalized: Record<string, unknown> = {};
  for (const [key, raw] of Object.entries(input)) {
    const type = hasOwn(STYLE_KEYS, key) ? STYLE_KEYS[key] : undefined;
    let valid = false;
    let value: unknown = raw;
    if (type === "padding" || type === "radius") {
      if (Array.isArray(raw)) {
        const okLen = type === "padding"
          ? raw.length >= 1 && raw.length <= 4
          : raw.length === 1 || raw.length === 2 || raw.length === 4;
              let all = true;
        const copy: number[] = [];
        for (let i = 0; i < raw.length; i++) {
          if (!hasOwn(raw, i)) { all = false; break; }
          const n = raw[i] as unknown;
          if (!isValidLength(n)) { all = false; break; }
          copy.push(n);
        }
        if (all) { valid = true; value = copy; }
      } else if (type === "radius" && isValidLength(raw)) {
        valid = true;
      }
    } else if (type === "string") {
      valid = typeof raw === "string" && !!raw.trim();
    } else if (type === "number") {
      valid = typeof raw === "number" && Number.isFinite(raw);
    }
    if (!valid) throw new Error(`AI style.${key} 值无效${no}`);
    normalized[key] = value;
  }
  return normalized;
}

// style 补丁（AI style 操作）：只允许已知属性、至少一项；返回规整副本
export function normalizeStylePatch(input: unknown, no = ""): Partial<Style> {
  if (!isRecord(input) || !Object.keys(input).length) {
    throw new Error(`AI style 操作的 style 应为非空对象${no}`);
  }
  return normalizeStyleEntries(input, no) as Partial<Style>;
}

// 递归校验并返回新数据，不改写调用方输入。id 是会话引用，由控制器按现有树去重；
// 整树内重复 id 和原树 id 冲突均拒绝，防止一个批内出现两个同 id 的节点。
export function normalizeRenderTree(input: unknown, no = ""): MindMapNode {
  if (!isRecord(input) || typeof input.text !== "string" || !input.text.trim()) {
    throw new Error(`AI render 操作的 tree 节点缺少 text${no}`);
  }
  let nodeCount = 0;
  const seenIds = new Set<string>();
  const active = new Set<object>();
  const visit = (value: unknown, path: string, depth: number): MindMapNode => {
    if (typeof value === "object" && value !== null) {
      if (active.has(value)) throw new Error(`AI 树存在循环引用${no} at ${path}`);
      active.add(value);
    }
    try { return visitInner(value, path, depth); }
    finally { if (typeof value === "object" && value !== null) active.delete(value); }
  };
  const visitInner = (value: unknown, path: string, depth: number): MindMapNode => {
    if (depth > MAX_TREE_DEPTH || ++nodeCount > MAX_TREE_NODES) {
      throw new Error(`AI render 操作的树超出节点数或嵌套深度限制${no}`);
    }
    if (!isRecord(value) || typeof value.text !== "string" || !value.text.trim()) {
      throw new Error(`AI render 操作的 tree 节点缺少 text${no} at ${path}`);
    }
    checkKeys(value, ["id", "text", "children", "collapsed", "style"], `${no} at ${path}`);
    let id: string | undefined;
      if (value.id !== undefined) {
      if (typeof value.id !== "string" || !value.id.trim() || value.id.trim() !== value.id || seenIds.has(value.id)) {
        throw new Error(`AI render 操作的节点 id 无效或重复${no} at ${path}`);
      }
      id = value.id;
      seenIds.add(id);
    }
    if (value.collapsed !== undefined && typeof value.collapsed !== "boolean") {
      throw new Error(`AI render 操作的 collapsed 应为布尔值${no} at ${path}`);
    }
    let style: MindMapNode["style"];
    if (value.style !== undefined) {
      if (!isRecord(value.style)) throw new Error(`AI render 操作的 style 应为对象${no} at ${path}`);
      style = normalizeStyleEntries(value.style, `${no} at ${path}`) as unknown as MindMapNode["style"];
    }
    if (value.children !== undefined && !Array.isArray(value.children)) {
      throw new Error(`AI render 操作的 children 应为数组${no} at ${path}`);
    }
    return {
      ...(id === undefined ? {} : { id }),
      text: value.text.trim(),
      ...(style === undefined ? {} : { style }),
      ...(value.collapsed === undefined ? {} : { collapsed: value.collapsed }),
      children: (value.children as unknown[] | undefined)?.map((child, i) =>
        visit(child, `${path}/${i}`, depth + 1)) ?? [],
    };
  };
  return visit(input, "root", 0);
}

// 原地对象/数组、无效样式、循环引用与非整数索引均拒绝。识别到的操作支持批内 add；
// 整树替换和跨操作树形引用由控制器的事务编译验证。控制与编辑不能混用。
export function normalizeAIOps(raw: unknown): AIMindMapOp[] {
  if (!isRecord(raw) && !Array.isArray(raw)) throw new Error("操作格式错误：应为操作数组");
  if (Array.isArray(raw) && hasOwn(raw, -1)) throw new Error("操作数组存在无效索引");
  if (isRecord(raw)) checkKeys(raw, ["ops"], "");
  const list = Array.isArray(raw) ? raw : raw.ops;
  if (!Array.isArray(list)) throw new Error("操作格式错误：应为操作数组");
  if (!list.length) throw new Error("操作数组不能为空");
  let edits = 0;
  let controls = 0;
  const seenIds = new Set<string>();
  const collectIds = (node: MindMapNode) => {
    if (node.id) {
      if (seenIds.has(node.id)) throw new Error(`AI 操作中的节点 id 重复: ${node.id}`);
      seenIds.add(node.id);
    }
    node.children.forEach(collectIds);
  };
  if (Array.isArray(list) && hasOwn(list, -1)) throw new Error("操作数组存在无效索引");
  const ops = Array.from(list, (item, i): AIMindMapOp => {
    const no = `（第 ${i + 1} 项）`;
    if (!isRecord(item) || typeof item.op !== "string") {
      throw new Error(`AI 返回了未知操作类型${no}`);
    }
    const op = item;
    if (op.op === "add") {
      checkKeys(op, ["op", "target", "index", "nodes"], no);
      const target = optionalTarget(op.target, no);
      const index = checkIndex(op.index, no);
      if (!Array.isArray(op.nodes) || !op.nodes.length) throw new Error(`AI add 操作的 nodes 不能为空${no}`);
      if (!target) throw new Error(`AI add 操作缺少 target 节点${no}`);
      const nodes = op.nodes.map((n, j) => normalizeRenderTree(n, `${no} nodes[${j}]`));
      nodes.forEach(collectIds);
      edits++;
      return { op: "add", target, ...(index === undefined ? {} : { index }), nodes };
    }
    if (op.op === "edit") {
      checkKeys(op, ["op", "target", "text"], no);
      if (typeof op.text !== "string") throw new Error(`AI edit 操作缺少 text${no}`);
      const target = optionalTarget(op.target, no);
      edits++;
      if (target === undefined) throw new Error(`AI edit 操作缺少 target 节点${no}`);
      return { op: "edit", target, text: op.text };
    }
    if (op.op === "move") {
      checkKeys(op, ["op", "target", "parent", "index"], no);
      const target = optionalTarget(op.target, no);
      const parent = optionalTarget(op.parent, no);
      const index = checkIndex(op.index, no);
      edits++;
      if (target === undefined) throw new Error(`AI move 操作缺少 target 节点${no}`);
      return { op: "move", target, ...(parent === undefined ? {} : { parent }),
        ...(index === undefined ? {} : { index }) };
    }
    if (op.op === "delete") {
      checkKeys(op, ["op", "target"], no);
      const target = optionalTarget(op.target, no);
      edits++;
      if (target === undefined) throw new Error(`AI delete 操作缺少 target 节点${no}`);
      return { op: "delete", target };
    }
    if (op.op === "render") {
      checkKeys(op, ["op", "tree"], no);
      edits++;
      const tree = normalizeRenderTree(op.tree, no);
      collectIds(tree);
      return { op: "render", tree };
    }
    if (op.op === "answer") {
      checkKeys(op, ["op", "text"], no);
      if (typeof op.text !== "string" || !op.text.trim()) throw new Error(`AI answer 操作缺少 text${no}`);
      return { op: "answer", text: op.text };
    }
    if (op.op === "undo" || op.op === "redo" || op.op === "history") {
      checkKeys(op, ["op"], no);
      if (op.op !== "history") controls++;
      return { op: op.op };
    }
    if (op.op === "selection") {
      checkKeys(op, ["op"], no);
      return { op: "selection" };
    }
    if (op.op === "style") {
      checkKeys(op, ["op", "target", "style"], no);
      const target = optionalTarget(op.target, no);
      if (!target) throw new Error(`AI style 操作缺少 target 节点${no}`);
      edits++;
      return { op: "style", target, style: normalizeStylePatch(op.style, no) };
    }
    if (op.op === "collapse") {
      checkKeys(op, ["op", "target", "collapsed"], no);
      const target = optionalTarget(op.target, no);
      if (typeof op.collapsed !== "boolean") {
        throw new Error(`AI collapse 操作缺少 collapsed 布尔值${no}`);
      }
      edits++;
      return { op: "collapse", ...(target === undefined ? {} : { target }), collapsed: op.collapsed };
    }
    if (op.op === "layout") {
      checkKeys(op, ["op", "direction"], no);
      const dirs: LayoutDirection[] = ["left", "right", "down", "both"];
      if (!dirs.includes(op.direction as LayoutDirection)) {
        throw new Error(`AI layout 操作的 direction 应为 left/right/down/both${no}`);
      }
      edits++;
      return { op: "layout", direction: op.direction as LayoutDirection };
    }
    if (op.op === "edge") {
      checkKeys(op, ["op", "shape"], no);
      const shapes: EdgeShape[] = ["bezier", "path", "rPath"];
      if (!shapes.includes(op.shape as EdgeShape)) {
        throw new Error(`AI edge 操作的 shape 应为 bezier/path/rPath${no}`);
      }
      edits++;
      return { op: "edge", shape: op.shape as EdgeShape };
    }
    throw new Error(`AI 返回了未知操作类型${no}`);
  });
  if (controls && edits) throw new Error("AI 的 undo/redo 操作不能与编辑类操作混用，请分开执行");
  return ops;
}
