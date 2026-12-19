import { History } from "@silkor/plugin-history";
import { Command } from "@silkor/plugin-command";
import { Viewport } from "@silkor/plugin-viewport";
import { Pointer, Clicker } from "@silkor/plugin-interaction";
import { Exporter } from "@silkor/plugin-exporter";
import { TextEditor } from "@silkor/plugin-text-editor";
import { Selection } from "@silkor/plugin-selection";
import { Clipboard } from "@silkor/plugin-clipboard";
export function officialPlugins() {
    return [
        new History(), // 撤销/重做命令栈
        new Command(), // 命令注册与默认键位
        new Viewport(), // 视口（平移/缩放/适应视图）
        new Pointer(), // 指针事件绑定与坐标换算
        new Clicker(), // 点击分发（拖拽阈值判定/节点点击注册/空白点击）
        new Exporter(), // 画布导出
        new TextEditor(), // 节点文本编辑
        new Selection(), // 单选/多选/框选模型
        new Clipboard(), // 剪贴板（原生 copy/paste 分发，场景注册消费方）
    ];
}
