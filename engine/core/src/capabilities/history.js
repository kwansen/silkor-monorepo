import { capabilityKey } from "../Capability.js";
// 能力键：历史供消费方查询
export const HISTORY_CAPABILITY = capabilityKey("history");
// 组合命令：把一次交互产生的多条子变更绑定为一条原子命令——内部是多个 command，
// 但对 History 只是一个入栈单元；redo 顺序重放、undo 逆序回退，
// 保证"节点 + 连线"这类多步操作整体生效/整体回退
export class CompositeCommand {
    commands;
    type;
    constructor(type, commands) {
        this.commands = commands;
        this.type = type;
    }
    redo() {
        for (const c of this.commands)
            c.redo();
    }
    undo() {
        for (let i = this.commands.length - 1; i >= 0; i--)
            this.commands[i].undo();
    }
    // 组合命令可序列化当且仅当全部子命令可序列化：导出为嵌套 children（连同 type，
    // 撤销/重做后消费方取 type 触发 onChange），任一子命令不可序列化则整体返回
    // null（组合命令是原子单元，不允许部分导出）
    toJSON() {
        const children = [];
        for (const c of this.commands) {
            const s = c.toJSON?.();
            if (!s)
                return null;
            children.push(s);
        }
        return { kind: "composite", payload: { type: this.type, children } };
    }
}
// 工厂：compose("add", cmdA, cmdB) → 一条原子组合命令
export function compose(type, ...commands) {
    return new CompositeCommand(type, commands);
}
