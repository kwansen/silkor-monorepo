// 能力协议：插件系统稳定的是发现、注册、版本与调用机制，而不是能力本身必须由框架预定义。
// 官方与第三方插件地位平等——任何插件都可注册能力（viewport.pan / mindmap.auto-layout / …），
// 消费方只依赖能力名与契约类型，不依赖提供能力的具体插件。
// 声明能力键（调用处显式标注泛型即可获得类型推导）
export function capabilityKey(name) {
    return { name };
}
