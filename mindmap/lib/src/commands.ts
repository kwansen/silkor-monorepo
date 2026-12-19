import type { App, HistoryCommand, Node, Text } from "@silkor/core";
import { invariant } from "./invariants";
import type { MindEdge } from "./Edge";
import type { MindTree } from "./model";
import type { Style } from "./types";
import type {
  AddPayload,
  DeletePayload,
  MindmapSerialized,
  MovePayload,
  PastePayload,
  RenderPayload,
  StylePayload,
  TextPayload,
} from "./history-payloads";

// 思维导图历史命令工厂：add/paste/delete/move/text/render 六类命令的 redo/undo/toJSON
// 统一在此构造，operations / ai / drag / history-codec 各生产方共用同一形状，避免命令
// 闭包多处手写漂移。
// 结构纪律（单一出处，生产方不得绕开）：
// - 连线表与场景的同步一律经 model 的 mountEdges/unmountEdges/replaceEdges 原语，
//   命令闭包不再手工双写 model.edges 与 app.add/remove；
// - redo/undo 中挂载的节点一律经 deps.bindNode 登记点击激活（编解码器重建的节点
//   无其它绑定入口，漏登记即无法点击激活）；
// - toJSON 载荷形状由 history-payloads.ts 编译期锁定（MindmapSerialized）。
// - 上述纪律经 invariants.ts 断言兜底：redo/undo 的挂载/摘除对称、节点当前父级与
//   命令定格一致、连线表成员合法——违例即抛错，不再静默腐蚀历史重放。
// 编解码器重建命令时以原始载荷覆写 toJSON（透传保持"导入后再导出"数据稳定，
// 见 history-codec.ts 各 decode* 注释）。

export interface CommandDeps {
  app: Pick<App, "add" | "remove">;
  model: Pick<
    MindTree,
    | "root"
    | "edges"
    | "levelStyles"
    | "serializeForHistory"
    | "applyNodeStyle"
    | "registerCustomStyle"
    | "clearCustomStyle"
    | "mountEdges"
    | "unmountEdges"
    | "replaceEdges"
  >;
  // 挂载节点登记点击激活（幂等）：手动路径由门面注入 editor.bind 的去重包装；
  // 编解码器路径必传——重建节点不经 app.add 包装，漏登记即无法点击激活。
  // 缺省（如测试桩）时挂载不登记
  bindNode?: (node: Text) => void;
}

// 新增单节点命令（kind: mindmap.add）：Tab/Enter 新建、外部文本新建共用。
// redo/undo 对称地挂载/摘除子节点与父子连线（结构重放走静默原语，不产生中间事件）
export function makeAddCommand(
  deps: CommandDeps,
  ins: { parent: Text; node: Text; index: number; edge: MindEdge },
): HistoryCommand {
  return {
    type: "add",
    redo: () => {
      invariant(
        !ins.parent.children.includes(ins.node),
        "add.redo: 节点已挂在父级下（重复执行 redo 或结构被绕开命令改动）",
      );
      ins.parent.attachChild(ins.node, ins.index);
      deps.model.mountEdges([ins.edge]);
      deps.bindNode?.(ins.node);
    },
    undo: () => {
      invariant(
        ins.parent.children.includes(ins.node),
        "add.undo: 节点不在父级下（重复执行 undo 或结构被绕开命令改动）",
      );
      ins.parent.detachChild(ins.node);
      deps.model.unmountEdges([ins.edge]);
    },
    // 序列化载荷：node 定格完整子树数据（含生效样式与 id），父级与连线按 id 引用
    toJSON: (): MindmapSerialized => ({
      kind: "mindmap.add",
      payload: {
        parentId: ins.parent.id,
        index: ins.index,
        edgeId: ins.edge.id,
        node: deps.model.serializeForHistory(ins.node),
      } satisfies AddPayload,
    }),
  };
}

// 批量新增命令（kind: mindmap.paste）：粘贴与 AI add 共用。多插入点 + 内嵌子树连线，
// redo 顺序挂载、undo 逆序摘除（前序摘除不影响后序兄弟索引）
export interface PasteInsert {
  parent: Text;
  node: Text;
  edge: MindEdge;
  inner: MindEdge[];
  index: number;
}

export function makePasteCommand(
  deps: CommandDeps,
  inserts: PasteInsert[],
): HistoryCommand {
  return {
    type: "add",
    redo: () => {
      const done: PasteInsert[] = [];
      let current: PasteInsert | null = null;
      try {
        for (const ins of inserts) {
          current = ins;
          const { parent, node, edge, inner, index } = ins;
          invariant(
            !parent.children.includes(node) && node.parent === null,
            "paste.redo: 节点已挂在父级下（重复执行 redo 或结构被绕开命令改动）",
          );
          parent.attachChild(node, index);
          deps.model.mountEdges([edge, ...inner]);
          done.push(ins);
          deps.bindNode?.(node);
          current = null;
        }
      } catch (error) {
        let rollbackError: unknown;
        const rollback = current ? [...done, current] : done;
        for (let i = rollback.length - 1; i >= 0; i--) {
          const { parent, node, edge, inner } = rollback[i]!;
          try {
            if (node.parent === null || node.parent === parent) {
              if (node.parent === parent) parent.detachChild(node);
              const dead = [edge, ...inner].filter((e) => deps.model.edges.includes(e));
              if (dead.length) deps.model.unmountEdges(dead);
            }
          } catch (cause) { rollbackError ??= cause; }
        }
        if (rollbackError) throw new Error(`paste.redo 恢复失败: ${String(error)}; ${String(rollbackError)}`);
        throw error;
      }
    },
    undo: () => {
      const detached: PasteInsert[] = [];
      let current: PasteInsert | null = null;
      let rolledBack = false;
      try {
        for (let i = inserts.length - 1; i >= 0; i--) {
          current = inserts[i]!;
          const { parent, node, edge, inner } = current;
          invariant(
            parent.children.includes(node),
            "paste.undo: 节点不在父级下（重复执行 undo 或结构被绕开命令改动）",
          );
          parent.detachChild(node);
          detached.push(current);
          try { deps.model.unmountEdges([edge, ...inner]); }
          catch (cause) { rolledBack = true; throw cause; }
          current = null;
        }
      } catch (error) {
        let rollbackError: unknown;
        const rollback = current ? [...detached, current] : detached;
        for (let i = rollback.length - 1; i >= 0; i--) {
          const { parent, node, edge, inner } = rollback[i]!;
          try {
            if (node.parent !== null && node.parent !== parent) continue;
            // 回滚按命令定格 index 正序重挂（等价 redo 顺序），不能用 inserts 数组位次
            if (node.parent === null) parent.attachChild(node, rollback[i]!.index);
            const missing = [edge, ...inner].filter((e) => !deps.model.edges.includes(e));
            if (missing.length) deps.model.mountEdges(missing);
          } catch (cause) { rollbackError ??= cause; }
        }
        if (rollbackError || rolledBack) throw new Error(`paste.undo 恢复失败: ${String(error)}; ${String(rollbackError ?? "已回退模型，请检查场景层")}`);
        throw error;
      }
    },
    // 序列化载荷：插入子树内嵌数据（含生效样式与 id），连线按 id 引用；
    // innerEdgeIds 顺序与 collectEdges 深度先序一致，编解码器按同序重建连线
    toJSON: (): MindmapSerialized => ({
      kind: "mindmap.paste",
      payload: {
        inserts: inserts.map(({ parent, node, edge, inner, index }) => ({
          parentId: parent.id,
          index,
          node: deps.model.serializeForHistory(node),
          edgeId: edge.id,
          innerEdgeIds: inner.map((e) => e.id),
        })),
      } satisfies PastePayload,
    }),
  };
}

// 删除命令（kind: mindmap.delete）：手动删除、AI delete、编解码器共用。
// 摘除各目标子树并清理端点在子树内的连线。dead 缺省时在 redo 首帧按当时树状态
// 定格死连线（AI 批内编译：编译期树未变，前序 move 尚未执行，届时收集会把
// "即将被移出子树的节点"的连线误判为死连线）；显式传入时沿用不重算——
// 手动删除编译期树未变两序等价；编解码器按载荷 id 解析的连线对象须跨 redo/undo
// 共用同一实例。exec 先于任何 toJSON 调用，惰性定格不影响载荷完整性
export interface DeleteCapture {
  node: Text;
  parent: Text;
  index: number;
}

export function makeDeleteCommand(
  deps: CommandDeps,
  captures: DeleteCapture[],
  dead?: MindEdge[],
): HistoryCommand {
  let deadEdges: MindEdge[] | null = dead ?? null;
  const computeDead = () => {
    const subtree = new Set<Node>();
    const collect = (n: Node) => {
      subtree.add(n);
      n.children.forEach(collect);
    };
    captures.forEach(({ node }) => collect(node));
    return deps.model.edges.filter(
      (e) => subtree.has(e.fromNode) || subtree.has(e.toNode),
    );
  };
  return {
    type: "delete",
    redo: () => {
      const dead = deadEdges ?? computeDead();
      const deadVisible = dead.map((e) => e.visible);
      for (const { node, parent, index } of captures) {
        invariant(
          (node.parent as Text | null) === parent,
          "delete.redo: 节点当前父级与命令定格父级不一致（同批内移动后再删除等时序破坏）",
        );
        invariant(parent.children[index] === node, "delete.redo: 节点位置与命令定格不一致");
      }
      const detached: DeleteCapture[] = [];
      try {
        for (const capture of captures) {
          capture.parent.remove(capture.node);
          detached.push(capture);
        }
        if (dead.length) deps.model.unmountEdges(dead);
        deadEdges = dead;
      } catch (error) {
        for (let i = detached.length - 1; i >= 0; i--) {
          const { node, parent, index } = detached[i]!;
          if (!parent.children.includes(node)) parent.attachChild(node, index);
        }
        const restore = dead.filter((e) => !deps.model.edges.includes(e));
        if (restore.length && restore.length === dead.length) {
          try { deps.model.mountEdges(restore); } catch { /* report original failure */ }
        }
        throw error;
      }
    },
    undo: () => {
      const dead = deadEdges ?? [];
      const attached: DeleteCapture[] = [];
      try {
        for (let i = captures.length - 1; i >= 0; i--) {
          const capture = captures[i]!;
          const { node, parent, index } = capture;
          invariant(
            !parent.children.includes(node) && node.parent === null,
            "delete.undo: 节点仍在父级下（重复执行 undo 或结构被绕开命令改动）",
          );
          parent.attachChild(node, index);
          attached.push(capture);
        }
        if (dead.length) deps.model.mountEdges(dead);
      } catch (error) {
        for (const { node, parent } of attached) {
          if (parent.children.includes(node)) parent.detachChild(node);
        }
        const present = dead.filter((e) => deps.model.edges.includes(e));
        if (present.length) {
          try { deps.model.unmountEdges(present); } catch { /* report original failure */ }
        }
        throw error;
      }
      captures.forEach(({ node }) => deps.bindNode?.(node));
    },
    // 序列化载荷：被删节点脱离树，内嵌完整子树数据；待清理连线按端点 id 引用
    toJSON: (): MindmapSerialized => ({
      kind: "mindmap.delete",
      payload: {
        captures: captures.map(({ node, parent, index }) => ({
          parentId: parent.id,
          index,
          node: deps.model.serializeForHistory(node),
        })),
        dead: (deadEdges ?? []).map((e) => ({
          id: e.id,
          fromId: e.fromNode.id,
          toId: e.toNode.id,
        })),
      } satisfies DeletePayload,
    }),
  };
}

// 移动命令（kind: mindmap.move）：手动拖拽、AI move、编解码器共用。换父/同父排序
// + 连线换接 + 级数样式重设。多选目标合并为一条命令，undo 逆序回退；redo 中样式
// 应用仅在有级数配置时生效，undo 无条件还原 oldStyle（三条路径的原行为一致）
export interface MoveEntry {
  node: Text;
  oldParent: Text;
  oldIndex: number;
  newParent: Text;
  newIndex: number;
  oldStyle: Style;
  newStyle: Style;
  oldEdge: MindEdge;
  newEdge: MindEdge;
}

export function makeMoveCommand(
  deps: CommandDeps,
  moves: MoveEntry[],
): HistoryCommand {
  // 把 move 视为“树边 + 父指针 + 级数样式”的原子单元；任何失败都尝试把已完成的
  // 单元按命令方向整体退回（树边与边表一起退），先回树再退边，避免留下半挂状态。
  const changeParent = (
    node: Text,
    from: Text,
    to: Text,
    fromIndex: number,
    toIndex: number,
    fromEdge: MindEdge,
    toEdge: MindEdge,
    model: CommandDeps["model"],
  ): void => {
    if ((node.parent as unknown) !== from)
      throw new Error("move: 节点当前父级与命令期望父级不一致");
    from.remove(node);
    const hasFrom = () => model.edges.includes(fromEdge);
    const hasTo = () => model.edges.includes(toEdge);
    try {
      to.attachChild(node, toIndex);
      if (fromEdge !== toEdge) {
        if (hasFrom() && !hasTo()) {
          model.unmountEdges([fromEdge]);
          model.mountEdges([toEdge]);
        } else if (hasFrom() && hasTo()) {
          throw new Error("move: 新旧连线同时存在于连线表");
        } else if (!hasFrom() && !hasTo()) {
          throw new Error("move: 新旧连线均不在连线表");
        }
        // 只有目标边在表中（已经完成换边）时继续；否则上面的分支已抛错。
      }
    } catch (error) {
      // 补偿目标：父级回到 from 的精确位置、旧边在表、新边不在表。
      let compensation: unknown;
      try {
        if ((node.parent as unknown) === to) to.remove(node);
        if ((node.parent as unknown) !== from) from.attachChild(node, fromIndex);
        if (fromEdge !== toEdge) {
          if (hasTo() && !hasFrom()) model.unmountEdges([toEdge]);
          if (!hasFrom() && !hasTo()) model.mountEdges([fromEdge]);
          else if (hasFrom() && hasTo()) model.unmountEdges([toEdge]);
        }
      } catch (cause) { compensation = cause; }
      if (compensation) throw new Error(`move: ${String(error)}; ${String(compensation)}`);
      throw error;
    }
  };
  const applyMove = (entry: MoveEntry, direction: "redo" | "undo"): void => {
    const redo = direction === "redo";
    const from = redo ? entry.oldParent : entry.newParent;
    const to = redo ? entry.newParent : entry.oldParent;
    const fromIndex = redo ? entry.oldIndex : entry.newIndex;
    const toIndex = redo ? entry.newIndex : entry.oldIndex;
    const fromEdge = redo ? entry.oldEdge : entry.newEdge;
    const toEdge = redo ? entry.newEdge : entry.oldEdge;
    const wantedStyle = redo ? entry.newStyle : entry.oldStyle;
    if ((entry.node.parent as unknown) !== from)
      throw new Error(`move.${direction}: 节点当前父级与命令定格父级不一致`);
    changeParent(entry.node, from, to, fromIndex, toIndex, fromEdge, toEdge, deps.model);
    try {
      if (direction === "undo" || deps.model.levelStyles.length)
        deps.model.applyNodeStyle(entry.node, wantedStyle);
    } catch (error) {
      // 样式失败同样要把这一步的父级/边退回，不能让外层把它留成“已成功项”之外。
      try {
        changeParent(entry.node, to, from, toIndex, fromIndex, toEdge, fromEdge, deps.model);
        deps.model.applyNodeStyle(entry.node, redo ? entry.oldStyle : entry.newStyle);
      } catch (cause) {
        throw new Error(`move.${direction} 样式恢复失败: ${String(error)}; ${String(cause)}`);
      }
      throw error;
    }
  };
  const validate = (items: readonly MoveEntry[], direction: "redo" | "undo") => {
    const fromExpected = direction === "redo" ? (m: MoveEntry) => m.oldParent : (m: MoveEntry) => m.newParent;
    const target = direction === "redo" ? (m: MoveEntry) => m.newParent : (m: MoveEntry) => m.oldParent;
    for (const m of items) {
      const from = fromExpected(m);
      invariant((m.node.parent as Text | null) === from,
        `move.${direction}: 节点当前父级与命令定格父级不一致`);
      // 移动后不能落入自身子树：沿当前目标父级上溯（包含目标父本身）。
      let ancestor: Text | null = target(m);
      while (ancestor && ancestor !== m.node) ancestor = ancestor.parent as Text | null;
      invariant(ancestor === null, `move.${direction}: 目标父级在当前子树内`);
    }
  };
  const run = (direction: "redo" | "undo"): void => {
    validate(moves, direction);
    const ordered = direction === "redo" ? moves : [...moves].reverse();
    const done: MoveEntry[] = [];
    try {
      for (const m of ordered) { applyMove(m, direction); done.push(m); }
    } catch (error) {
      // 顺序回退已成功项；失败项自身由 changeParent/applyMove 保证回退到执行前状态。
      let rollbackError: unknown;
      for (let i = done.length - 1; i >= 0; i--) {
        const entry = done[i]!;
        try { applyMove(entry, direction === "redo" ? "undo" : "redo"); }
        catch (cause) { rollbackError ??= cause; }
      }
      if (rollbackError) throw new Error(`move.${direction} 恢复失败: ${String(error)}; ${String(rollbackError)}`);
      throw error;
    }
  };
  return {
    type: "move",
    redo: () => run("redo"),
    undo: () => run("undo"),
    // 序列化载荷：节点/父级/连线全部按 id 引用（连线经会话注册表按 id 去重）
    toJSON: (): MindmapSerialized => ({
      kind: "mindmap.move",
      payload: {
        moves: moves.map((m) => ({
          nodeId: m.node.id,
          oldParentId: m.oldParent.id,
          oldIndex: m.oldIndex,
          newParentId: m.newParent.id,
          newIndex: m.newIndex,
          oldStyle: m.oldStyle,
          newStyle: m.newStyle,
          oldEdgeId: m.oldEdge.id,
          newEdgeId: m.newEdge.id,
        })),
      } satisfies MovePayload,
    }),
  };
}

// 节点样式命令（kind: mindmap.style）：AI style 操作、编解码器共用。
// 前后双侧定格"实际生效样式 + 自定义样式"，redo/undo 整体换入换出样式缓存
export interface StyleSide {
  effective: Style;
  custom?: Style;
}

export interface StyleEntry {
  node: Text;
  before: StyleSide;
  after: StyleSide;
}

export function makeStyleCommand(
  deps: CommandDeps,
  entry: StyleEntry,
): HistoryCommand {
  const apply = (side: StyleSide) => {
    deps.model.applyNodeStyle(entry.node, side.effective);
    if (side.custom) deps.model.registerCustomStyle(entry.node, side.custom);
    else deps.model.clearCustomStyle(entry.node);
  };
  return {
    type: "text",
    redo: () => apply(entry.after),
    undo: () => apply(entry.before),
    toJSON: (): MindmapSerialized => ({
      kind: "mindmap.style",
      payload: {
        nodeId: entry.node.id,
        before: { effective: entry.before.effective, custom: entry.before.custom ?? null },
        after: { effective: entry.after.effective, custom: entry.after.custom ?? null },
      } satisfies StylePayload,
    }),
  };
}

// 文本命令（kind: mindmap.text）：编辑提交、AI edit、编解码器共用。
// before/after 为纯文本快照，节点按 id 引用
export function makeTextCommand(
  node: Text,
  before: string,
  after: string,
): HistoryCommand {
  return {
    type: "text",
    redo: () => {
      node.text = after;
    },
    undo: () => {
      node.text = before;
    },
    toJSON: (): MindmapSerialized => ({
      kind: "mindmap.text",
      payload: { nodeId: node.id, before, after } satisfies TextPayload,
    }),
  };
}

// AI 整树替换命令（kind: mindmap.render）：AI render、编解码器共用。
// 双侧整树对象以引用整体换入换出场景并接管 model.root/edges
export interface RenderSide {
  root: Text;
  edges: MindEdge[];
}

export function makeRenderCommand(
  deps: CommandDeps,
  before: RenderSide,
  after: RenderSide,
): HistoryCommand {
  const swapIn = (side: RenderSide) => {
    const prevRoot = deps.model.root!;
    const prevEdges = [...deps.model.edges];
    const prevVisible = prevEdges.map((e) => e.visible);
    let replaced = false;
    try {
      if (side.root !== prevRoot) deps.app.remove(prevRoot);
      prevEdges.forEach((edge) => edge.visible = false);
      deps.model.replaceEdges(side.edges);
      replaced = true;
      deps.model.root = side.root;
      if (side.root !== prevRoot) deps.app.add(side.root);
      // 换入侧整树登记点击激活（bindNode 幂等去重；编解码器重建的双侧树无其它绑定入口）
      deps.bindNode?.(side.root);
    } catch (error) {
      try {
        if (replaced) deps.model.replaceEdges(prevEdges);
        prevEdges.forEach((edge, i) => edge.visible = prevVisible[i]!);
        deps.model.root = prevRoot;
        if (side.root !== prevRoot) deps.app.remove(side.root);
        deps.app.add(prevRoot);
      } catch (cause) {
        throw new Error(`render 恢复失败: ${String(error)}; ${String(cause)}`);
      }
      throw error;
    }
  };
  return {
    type: "ai",
    redo: () => swapIn(after),
    undo: () => swapIn(before),
    // 序列化载荷：双侧整树定格快照 + collectEdges 深度先序配对的连线 id
    toJSON: (): MindmapSerialized => ({
      kind: "mindmap.render",
      payload: {
        before: {
          root: deps.model.serializeForHistory(before.root),
          edgeIds: before.edges.map((e) => e.id),
        },
        after: {
          root: deps.model.serializeForHistory(after.root),
          edgeIds: after.edges.map((e) => e.id),
        },
      } satisfies RenderPayload,
    }),
  };
}
