import { capabilityKey } from "../Capability.js";
// 自定义 MIME：结构化载荷在系统剪贴板中的类型（copy/paste 事件内 setData/getData
// 携带，零权限）。带 "web " 前缀同时兼容 ClipboardItem 异步写入路径；text/plain
// 始终写入兜底文本，跨应用粘贴非 silkor 内容时由场景按纯文本处理
export const SILKOR_CLIPBOARD_MIME = "web application/vnd.silkor+json";
// 共享 DOM 谓词：目标元素内有非折叠文字选区。各场景 onCopy 判定"编辑态复制
// 文字 vs 复制节点子树"复用，避免每场景重写一遍选区窥探
export function hasTextSelection(target) {
    if (typeof window === "undefined")
        return false;
    const sel = window.getSelection?.();
    return !!sel && !sel.isCollapsed && !!target && target.contains(sel.anchorNode);
}
// 共享 DOM 谓词：文档任意位置存在非折叠文字选区（编辑覆盖层内选中文字，或宿主
// 页面其它区域如 AI 对话面板）。场景 copy 决策与 mod+c 命令守卫复用："有选区
// 即原生，无选区画布接管"——放行原生复制（复制文字），未拦截画布的节点复制
export function hasDocumentTextSelection() {
    if (typeof window === "undefined")
        return false;
    const sel = window.getSelection?.();
    return !!sel && !sel.isCollapsed;
}
// 能力键：剪贴板供消费方查询
export const CLIPBOARD_CAPABILITY = capabilityKey("clipboard");
