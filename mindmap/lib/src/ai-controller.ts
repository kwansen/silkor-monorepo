import { compose } from "@silkor/core";
import type {
  App,
  EdgeShape,
  HistoryCommand,
  Node,
  Plugin,
  SerializedCommand,
  Text,
} from "@silkor/core";
import type {
  HistoryCapability,
  HistorySnapshot,
  SelectionCapability,
} from "@silkor/core";
import type { MindEdge } from "./Edge";
import {
  makeDeleteCommand,
  makeMoveCommand,
  makePasteCommand,
  makeRenderCommand,
  makeStyleCommand,
  makeTextCommand,
} from "./commands";
import type { ActivationController } from "./editing";
import type { MindTree } from "./model";
import type { MindMapChangeType, MindMapNode, LayoutDirection, Style } from "./types";
import type {
  AIEditResult,
  AIMindMapOp,
  AIEditStep,
} from "./ai-protocol";
import {
  AI_EDITING_CAPABILITY,
  collectTargetCandidates,
  nodePath,
  normalizeAIOps,
  normalizeRenderTree,
  parseTargetSegment,
  resolveTargetByPath,
} from "./ai-protocol";
import { describeHistoryCommand } from "./ai-report";

type HistoryAccess = Pick<HistoryCapability, "exec" | "exportJSON" | "undo" | "redo"> & {
  takeStacks?: () => { undo: HistoryCommand[]; redo: HistoryCommand[] };
  restoreStacks?: (undo: readonly HistoryCommand[], redo: readonly HistoryCommand[]) => void;
};
type SceneApp = Pick<App, "add" | "remove"> & Partial<Pick<App, "children" | "reorder" | "camera">>;
// 只撤销 AI 事务会触及的场景/树属性；应用层排序由末尾的 sceneZOrder 精确恢复。
function restoreTree(model: MindTree, state: ReturnType<typeof captureTree>): void {
  const nodes = state.nodes;
  const all = [...nodes];
  for (const node of nodes) {
    for (const child of [...node.children] as Text[]) {
      node.detachChild(child);
      if (!nodes.includes(child)) { all.push(child); child.parent = null; }
    }
  }
  for (const node of all) {
    for (const child of [...node.children] as Text[]) node.detachChild(child);
    if (!nodes.includes(node)) { node.visible = false; continue; }
    node.text = state.text.get(node)!;
    const id = state.ids.get(node);
    if (id !== undefined) node.id = id;
    node.visible = state.visible.get(node)!;
    node.collapsed = state.collapsed.get(node)!;
    const style = state.nodeStyles.get(node);
    const custom = state.customStyles.get(node);
    if (style) model.applyNodeStyle(node, style);
    if (custom) model.registerCustomStyle(node, custom);
    else if (model.customStyleOf(node)) model.registerCustomStyle(node, state.clearedCustom!);
  }
  for (const node of nodes) {
    const wanted = state.children.get(node)!;
    for (let i = 0; i < wanted.length; i++) node.attachChild(wanted[i]!, i);
  }
  model.root = state.root;
  model.setDirection(state.direction);
  for (const edge of state.edges) {
    edge.visible = state.edgeVisible.get(edge)!;
    edge.vertical = state.edgeVertical.get(edge)!;
  }
}
function captureTree(model: MindTree) {
  const state = {
    root: model.root, edges: [...model.edges], nodes: [] as Text[],
    text: new Map<Text, string>(), children: new Map<Text, Text[]>(),
    ids: new Map<Text, string | null>(), visible: new Map<Text, boolean>(), collapsed: new Map<Text, boolean>(),
    edgeVisible: new Map(model.edges.map((e) => [e, e.visible])),
    edgeVertical: new Map(model.edges.map((e) => [e, e.vertical])),
    nodeStyles: new Map<Text, ReturnType<MindTree["styleOf"]>>(),
    customStyles: new Map<Text, ReturnType<MindTree["customStyleOf"]>>(),
    direction: model.directionRef.value,
    clearedCustom: model.styleOf(model.root!) ? { ...model.styleOf(model.root!)! } : undefined,
  };
  const walk = (node: Text) => {
    state.nodes.push(node);
    state.text.set(node, node.text);
    state.children.set(node, [...node.children] as Text[]);
    state.ids.set(node, node.id);
    state.visible.set(node, !!node.visible);
    state.collapsed.set(node, !!node.collapsed);
    state.nodeStyles.set(node, model.styleOf(node));
    state.customStyles.set(node, model.customStyleOf(node));
    // 仅保存现有树；事务可能生成的临时节点/边由暂存区保留至应用层排序完成。
    for (const child of node.children as Text[]) walk(child);
  };
  if (model.root) walk(model.root);
  return state;
}

// 包内只做结构化操作校验、编译、命令执行与历史/布局联动；模型调用由宿主负责。
// 一次改图的全部编译命令作为一条组合历史记录，一次 undo 整体回退。

export interface AIEditingDeps {
  app: Pick<App, "add" | "remove"> & Partial<Pick<App, "children" | "reorder" | "camera">>;
  model: MindTree;
  history: Pick<HistoryCapability, "exec" | "exportJSON">;
  // 撤销/重做入口（门面接线，与手动 Ctrl+Z 完全同源：含编辑态/拖拽守卫、
  // 清空选中态、重布局与宿主通知）：返回是否实际执行了一条命令
  undo: () => Promise<boolean>;
  redo: () => Promise<boolean>;
  // 挂载节点登记点击激活（经命令 redo 的 bindNode 统一收口，见 commands.ts）
  bindNode: (node: Text) => void;
  sel: Pick<SelectionCapability<Text>, "items" | "clear">;
  activation: Pick<
    ActivationController,
    "active" | "activate" | "deactivate" | "editing"
  > & { setSelection?: (items: Text[]) => void };
  // 画布交互忙守卫（拖拽/框选进行中，编辑态由 activation.editing 单独判定）：
  // apply 入口与 exec 前各查一次，避免操作与进行中的变更互踩（删除目标会悬空）
  busy?: () => boolean;
  onRelayout: () => Promise<void> | void;
  emitChange: (type: MindMapChangeType) => void;
  // 布局方向切换入口（门面 setLayout：历史记录/重布局/宿主通知统一收口）；
  // AI layout 操作消费，缺省时该操作报"不支持"
  setLayout?: (direction: LayoutDirection) => Promise<void>;
  // 连线样式切换入口（门面 setEdgeStyle：历史记录/连线重建统一收口）；
  // AI edge 操作消费，缺省时该操作报"不支持"
  setEdgeStyle?: (shape: EdgeShape) => void;
}

export class AIEditingController {
  // 防并发：上一轮操作应用未落定前拒绝新一轮
  private busy = false;

  constructor(private deps: AIEditingDeps) {}

  private collectTargetCandidates(): Text[] {
    const root = this.deps.model.root;
    if (!root) return [];
    const nodes: Text[] = [];
    const seen = new Set<Text>();
    const walk = (node: Text) => {
      if (seen.has(node)) return;
      seen.add(node);
      nodes.push(node);
      for (const c of node.children) walk(c as Text);
    };
    walk(root);
    return nodes;
  }
  // 校验/目标解析/编译先于执行，失败不应用命令；control 与改图不可混用
  async apply(
    rawOps: unknown,
    options: { anchorId?: string } = {},
  ): Promise<AIEditResult> {
    if (this.busy) throw new Error("AI 编辑进行中，请稍候");
    const { model, activation } = this.deps;
    const root = model.root;
    if (!root) throw new Error("思维导图尚未初始化完成");
    const ops = normalizeAIOps(rawOps as AIMindMapOp[]);
    if (activation.editing) throw new Error("请先结束当前编辑再执行 AI 操作");
    if (this.deps.busy?.())
      throw new Error("画布交互进行中（拖拽/框选），请稍后再执行 AI 操作");
    const anchorId = options.anchorId ?? activation.active?.id ?? root.id!;
    const answer = ops.find((op) => op.op === "answer")?.text;

    const hasControl = ops.some((o) => o.op === "undo" || o.op === "redo");
    if (
      hasControl &&
      ops.some(
        (o) =>
          o.op === "add" ||
          o.op === "edit" ||
          o.op === "move" ||
          o.op === "delete" ||
          o.op === "render",
      )
    )
      throw new Error("AI 的 undo/redo 操作不能与编辑类操作混用，请分开执行");

    this.busy = true;
    try {
      if (hasControl) {
        const steps: AIEditStep[] = [];
        const answers = answer ? [answer] : [];
        let applied = 0;
        for (const op of ops) {
          if (op.op === "undo") {
            const ok = await this.deps.undo();
            if (ok) applied++;
            steps.push({
              op,
              label: ok ? "撤销最近一次变更" : "没有可撤销的变更，已跳过",
              status: ok ? "applied" : "skipped",
            });
          } else if (op.op === "redo") {
            const ok = await this.deps.redo();
            if (ok) applied++;
            steps.push({
              op,
              label: ok ? "重做最近一次被撤销的变更" : "没有可重做的变更，已跳过",
              status: ok ? "applied" : "skipped",
            });
          } else if (op.op === "history") {
            answers.push(this.readHistoryReport());
            steps.push({ op, label: "读取历史记录", status: "applied" });
          } else if (op.op === "selection") {
            answers.push(this.readSelectionReport());
            steps.push({ op, label: "读取选中节点", status: "applied" });
          }
        }
        return {
          applied,
          ops,
          steps,
          answer: answers.filter(Boolean).join("\n\n") || undefined,
        };
      }

      const { commands, created, steps, focus, activate, historyText, selectionText, expandLater } =
        this.compile(ops, anchorId);
      const mergedAnswer =
        [answer, selectionText, historyText].filter(Boolean).join("\n\n") || undefined;
      if (!commands.length) {
        // 无结构变更：仍可能携带 layout/edge/collapse 等全局视觉操作
        await this.runPostOps(ops, steps, anchorId);
        return { applied: 0, ops, steps, answer: mergedAnswer };
      }
      if (this.deps.activation.editing || this.deps.busy?.())
        throw new Error("AI 编辑被画布交互打断（拖拽/框选进行中），请重试");
      const history = this.deps.history as HistoryAccess;
      if (!history.takeStacks || !history.restoreStacks) {
        throw new Error("当前历史不支持可恢复 AI 事务，请使用支持原栈补偿的历史插件");
      }
      const originalHistory = history.takeStacks();
      const original = captureTree(model);
      const originalSelection = [...this.deps.sel.items];
      const originalEditing = this.deps.activation.editing;
      const originalViewport = this.deps.app.camera?.viewport;
      const cameraState = originalViewport ? { ...originalViewport } : undefined;
      const originalBind = this.deps.bindNode;
      const originalLayer = [...(this.deps.app.children ?? [])];
      const generatedNodes: Text[] = [];
      const generatedEdges: MindEdge[] = [];
      let stagedLayer: Node[] | null = null;
      const generatedTrees = new Set<Node>();
      const collectNodes = (node: Text) => {
        if (!original.nodes.includes(node)) {
          generatedNodes.push(node);
          generatedTrees.add(node as Node);
        }
        for (const child of node.children as Text[]) collectNodes(child);
      };
      try {
        for (const target of expandLater) if (target.collapsed) model.expand(target);
        this.deps.activation.deactivate();
        const renderNode = model.renderNode.bind(model);
        model.renderNode = (...args) => {
          const node = renderNode(...args);
          collectNodes(node);
          return node;
        };
        const createEdge = model.createEdge.bind(model);
        model.createEdge = (...args) => { const e = createEdge(...args); generatedEdges.push(e); return e; };
        this.deps.bindNode = (node: Text) => {
          for (const n of this.collectTargetCandidates()) {
            if (!original.nodes.includes(n) && !generatedNodes.includes(n)) generatedNodes.push(n);
          }
          originalBind(node);
        };
        try {
          history.exec(compose("ai", ...commands.map((cmd) => compose(cmd.type, cmd))));
          if (this.deps.app.children) {
            stagedLayer = [...this.deps.app.children];
            for (const item of stagedLayer) {
              if (!originalLayer.includes(item)) {
                if (generatedTrees.has(item)) continue;
                if (item !== model.root && !model.edges.includes(item as MindEdge)) generatedTrees.add(item);
              }
            }
          }
        } finally {
          model.renderNode = renderNode;
          model.createEdge = createEdge;
          this.deps.bindNode = originalBind;
        }
        await this.deps.onRelayout();
        if (this.deps.app.children && this.deps.app.reorder && stagedLayer) {
          const children = this.deps.app.children;
          const retained = originalLayer.filter((item) => children.includes(item));
          const oldLayer = this.deps.app.reorder.bind(this.deps.app);
          const known = new Set<Node>([...generatedEdges, ...generatedNodes, ...generatedTrees]);
          const added = children.filter((item) => !originalLayer.includes(item));
          const appendNodes = added.filter((item) => !known.has(item));
          const appendEdges = added.filter((item) => known.has(item) && item !== model.root);
          for (let i = 0; i < retained.length; i++) if (children[i] !== retained[i]) oldLayer(retained[i]!, i);
          // 连线在节点下层；既有外部层不触碰，新项只插到其对应区域，保留原有相对顺序。
          const firstNode = children.findIndex((item) => appendNodes.includes(item as Text) || item === model.root || original.nodes.includes(item as Text));
          for (let i = appendEdges.length - 1; i >= 0; i--) {
            if (children.includes(appendEdges[i]!)) oldLayer(appendEdges[i]!, Math.max(0, firstNode));
          }
          for (const node of appendNodes) if (children.includes(node)) oldLayer(node, children.length - 1);
          for (const edge of generatedEdges) {
            if (children.includes(edge) && originalLayer.includes(edge)) oldLayer(edge, Math.max(0, children.indexOf(edge.fromNode)));
          }
        }
        // 全局视觉类操作（layout/edge/collapse）：结构事务落定后执行
        await this.runPostOps(ops, steps, anchorId);
      } catch (error) {
        let rollbackError: unknown;
        try {
          this.deps.activation.deactivate();
          const firstUnattached = generatedNodes.filter((node) => node !== original.root);
          const app = this.deps.app;
          if (app.children && stagedLayer) {
            for (const item of stagedLayer) {
              if (!originalLayer.includes(item)) app.remove(item);
            }
            for (const item of originalLayer) if (!app.children.includes(item)) {
              if (app.children.length) throw new Error("场景不能追加旧节点，层级顺序需外部恢复");
              app.add(item);
            }
            if (app.reorder) for (let i = 0; i < originalLayer.length; i++) {
              if (app.children[i] !== originalLayer[i]) app.reorder(originalLayer[i]!, i);
            }
          }
          for (const node of generatedNodes) {
            for (const child of [...node.children] as Text[]) node.detachChild(child);
          }
          restoreTree(model, original);
          for (const node of firstUnattached) {
            for (const child of [...node.children] as Text[]) node.detachChild(child);
            (node as unknown as { _children: Text[] })._children = [];
          }
          for (const edge of generatedEdges) {
            edge.visible = false;
            edge.fromNode = original.root!;
            edge.toNode = original.root!;
          }
          if (originalEditing) throw new Error("原编辑会话已中断");
          history.restoreStacks(originalHistory.undo, originalHistory.redo);
          this.deps.sel.clear();
          if (originalSelection.length) {
            if (this.deps.activation.setSelection) this.deps.activation.setSelection(originalSelection);
            else for (const item of originalSelection) if (!this.deps.sel.items.includes(item)) (this.deps.sel.items as Text[]).push(item);
          }
          await this.deps.onRelayout();
        } catch (cause) { rollbackError = cause; }
        finally {
          if (cameraState && this.deps.app.camera?.setViewport) {
            try { this.deps.app.camera.setViewport(cameraState); } catch (cause) { rollbackError ??= cause; }
          }
        }
        if (rollbackError) throw new Error(`AI 编辑失败且恢复不完整: ${String(error)}; ${String(rollbackError)}`);
        throw error;
      }
      const activateNode = activate ?? (created[created.length - 1] ?? null);
      if (activateNode) this.deps.activation.activate(activateNode);
      if (focus) this.deps.app.camera?.centerOn(focus.x + focus.width / 2, focus.y + focus.height / 2);
      this.deps.emitChange("ai");
      return { applied: commands.length, ops, steps, answer: mergedAnswer };
    } finally {
      this.busy = false;
    }
  }

  // 把操作序列编译为历史命令：编译期不改动树结构（树变更只发生在 redo 里），
  // 批内前序操作的新建节点/连线经会话注册表对后续操作可见（先 add 再 edit
  // 新节点等链式指令可用）。任一操作目标非法即抛错，整体拒绝。
  // fallbackId 为本次 run 的锚点节点 id：op.target 缺省时的目标
  private compile(
    ops: AIMindMapOp[],
    fallbackId: string,
  ): {
    commands: HistoryCommand[];
    created: Text[];
    steps: AIEditStep[];
    // 最后落点（最后新建/移动的节点）：供 run 聚焦视口
    focus: Text | null;
    // 指定激活节点（render 整树替换激活新根）；缺省沿用"最后新建节点"规则
    activate: Text | null;
    // history 操作读取的历史描述（无 history 操作时为 null），并入 run 的 answer
    historyText: string | null;
    // selection 操作读取的选中节点描述（无 selection 操作时为 null），并入 run 的 answer
    selectionText: string | null;
    expandLater: Set<Text>;
  } {
    const { model, app, bindNode } = this.deps;
    const root = model.root!;
    // 全批在快照上模拟，渲染待插入节点时不改变原树的折叠态、可见性、缓存或连线。
    const treeIndex = model.indexById();
    const expandLater = new Set<Text>();
    const markExpand = (node: Text) => {
      if (node.collapsed) expandLater.add(node);
    };
    // 批内会话注册表：新建节点 id → 运行时节点（redo 前不在树上，nodeById 查不到）
    const session = new Map<string, Text>();
    // 批内新建（尚未入模型连线表）的连线：move 的旧连线查找需覆盖这些；
    // delete 的死连线改在 redo 时按当时连线表计算（届时批内连线均已入表）
    const pendingEdges: MindEdge[] = [];
    // 批内已删除目标节点 id → 删除发生的操作序号（"第 N 项"）：delete 引用已删
    // 子树内节点时记为跳过（子树已随前者一并删除），其余操作引用即编译失败
    const deleted = new Map<string, string>();
    // 批内已移动的节点 id：同一节点在批内移动两次会让后一条 move 命令定格的
    // oldParent/oldIndex 失真（undo 回到错误位置），move 后再删除会让 delete 命令
    // 的定格父级失真——编译期即拒绝，请拆分为多次 run
    const moved = new Set<string>();
    const commands: HistoryCommand[] = [];
    const created: Text[] = [];
    // 逐步执行反馈链：宿主可直接展示，便于定位"编辑看不到效果"类问题
    const steps: AIEditStep[] = [];
    // 最后落点（新建/移动）：run 据此居中视口
    let focus: Text | null = null;
    // 指定激活节点（render 整树替换激活新根）；null 时沿用"最后新建节点"规则
    let activate: Text | null = null;
    // history 操作读取的历史描述：run 并入 answer
    let historyText: string | null = null;
    let selectionText: string | null = null;
    const targetOf = (node: Text): AIEditStep["target"] => ({
      id: node.id!,
      text: node.text,
    });

    const byId = (id: string): Text | null =>
      session.get(id) ?? treeIndex.get(id) ?? null;
    // 目标解析（target 缺省锚点节点）。target 四种形态：
    // 1. 节点 id（最稳，含批内新建）；2. 路径 "A/B/C"（同名消歧首选）；
    // 3. "文本[n]"（第 n 个同名节点，先序 1 起）；4. 纯文本（全局唯一时直接命中，
    //    多个同名即抛消歧错误，列出各节点路径供模型改用路径/序号）
    const ensureTarget = (
      target: string | undefined,
      no: string,
      allowDeleted = false,
    ): Text => {
      const raw = target?.trim();
      let node: Text | null;
      if (!raw) {
        node = byId(fallbackId);
      } else if (byId(raw)) {
        node = byId(raw);
      } else if (raw.includes("/")) {
        node = resolveTargetByPath(root, raw);
      } else {
        // 纯文本 / "文本[n]"：全局候选内匹配，多同名未给序号即抛消歧错误
        const cands = collectTargetCandidates(root, session.values());
        const { text, nth } = parseTargetSegment(raw);
        const hits = cands.filter((n) => n.text === text);
        if (hits.length > 1 && !/\[\d+\]$/.test(raw)) {
          const paths = hits.map((n) => nodePath(n));
          throw new Error(
            `目标「${text}」匹配到 ${paths.length} 个节点：${paths.join("、")}；请改用路径（如 "${paths[0]}"）或序号（如 "${text}[2]"）定位${no}`,
          );
        }
        node = hits[nth - 1] ?? null;
        if (!node && hits.length) {
          const paths = hits.map((n) => nodePath(n));
          throw new Error(
            `目标「${text}」同名节点共 ${paths.length} 个：${paths.join("、")}；序号 [${nth}] 超出范围${no}`,
          );
        }
      }
      if (!node) {
        if (raw && !raw.includes("/")) {
          const near = collectTargetCandidates(root, session.values())
            .filter((n) => n.text.includes(parseTargetSegment(raw).text))
            .slice(0, 5)
            .map((n) => nodePath(n));
          throw new Error(
            `无法定位 AI 操作目标节点: "${raw}"${no}${near.length ? `；相近节点：${near.join("、")}` : ""}`,
          );
        }
        throw new Error(
          raw
            ? `无法定位 AI 操作目标节点: "${raw}"${no}`
            : `无法定位锚点节点${no}`,
        );
      }
      // 目标在批内已移除子树内（含子树后代）：delete 连同整个子树删除、render
      // 整树替换——引用这些节点的操作在 redo 时已无从落地，delete 允许放行
      //（由调用方记为跳过），其余操作编译期即拒绝并说明移除来源
      for (let p: Text | null = node; p; p = p.parent as Text | null) {
        const by = deleted.get(p.id!);
        if (by && !allowDeleted)
          throw new Error(
            `AI 操作目标已在${by}被移除: "${raw ?? "锚点节点"}"${no}（delete 连同子树删除、render 整树替换，后续操作请引用现存节点）`,
          );
      }
      return node;
    };
    const exists = (id: string) => byId(id) !== null;
    const adoptIds = (data: MindMapNode): MindMapNode => ({
      ...data,
      ...(data.id && !exists(data.id) ? { id: data.id } : {}),
      children: (data.children ?? []).map((c) => adoptIds(c)),
    });
    const registerSubtree = (node: Text) => {
      session.set(node.id!, node);
      node.children.forEach((c) => registerSubtree(c as Text));
    };

    for (const [i, op] of ops.entries()) {
      const no = `（第 ${i + 1} 项）`;
      if (op.op === "answer" || op.op === "undo" || op.op === "redo") continue;
      if (op.op === "history") {
        historyText = this.readHistoryReport();
        steps.push({ op, label: "读取历史记录", status: "applied" });
        continue;
      }
      if (op.op === "selection") {
        selectionText = this.readSelectionReport();
        steps.push({ op, label: "读取选中节点", status: "applied" });
        continue;
      }
      // 全局视觉类操作（collapse/layout/edge）不在编译期改动状态，由 apply 在
      // 结构事务落定后经 runPostOps 统一执行
      if (op.op === "collapse" || op.op === "layout" || op.op === "edge") continue;
      if (op.op === "add") {
        const parent = ensureTarget(op.target, no);
        // 折叠态在整批验证和第一次提交时再改变，不在编译阶段修改真实节点。
        markExpand(parent);
        const index = Math.max(
          0,
          Math.min(op.index ?? parent.children.length, parent.children.length),
        );
        // 子树插入编排走模型原语 buildSubtreeInsert（与剪贴板粘贴共用同一份：
        // 渲染子树 → 收集内连线 → 建父子连线），AI 侧只做批内登记
        const inserts = op.nodes.map((data, i) => {
          const ins = model.buildSubtreeInsert(parent, adoptIds(data), index + i);
          pendingEdges.push(ins.edge, ...ins.inner);
          registerSubtree(ins.node);
          created.push(ins.node);
          return ins;
        });
        // 复用 paste 命令形状（kind: mindmap.paste）：多插入点 + 内嵌子树 +
        // 连线按 id 引用，编解码器无需感知 AI 来源
        commands.push(makePasteCommand({ app, model, bindNode }, inserts));
        steps.push({
          op,
          label: `在「${parent.text}」下添加 ${op.nodes.length} 个节点`,
          status: "applied",
          target: targetOf(parent),
        });
        focus = inserts[inserts.length - 1].node;
        continue;
      }

      if (op.op === "move") {
        const node = ensureTarget(op.target, no);
        if (node === model.root) throw new Error(`AI 不能移动根节点${no}`);
        if (moved.has(node.id!))
          throw new Error(
            `节点「${node.text}」在本批内已被移动，同批内不能再次移动同一节点${no}（请拆分为多次执行）`,
          );
        const newParent = op.parent ? ensureTarget(op.parent, no) : root;
        // 不能移动到自身子树内（会成环）
        const subtree = new Set<object>();
        const collect = (n: object) => {
          subtree.add(n);
          (n as Text).children.forEach(collect);
        };
        collect(node);
        if (subtree.has(newParent))
          throw new Error(
            `不能把「${node.text}」移动到它自己的子树内（「${nodePath(newParent)}」）${no}`,
          );
        const oldParent = node.parent as Text;
        const oldIndex = oldParent.children.indexOf(node);
        const newIndex = Math.max(
          0,
          Math.min(
            op.index ?? newParent.children.length,
            newParent.children.length,
          ),
        );
        if (oldParent === newParent && newIndex === oldIndex) {
          steps.push({
            op,
            label: `「${node.text}」位置未变化，已跳过`,
            status: "skipped",
            target: targetOf(node),
          });
          continue;
        }
        // 复用拖拽 move 命令形状（kind: mindmap.move）：换父换线 + 级数样式重设，
        // 连线按 id 引用；批内新建节点的连线在 pendingEdges 中
        const oldEdge =
          model.edges.find((e) => e.fromNode === oldParent && e.toNode === node) ??
          pendingEdges.find((e) => e.fromNode === oldParent && e.toNode === node)!;
        const newEdge =
          oldParent === newParent ? oldEdge : model.createEdge(newParent, node);
        const oldStyle = model.styleOf(node)!;
        const newStyle = {
          ...model.levelStyle(model.depthOf(newParent) + 1),
          ...model.customStyleOf(node),
        };
        if (newParent !== oldParent) markExpand(newParent);
        commands.push(
          makeMoveCommand({ app, model, bindNode }, [
            {
              node,
              oldParent,
              oldIndex,
              newParent,
              newIndex,
              oldStyle,
              newStyle,
              oldEdge,
              newEdge,
            },
          ]),
        );
        steps.push({
          op,
          label:
            oldParent === newParent
              ? `将「${node.text}」移动到第 ${newIndex + 1} 位`
              : `将「${node.text}」移动到「${newParent.text}」下`,
          status: "applied",
          target: targetOf(node),
        });
        moved.add(node.id!);
        focus = node;
        continue;
      }

      if (op.op === "edit") {
        const node = ensureTarget(op.target, no);
        const before = node.text;
        const after = op.text;
        if (before === after) {
          // 无实际变化：记为跳过（提示改名落点，便于发现同名误匹配）
          steps.push({
            op,
            label: `「${node.text}」文本未变化，已跳过`,
            status: "skipped",
            target: targetOf(node),
          });
          continue;
        }
        // 复用文本命令形状（kind: mindmap.text）
        commands.push(makeTextCommand(node, before, after));
        steps.push({
          op,
          label: `将「${before}」改为「${after}」`,
          status: "applied",
          target: targetOf(node),
        });
        continue;
      }

      // style：节点外观补丁。补丁与节点当前自定义样式（无自定义时为实际生效样式）
      // 合并后整体登记为自定义样式——避免后续 move 换级数时被级数默认样式覆盖。
      // 前后双侧样式快照定格进命令（kind: mindmap.style），undo 整体还原
      if (op.op === "style") {
        const node = ensureTarget(op.target, no);
        const effective = model.styleOf(node);
        const custom = model.customStyleOf(node);
        if (!effective) throw new Error(`无法读取「${node.text}」的当前样式${no}`);
        const merged = { ...effective, ...custom, ...op.style } as Style;
        commands.push(
          makeStyleCommand({ app, model, bindNode }, {
            node,
            before: { effective, ...(custom ? { custom } : {}) },
            after: { effective: merged, custom: merged },
          }),
        );
        steps.push({
          op,
          label: `更新「${node.text}」样式（${Object.keys(op.style).join("、")}）`,
          status: "applied",
          target: targetOf(node),
        });
        continue;
      }

      // render：整树替换。旧树节点全部登记进 deleted（后续操作引用旧 id 时，
      // delete 记为跳过、其余操作编译失败并指向新树）；新树沿用 AI 给出的 id
      //（批内去重，后续操作可引用），经 renderNode 重建节点、collectEdges 重建连线，
      // redo/undo 以对象引用整体换入换出场景；序列化见 toJSON（mindmap.render）
      if (op.op === "render") {
        const data = normalizeRenderTree(op.tree, no);
        const markGone = (n: Text) => {
          deleted.set(n.id!, no);
          n.children.forEach((c) => markGone(c as Text));
        };
        markGone(root);
        // 批内去重：与既有 id（含前序操作新建节点）冲突或重复出现的 id 剥除，
        // 运行时自动生成新 id，避免会话注册表被同 id 覆盖产生歧义
        const seenIds = new Set<string>();
        const adopt = (node: MindMapNode): MindMapNode => ({
          ...node,
          id:
            typeof node.id === "string" &&
            node.id &&
            !seenIds.has(node.id) &&
            !session.has(node.id)
              ? (seenIds.add(node.id), node.id)
              : undefined,
          children: node.children.map(adopt),
        });
        const newRoot = model.renderNode(adopt(data), 0);
        const newEdges: MindEdge[] = [];
        model.collectEdges(newRoot, newEdges);
        const oldEdges = [...model.edges];
        registerSubtree(newRoot);
        const bindAll = (n: Text) => {
          created.push(n);
          n.children.forEach((c) => bindAll(c as Text));
        };
        bindAll(newRoot);
        let nodeCount = 0;
        const count = (n: Text) => {
          nodeCount++;
          n.children.forEach((c) => count(c as Text));
        };
        count(newRoot);
        commands.push(
          makeRenderCommand(
            { app, model, bindNode },
            { root, edges: oldEdges },
            { root: newRoot, edges: newEdges },
          ),
        );
        steps.push({
          op,
          label: `用新数据重渲染整棵导图（${nodeCount} 个节点）`,
          status: "applied",
          target: targetOf(newRoot),
        });
        activate = newRoot;
        focus = newRoot;
        continue;
      }

      // delete：目标子树快照 + 端点在子树内的连线清理（含批内新建的 pending 连线），
      // 复用 delete 命令形状（kind: mindmap.delete）
      const node = ensureTarget(op.target, no, true);
      // 目标已随前序操作移除（重复删除同一节点 / 删除已删子树的后代 / render
      // 整树替换后引用旧节点）：目标早已不在树上，记为跳过，不再编译出空转命令
      let deletedIn: string | null = null;
      for (let p: Text | null = node; p; p = p.parent as Text | null) {
        const by = deleted.get(p.id!);
        if (by) {
          deletedIn = by;
          break;
        }
      }
      if (deletedIn) {
        steps.push({
          op,
          label: `「${node.text}」已在${deletedIn}被移除，本条跳过`,
          status: "skipped",
          target: targetOf(node),
        });
        continue;
      }
      if (node === model.root) throw new Error("AI 不能删除根节点");
      if (moved.has(node.id!))
        throw new Error(
          `节点「${node.text}」在本批内已被移动，同批内不能移动后再删除同一节点${no}（请拆分为多次执行）`,
        );
      const parent = node.parent as Text;
      const index = parent.children.indexOf(node);
      // 编译期子树仅用于反馈文案（"及其 N 个子节点"）；死连线在 redo 时按当时
      // 树状态计算——编译期树未变（批内前序 move 尚未执行），此刻收集会把
      // "即将被移出子树的节点"也计入（先 move x 的子节点 b 再 delete x 时，
      // b 子树自身的 b→c 连线会被误判为死连线，redo 时被错误删除且不再恢复，
      // 表现为连线消失、刷新后才回来）。redo 时子树已是移动后的真实结构，
      // 且前序操作的连线（pendingEdges）均已入模型连线表，据此计算即为准确死集
      const subtree = new Set<object>();
      const collect = (n: object) => {
        subtree.add(n);
        (n as Text).children.forEach(collect);
      };
      collect(node);
      // 死连线由工厂在 redo 首帧按当时树状态定格（编译期树未变，批内前序 move
      // 尚未执行，届时收集才准确；届时批内连线均已入模型连线表）
      commands.push(
        makeDeleteCommand({ app, model, bindNode }, [{ node, parent, index }]),
      );
      steps.push({
        op,
        label:
          `删除「${node.text}」${subtree.size > 1 ? `及其 ${subtree.size - 1} 个子节点` : ""}`.trim(),
        status: "applied",
        target: targetOf(node),
      });
      deleted.set(node.id!, no);
    }

    return { commands, created, steps, focus, activate, historyText, selectionText, expandLater };
  }

  // 读取历史：把撤销/重做双栈的序列化命令转为可读描述（history 操作的返回内容）。
  // 撤销栈按"最近在前"排列，重做栈按重放次序排列；历史栈不可序列化（含三方
  // 闭包命令）时提示不可读
  private readHistoryReport(): string {
    const snap = this.deps.history.exportJSON?.();
    if (!snap) return "历史记录暂不可读（包含无法序列化的命令）";
    const describe = (list: readonly SerializedCommand[]) =>
      list
        .map((s, i) => `${i + 1}. ${describeHistoryCommand(s, this.deps.model)}`)
        .join("\n");
    // 导出按栈底→栈顶排列：撤销栈反转后最近变更在前，重做栈保持重放次序
    const undoDesc = describe([...snap.undo].reverse());
    const redoDesc = describe(snap.redo);
    return [
      undoDesc
        ? `可撤销 ${snap.undo.length} 条（最近在前）：\n${undoDesc}`
        : "没有可撤销的变更",
      redoDesc
        ? `可重做 ${snap.redo.length} 条（按重放次序）：\n${redoDesc}`
        : "没有可重做的变更",
    ].join("\n");
  }

  // 读取选中节点：多选列表（先序路径 + id）或激活锚点说明（selection 操作的返回内容）
  private readSelectionReport(): string {
    const items = this.deps.sel.items;
    if (items.length) {
      return `当前选中 ${items.length} 个节点：\n${items
        .map((n, i) => `${i + 1}. ${nodePath(n)}（id: ${n.id}）`)
        .join("\n")}`;
    }
    const active = this.deps.activation.active;
    return active
      ? `当前没有多选节点；激活（锚点）节点为「${nodePath(active)}」（id: ${active.id}）`
      : "当前没有选中节点";
  }

  // 全局视觉类操作（layout/edge/collapse）：结构事务落定后执行（编译期不改动状态）。
  // layout/edge 走门面入口（历史记录/重布局/宿主通知统一收口）；collapse 批内合并
  // 为一次重布局，与手动开关同语义不入撤销栈。单条失败记为 skipped，不影响其余操作
  private async runPostOps(
    ops: AIMindMapOp[],
    steps: AIEditStep[],
    anchorId: string,
  ): Promise<void> {
    const { model } = this.deps;
    const post = ops.filter(
      (o) => o.op === "layout" || o.op === "edge" || o.op === "collapse",
    );
    if (!post.length) return;
    // 目标解析（与编译期 ensureTarget 同语义，在事务落定后的真实树上执行）：
    // id → 路径 → 文本/序号
    const resolve = (raw: string | undefined): Text | null => {
      if (!raw) return model.nodeById(anchorId);
      const index = model.indexById();
      const byId = index.get(raw);
      if (byId) return byId;
      const root = model.root!;
      if (raw.includes("/")) return resolveTargetByPath(root, raw);
      const { text, nth } = parseTargetSegment(raw);
      const hits = collectTargetCandidates(root).filter((n) => n.text === text);
      return hits[nth - 1] ?? null;
    };
    let collapsed = 0;
    for (const op of post) {
      try {
        if (op.op === "layout") {
          if (!this.deps.setLayout) throw new Error("当前场景不支持布局方向切换");
          await this.deps.setLayout(op.direction);
          steps.push({ op, label: `布局方向切换为 ${op.direction}`, status: "applied" });
        } else if (op.op === "edge") {
          if (!this.deps.setEdgeStyle) throw new Error("当前场景不支持连线样式切换");
          this.deps.setEdgeStyle(op.shape);
          steps.push({ op, label: `连线样式切换为 ${op.shape}`, status: "applied" });
        } else {
          const node = resolve(op.target);
          if (!node) {
            throw new Error(`无法定位折叠目标节点: "${op.target ?? "锚点节点"}"`);
          }
          if (op.collapsed) node.collapsed = true;
          else model.expand(node);
          collapsed++;
          steps.push({
            op,
            label: `${op.collapsed ? "折叠" : "展开"}「${node.text}」`,
            status: "applied",
            target: { id: node.id!, text: node.text },
          });
        }
      } catch (error) {
        steps.push({
          op,
          label: `操作未生效：${error instanceof Error ? error.message : String(error)}`,
          status: "skipped",
        });
      }
    }
    if (collapsed) {
      await this.deps.onRelayout();
      this.deps.emitChange("collapse");
    }
  }
}

// AI 编辑插件：install 时向能力注册表提供 mindmap.ai 能力（控制器由场景门面
// 装配并注入依赖），destroy 场景卸载插件时能力随注册表撤销/恢复
export class AIEditingPlugin implements Plugin {
  constructor(private controller: AIEditingController) {}

  install(app: App) {
    app.provide(AI_EDITING_CAPABILITY, this.controller, {
      version: "1.0.0",
      provider: "silkio-mindmap/ai",
    });
  }
}
