import { describe, expect, it } from "vitest";
import { normalizeAIFlowOps } from "../src/ai-protocol";
import { describeHistoryCommand } from "../src/ai-report";

const graph = {
  nodes: [
    { id: "start", shape: "ellipse", text: "开始" },
    { id: "check", shape: "diamond", text: "校验通过？" },
  ],
  edges: [{ from: "start", to: "check" }],
};

// 历史文案只需形状表按 id 解析文本：用最小桩模型替代真实 FlowModel
const stubModel = {
  shapes: new Map([["start", { text: { text: "开始" } }]]),
} as unknown as Parameters<typeof describeHistoryCommand>[1];

describe("AI 操作协议", () => {
  it("结构化 render 规整内联语义图，history 可连写；undo/redo 与 render 混用拒绝", () => {
    const ops = normalizeAIFlowOps([
      { op: "render", ...graph },
      { op: "history" },
    ]);
    expect(ops.map((o) => o.op)).toEqual(["render", "history"]);
    if (ops[0]?.op === "render") expect(ops[0].graph.nodes).toHaveLength(2);
    expect(() =>
      normalizeAIFlowOps([{ op: "render", ...graph }, { op: "undo" }, { op: "redo" }]),
    ).toThrow(/混用/);
  });

  it("非法输入整体拒绝：非数组 / 未知类型 / render 缺图 / 纯文本不属于操作", () => {
    expect(() => normalizeAIFlowOps({ op: "undo" })).toThrow(/应为操作数组/);
    expect(() => normalizeAIFlowOps("画布上没有开始节点")).toThrow(/应为操作数组/);
    expect(() => normalizeAIFlowOps([{ op: "delete" }])).toThrow(/未知操作类型/);
    expect(() => normalizeAIFlowOps([{ op: "render" }])).toThrow(/缺少 graph/);
    expect(normalizeAIFlowOps([{ op: "answer", text: "完成" }])).toEqual([
      { op: "answer", text: "完成" },
    ]);
    expect(() => normalizeAIFlowOps([{ op: "answer" }])).toThrow(/answer 操作缺少 text/);
    expect(() => normalizeAIFlowOps([{ op: "undo" }, { op: "bad" }])).toThrow(/第 2 项/);
  });

  it("style/layout/selection：补丁规整与非法值拒绝，混用规则校验", () => {
    const ops = normalizeAIFlowOps([
      { op: "style", ref: "start", style: { fill: "#fef3c7", fontSize: 16 } },
      { op: "selection" },
    ]);
    expect(ops[0]).toMatchObject({ op: "style", ref: "start", style: { fontSize: 16 } });
    expect(ops[1]).toEqual({ op: "selection" });
    expect(normalizeAIFlowOps([{ op: "layout" }])).toEqual([{ op: "layout" }]);
    // 非法补丁：空对象 / 未知字段 / 类型错误
    expect(() => normalizeAIFlowOps([{ op: "style", ref: "start", style: {} }])).toThrow(/非空对象/);
    expect(() => normalizeAIFlowOps([{ op: "style", ref: "start", style: { width: 3 } }])).toThrow(/非法/);
    expect(() => normalizeAIFlowOps([{ op: "style", ref: "start", style: { fontSize: "big" } }])).toThrow(/非法/);
    expect(() => normalizeAIFlowOps([{ op: "style", style: { fill: "#fff" } }])).toThrow(/缺少 ref/);
    // 混用规则：style 属增量操作；layout 属整图家族
    expect(() =>
      normalizeAIFlowOps([{ op: "undo" }, { op: "style", ref: "s", style: { fill: "#fff" } }]),
    ).toThrow(/混用/);
    expect(() => normalizeAIFlowOps([{ op: "layout" }, { op: "removeNode", ref: "s" }])).toThrow(/混用/);
    expect(() =>
      normalizeAIFlowOps([{ op: "style", ref: "s", style: { fill: "#fff" } }, { op: "layout" }]),
    ).toThrow(/混用/);
    // selection/history 只读，可与编辑共存
    expect(
      normalizeAIFlowOps([{ op: "selection" }, { op: "history" }, { op: "removeNode", ref: "s" }]),
    ).toHaveLength(3);
  });

  it("createNode：参考节点 + 方向 + 类型 + 文字，可连写多条", () => {
    const ops = normalizeAIFlowOps([
      { op: "createNode", ref: "n2", dir: "BOTTOM", shape: "diamond", text: " 新步骤 " },
      { op: "createNode", ref: "n2", dir: "right", text: "" },
      { op: "createNode", ref: "n2", dir: "left", shape: "unknown", text: "校验？" },
    ]);
    expect(ops).toEqual([
      { op: "createNode", ref: "n2", dir: "bottom", shape: "diamond", text: "新步骤" },
      { op: "createNode", ref: "n2", dir: "right", text: "" },
      { op: "createNode", ref: "n2", dir: "left", shape: "diamond", text: "校验？" },
    ]);
  });

  it("updateEdge：定位边 + 更新首尾端口/端点，可连写多条", () => {
    const ops = normalizeAIFlowOps([
      { op: "updateEdge", ref: { from: "a", to: "b" }, fromDir: "RIGHT", toDir: "left" },
      { op: "updateEdge", ref: { from: "a", to: "b", text: "是" }, to: "c" },
    ]);
    expect(ops).toEqual([
      { op: "updateEdge", ref: { from: "a", to: "b" }, fromDir: "right", toDir: "left" },
      { op: "updateEdge", ref: { from: "a", to: "b", text: "是" }, to: "c" },
    ]);
  });

  it("updateEdge 非法字段整体拒绝：缺 ref / 方向非法", () => {
    expect(() => normalizeAIFlowOps([{ op: "updateEdge", ref: { from: "a" } }])).toThrow(
      /缺少 ref.from/,
    );
    expect(() =>
      normalizeAIFlowOps([
        { op: "updateEdge", ref: { from: "a", to: "b" }, fromDir: "below" },
      ]),
    ).toThrow(/fromDir 非法/);
  });

  it("updateEdge 支持改分支标签：text 空串表示清除，非字符串拒绝", () => {
    const ops = normalizeAIFlowOps([
      { op: "updateEdge", ref: { from: "a", to: "b", text: "是" }, text: "通过" },
      { op: "updateEdge", ref: { from: "a", to: "b" }, text: "" },
    ]);
    expect(ops).toEqual([
      { op: "updateEdge", ref: { from: "a", to: "b", text: "是" }, text: "通过" },
      { op: "updateEdge", ref: { from: "a", to: "b" }, text: "" },
    ]);
    expect(() =>
      normalizeAIFlowOps([
        { op: "updateEdge", ref: { from: "a", to: "b" }, text: 42 },
      ]),
    ).toThrow(/text 不是字符串/);
  });

  it("replaceShape：解析 ref 与形状（大小写归一）；缺 ref / shape 非法整体拒绝", () => {
    const ops = normalizeAIFlowOps([
      { op: "replaceShape", ref: "校验通过？", shape: "DATABASE" },
      { op: "replaceShape", ref: "a", shape: "rect" },
    ]);
    expect(ops).toEqual([
      { op: "replaceShape", ref: "校验通过？", shape: "database" },
      { op: "replaceShape", ref: "a", shape: "rect" },
    ]);
    expect(() => normalizeAIFlowOps([{ op: "replaceShape", shape: "rect" }])).toThrow(
      /缺少 ref/,
    );
    // 目标形状必须精确命中内置形状：静默降级成 rect 会把笔误无声替换
    expect(() =>
      normalizeAIFlowOps([{ op: "replaceShape", ref: "a", shape: "circle" }]),
    ).toThrow(/shape 非法/);
  });

  it("setNodeText：解析 ref 与新文字（允许空串）；缺 ref / text 非字符串整体拒绝", () => {
    const ops = normalizeAIFlowOps([
      { op: "setNodeText", ref: "校验通过？", text: "是否管理员" },
      { op: "setNodeText", ref: "n1", text: "" },
    ]);
    expect(ops).toEqual([
      { op: "setNodeText", ref: "校验通过？", text: "是否管理员" },
      { op: "setNodeText", ref: "n1", text: "" },
    ]);
    expect(() => normalizeAIFlowOps([{ op: "setNodeText", text: "x" }])).toThrow(/缺少 ref/);
    expect(() =>
      normalizeAIFlowOps([{ op: "setNodeText", ref: "a", text: 42 }]),
    ).toThrow(/text 不是字符串/);
  });

  it("removeNode / removeEdge：解析 ref；缺 ref / 缺 ref.from·to 整体拒绝", () => {
    const ops = normalizeAIFlowOps([
      { op: "removeNode", ref: "校验通过？" },
      { op: "removeEdge", ref: "e9" },
      { op: "removeEdge", ref: { from: "a", to: "b", text: "是" } },
    ]);
    expect(ops).toEqual([
      { op: "removeNode", ref: "校验通过？" },
      { op: "removeEdge", ref: "e9" },
      { op: "removeEdge", ref: { from: "a", to: "b", text: "是" } },
    ]);
    expect(() => normalizeAIFlowOps([{ op: "removeNode" }])).toThrow(/removeNode 操作缺少 ref/);
    expect(() =>
      normalizeAIFlowOps([{ op: "removeEdge", ref: "  " }]),
    ).toThrow(/removeEdge 操作缺少 ref/);
    expect(() =>
      normalizeAIFlowOps([{ op: "removeEdge", ref: { from: "a" } }]),
    ).toThrow(/ref\.from \/ ref\.to/);
  });

  it("createNode 非法字段整体拒绝：缺 ref / dir 非法 / text 非字符串", () => {
    expect(() => normalizeAIFlowOps([{ op: "createNode", dir: "bottom" }])).toThrow(/缺少 ref/);
    expect(() =>
      normalizeAIFlowOps([{ op: "createNode", ref: "a", dir: "below" }]),
    ).toThrow(/dir 非法/);
    expect(() =>
      normalizeAIFlowOps([{ op: "createNode", ref: "a", dir: "top", text: 42 }]),
    ).toThrow(/text 不是字符串/);
  });

  it("操作列表可含 history 与 render（分批），空数组拒绝", () => {
    // render 与 undo/redo 属混用拒绝（时序歧义）；history 只读可与 render 共存
    expect(normalizeAIFlowOps([{ op: "history" }, { op: "render", graph }]).map((op) => op.op)).toEqual([
      "history",
      "render",
    ]);
    expect(() =>
      normalizeAIFlowOps([{ op: "render", graph }, { op: "undo" }]),
    ).toThrow(/混用/);
    // 空批量合法（不产生任何变更与历史记录）
    expect(normalizeAIFlowOps([])).toEqual([]);
    expect(normalizeAIFlowOps({ ops: [] })).toEqual([]);
  });

  it("保留操作字段规整但不解析模型文本", () => {
    expect(
      normalizeAIFlowOps([
        { op: "updateEdge", ref: { from: "a", to: "b", text: " 是 " }, to: " c ", text: " 否 " },
      ]),
    ).toEqual([
      { op: "updateEdge", ref: { from: "a", to: "b", text: "是" }, to: "c", text: "否" },
    ]);
    expect(() => normalizeAIFlowOps(['{"op":"undo"}'])).toThrow(/未知操作类型/);
  });
});

describe("历史命令可读描述", () => {
  it("按 kind 还原成文案，节点文本经模型解析", () => {
    expect(
      describeHistoryCommand(
        { kind: "flowchart.move", payload: { v: "abs", before: [{ shapeId: "start", x: 0, y: 0 }] } },
        stubModel,
      ),
    ).toBe("移动「开始」");
    expect(
      describeHistoryCommand(
        { kind: "flowchart.text", payload: { shapeId: "start", before: "开始", after: "入口" } },
        stubModel,
      ),
    ).toBe("将「开始」改为「入口」");
    expect(
      describeHistoryCommand(
        { kind: "flowchart.add-shape", payload: { data: { shape: "diamond", text: "通过？" } } },
        stubModel,
      ),
    ).toBe("添加判断节点「通过？」");
  });

  it("组合命令递归描述；未知 kind 退化为 kind 原文", () => {
    const text = describeHistoryCommand(
      {
        kind: "composite",
        payload: {
          children: [
            { kind: "flowchart.add-shape", payload: { data: { shape: "rect", text: "A" } } },
            { kind: "flowchart.connect", payload: { fromId: "start", toId: "x" } },
          ],
        },
      },
      stubModel,
    );
    expect(text).toBe("添加矩形节点「A」；连接「开始」→「（已不存在的节点）」");
    expect(describeHistoryCommand({ kind: "vendor.custom", payload: null }, stubModel)).toBe(
      "vendor.custom",
    );
  });
});
