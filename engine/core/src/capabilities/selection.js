import { capabilityKey } from "../Capability.js";
// 能力键工厂：条目类型由消费方按场景标注（同一能力名 'selection'，
// 与 Selection 插件 provide 的键按名字匹配）
export function selectionCapabilityKey() {
    return capabilityKey("selection");
}
