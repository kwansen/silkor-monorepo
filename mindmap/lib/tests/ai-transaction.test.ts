import { Text } from "@silkor/core";
import type { Node } from "@silkor/core";
import { describe, expect, it, vi } from "vitest";
import { History } from "@silkor/plugin-history";
import { MindTree } from "../src/model";
import { makeMoveCommand, makePasteCommand, makeRenderCommand } from "../src/commands";
import { AIEditingController, type AIEditingDeps } from "../src/ai-controller";
import { defaultStyle, type MindMapNode } from "../src/types";
import { normalizeAIOps, normalizeRenderTree } from "../src/ai-protocol";
import type { MindEdge } from "../src/Edge";

type F = Text & { id: string | null; children: readonly F[]; parent: F | null };
const ft = (text: string, id: string, children: F[] = []): F => {
  const n = Object.create(Text.prototype) as F;
  n.id = id; n.text = text; n.visible = true; n.collapsed = false; n.fontSize = 16;
  n.fontWeight = 400; n.fill = ""; n.padding = 0; n.lineHeight = 1; n.fontFamily = "sans-serif";
  n.width = 20; n.height = 30; n.measure = () => {};
  (n as unknown as { _children: Node[]; changeSubs: Set<unknown> })._children = children;
  (n as unknown as { changeSubs: Set<unknown> }).changeSubs = new Set();
  n.parent = null;
  children.forEach((c) => (c.parent = n));
  return n;
};
const edge = (id: string, from: F, to: F): MindEdge =>
  ({ id, fromNode: from, toNode: to, visible: true, vertical: false, shape: "bezier", color: "#000", lineWidth: 1 }) as unknown as MindEdge;
const tree = (root: F, edges: MindEdge[]) => {
  const model = new MindTree({ levelStyles: [], edgeStyle: "bezier" });
  model.root = root as unknown as Text;
  model.mountEdges(edges);
  return model;
};

describe("mindmap AI 失败补偿与历史实例", () => {
  it("协议拒绝循环树、负索引和嵌套未知字段，不更改调用方输入", () => {
    const cyclic: any = { op: "add", target: "a", nodes: [{ text: "N", children: [] }] };
    cyclic.nodes[0].children.push(cyclic.nodes[0]);
    expect(() => normalizeAIOps([cyclic])).toThrow("循环");
    const input: any = { ops: [{ op: "add", target: "a", nodes: [{ text: "N", style: { fontSize: 12 }, children: [] }] }] };
    const before = JSON.stringify(input);
    expect(normalizeAIOps(input)).not.toBe(input.ops);
    expect(JSON.stringify(input)).toBe(before);
    const negative: any[] = [{ op: "edit", target: "a", text: "B" }]; negative[-1] = { op: "undo" };
    expect(() => normalizeAIOps(negative)).toThrow("索引");
    expect(() => normalizeAIOps([{ op: "edit", target: "a", text: "B", extra: 1 }])).toThrow("字段");
    expect(() => normalizeAIOps([{ op: "undo" }, { op: "add", target: "a", nodes: [{ text: "N" }] }])).toThrow("混用");
    expect(() => normalizeRenderTree({ text: "R", style: { radius: -1 }, children: [] })).toThrow("无效");
  });

  it("paste.mountEdges 中途抛错；undo 不留挂边并可重新 redo", () => {
    const a = ft("A", "a", [ft("X", "x")]);
    const x = a.children[0]!;
    const eAX = edge("ax", a, x);
    const model = tree(a, [eAX]);
    const n1 = ft("N1", "n1"); const n2 = ft("N2", "n2");
    const e1 = edge("e1", a, n1); const e2 = edge("e2", a, n2);
    const app = { children: [a, eAX] as Node[], add() {}, remove() {} };
    const originalMount = model.mountEdges.bind(model);
    let calls = 0;
    model.mountEdges = (es) => {
      if (++calls === 2) {
        originalMount([es[0]!]);
        throw new Error("mount fail");
      }
      return originalMount(es);
    };
    const one = makePasteCommand({ app, model }, [{ parent: a, node: n1, edge: e1, index: 1, inner: [] }]);
    const two = makePasteCommand({ app, model }, [{ parent: a, node: n2, edge: e2, index: 2, inner: [] }]);
    one.redo();
    expect(() => two.redo()).toThrow("mount fail");
    expect(a.children).toEqual([x, n1]);
    expect(model.edges).toEqual([eAX, e1]);
    expect(n1.parent).toBe(a);
    expect(n2.parent).toBeNull();
    model.mountEdges = originalMount;
    two.redo();
    expect(a.children).toEqual([x, n1, n2]);
    expect(model.edges).toEqual([eAX, e1, e2]);
    const originalUnmount = model.unmountEdges.bind(model);
    let unmountCalls = 0;
    model.unmountEdges = (es) => {
      if (++unmountCalls === 2) { originalUnmount(es); throw new Error("undo mount failed after detach"); }
      return originalUnmount(es);
    };
    // 用含两个插入点的命令验证撤销中途失败回滚：逆序撤销时第二个 unmount 抛错，
    // 命令应整体回滚到“仍在树上、边表完整”，第二次撤销才真正离开树与边表。
    const both = makePasteCommand({ app, model }, [
      { parent: a, node: n1, edge: e1, index: 1, inner: [] },
      { parent: a, node: n2, edge: e2, index: 2, inner: [] },
    ]);
    expect(() => both.undo()).toThrow("undo mount failed after detach");
    expect(a.children).toEqual([x, n1, n2]);
    expect(model.edges).toEqual([eAX, e1, e2]);
    model.unmountEdges = originalUnmount;
    both.undo();
    expect(a.children).toEqual([x]);
    expect(model.edges).toEqual([eAX]);
    both.redo();
    expect(a.children).toEqual([x, n1, n2]);
    expect(model.edges).toEqual([eAX, e1, e2]);
  });

  it("move undo 中途换边失败将已完成节点换回新父、边表与边样式", () => {
    const old = ft("old", "old"); const now = ft("now", "now"); const leaf = ft("leaf", "node");
    (now as unknown as { _children: Node[] })._children = [leaf]; leaf.parent = now;
    const root = ft("R", "r", [old, now]); old.parent = root; now.parent = root;
    let model: MindTree;
    const eOld = edge("eOld", old, leaf); const eNew = edge("eNew", now, leaf);
    const app = { children: [root] as Node[], add() {}, remove() {} };
    model = new MindTree({ levelStyles: [], edgeStyle: "bezier", app });
    model.root = root as unknown as Text;
    model.mountEdges([eNew]);
    app.children = [root, eNew];
    // 模拟 redo 已生效的样式状态（levelStyles 为空时 redo 不应用样式），撤销中途
    // 失败回滚后应保持该状态不变
    model.applyNodeStyle(leaf, { ...defaultStyle, fontSize: 18 });
    const cmd = makeMoveCommand({ app, model }, [{
      node: leaf, oldParent: old, oldIndex: 0, newParent: now, newIndex: 0,
      oldStyle: { ...defaultStyle, fontSize: 16 }, newStyle: { ...defaultStyle, fontSize: 18 }, oldEdge: eOld, newEdge: eNew,
    }]);
    const mount = model.mountEdges.bind(model);
    let mountCalls = 0;
    const origMount = model.mountEdges.bind(model);
    const undoOp = model.unmountEdges.bind(model);
    model.unmountEdges = (es) => { undoOp(es); throw new Error("unmount fail"); };
    model.mountEdges = (es) => { if (++mountCalls === 2) { origMount(es); throw new Error("mount fail"); } return mount(es); };
    expect(() => cmd.undo()).toThrow("unmount fail");
    expect(leaf.parent).toBe(now);
    expect(model.edges).toEqual([eNew]);
    expect(eNew.visible).toBe(true);
    expect(leaf.fontSize).toBe(18);
    model.mountEdges = mount;
    model.unmountEdges = undoOp;
    cmd.undo();
    expect(leaf.parent).toBe(old);
    expect(model.edges).toEqual([eOld]);
    cmd.redo();
    expect(leaf.parent).toBe(now);
    expect(model.edges).toEqual([eNew]);
  });

  it("render 添加新根失败时恢复原根、旧边与场景层", () => {
    const before = ft("old", "old"); const after = ft("new", "new");
    const model = tree(before, []);
    let addAttempts = 0;
    const app = { children: [before] as Node[], add(n: Node) { if (++addAttempts === 1) throw new Error("add fail"); if (!this.children.includes(n)) this.children.push(n); }, remove(n: Node) { this.children = this.children.filter((v) => v !== n); } };
    const cmd = makeRenderCommand({ app, model }, { root: before as Text, edges: [] }, { root: after as Text, edges: [] });
    expect(() => cmd.redo()).toThrow("add fail");
    expect(model.root).toBe(before);
    expect(app.children).toEqual([before]);
  });

  it("真实历史插件记录原栈实例；布局失败恢复并保留 undo/redo 顺序", async () => {
    const root = ft("R", "r"); const model = tree(root, []);
    const h = new History();
    const app = { children: [root] as Node[], add(n: Node | Node[]) { for (const x of Array.isArray(n) ? n : [n]) if (!this.children.includes(x)) this.children.push(x); }, remove(n: Node | Node[]) { this.children = this.children.filter((x) => x !== n && !(Array.isArray(n) ? n : [n]).includes(x)); } };
    let layout = true;
    const s = new AIEditingController({
      app, model, history: h, undo: async () => false, redo: async () => false, bindNode() {},
      sel: { items: [], clear() {} }, activation: { active: root, editing: false, activate() {}, deactivate() {} },
      onRelayout: () => { if (!layout) throw new Error("layout failed"); }, emitChange() {},
    });
    const old = { type: "old", redo() {}, undo() {} };
    h.record(old);
    expect((await h.undo())).toBe(old);
    layout = false;
    await expect(s.apply([{ op: "edit", target: "r", text: "changed" }])).rejects.toThrow("layout failed");
    expect(root.text).toBe("R");
    expect(h.takeStacks()).toEqual({ undo: [], redo: [old] });
    layout = true;
    await s.apply([{ op: "edit", target: "r", text: "changed" }]);
    expect(h.redo).toBeTypeOf("function");
    expect(h.takeStacks().undo.map((c) => c.type)).toEqual(["ai"]);
  });

  it("style 入历史可撤销；collapse/layout/edge/selection 反馈与执行", async () => {
    const a = ft("A", "a", [ft("B", "b")]);
    const b = a.children[0]!;
    const model = tree(a, [edge("ab", a, b)]);
    model.registerNodeStyle(a, { ...defaultStyle });
    model.registerNodeStyle(b, { ...defaultStyle });
    const h = new History();
    const app = { children: [a] as Node[], add() {}, remove() {} };
    const sel: Text[] = [b as Text];
    const layoutCalls: string[] = [];
    const edgeCalls: string[] = [];
    const s = new AIEditingController({
      app, model, history: h, undo: async () => false, redo: async () => false, bindNode() {},
      sel: { items: sel, clear() {} }, activation: { active: a, editing: false, activate() {}, deactivate() {} },
      onRelayout() {}, emitChange() {},
      setLayout: async (d) => { layoutCalls.push(d); },
      setEdgeStyle: (shape) => { edgeCalls.push(shape); },
    });
    const r = await s.apply([
      { op: "style", target: "b", style: { backgroundColor: "#ff0000", fontSize: 20 } },
      { op: "collapse", target: "a", collapsed: true },
      { op: "layout", direction: "right" },
      { op: "edge", shape: "path" },
      { op: "selection" },
    ]);
    // style：补丁合并进原样式，整体登记为自定义样式
    expect(b.fontSize).toBe(20);
    expect(b.fill).toBe(defaultStyle.color);
    expect(model.customStyleOf(b)?.backgroundColor).toBe("#ff0000");
    expect(a.collapsed).toBe(true);
    expect(layoutCalls).toEqual(["right"]);
    expect(edgeCalls).toEqual(["path"]);
    expect(r.applied).toBe(1);
    expect(r.answer).toContain("当前选中 1 个节点");
    expect(r.answer).toContain("A/B");
    // undo 还原 style 命令定格的前侧样式；collapse/layout/edge 不入撤销栈
    await h.undo();
    expect(model.customStyleOf(b)).toBeUndefined();
    expect(b.fontSize).toBe(defaultStyle.fontSize);
    expect(h.takeStacks().undo).toHaveLength(0);
  });
  it("bind 抛错恢复根和旧边/场景，且清除事务临时节点与历史", async () => {
    const createElement = vi.fn(() => ({
      style: {} as Record<string, string>, appendChild() {}, getBoundingClientRect() { return { width: 30, height: 20 }; },
      getContext() { return { font: "", measureText(text: string) { return { width: text.length * 8, fontBoundingBoxAscent: 12, fontBoundingBoxDescent: 4 }; } }; },
    }));
    const g = globalThis as unknown as { document?: unknown };
    const oldDocument = g.document;
    g.document = { createElement, createRange() { return { selectNodeContents() {}, setStart() {}, setEnd() {}, getBoundingClientRect() { return { width: 200, height: 20 }; }, getClientRects() { return []; } }; }, body: { appendChild() {} } } as never;
    try {
    const a = ft("A", "a", [ft("B", "b")]); const b = a.children[0]!;
    const eAB = edge("ab", a, b);
    const model = tree(a, [eAB]);
    const h = new History();
    const app = { children: [a, eAB] as Node[], add(n: Node | Node[]) { for (const x of Array.isArray(n) ? n : [n]) if (!this.children.includes(x)) this.children.push(x); }, remove(n: Node | Node[]) { const items = Array.isArray(n) ? n : [n]; this.children = this.children.filter((x) => !items.includes(x)); }, reorder(n: Node, i: number) { this.children = this.children.filter((x) => x !== n); this.children.splice(i, 0, n); } };
    const sel: Text[] = [b as Text];
    const old = { type: "old", redo() {}, undo() {} };
    h.record(old);
    const s = new AIEditingController({
      app, model, history: h, undo: async () => false, redo: async () => false,
      bindNode: (n) => { if (n.text === "fail") throw new Error("bind failed"); },
      sel: { items: sel, clear() { sel.length = 0; } },
      activation: { active: b, editing: false, activate() {}, deactivate() {}, setSelection(items) { sel.splice(0, sel.length, ...items); } },
      onRelayout() {}, emitChange() {},
    });
    await expect(s.apply([{ op: "add", target: "a", nodes: [{ text: "fail", children: [{ text: "kid", children: [] }] }] }])).rejects.toThrow("bind failed");
    expect(a.children).toEqual([b]);
    expect(model.edges).toEqual([eAB]);
    expect(app.children).toEqual([a, eAB]);
    expect(h.takeStacks()).toEqual({ undo: [old], redo: [] });
    expect(sel).toEqual([b]);
    await s.apply([{ op: "edit", target: "a", text: "changed" }]);
    expect(a.text).toBe("changed");
    } finally {
      g.document = oldDocument;
    }
  });
});
