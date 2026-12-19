// AI 回答是不可信内容。markdown-exit 默认已把原始 HTML 当纯文本，
// 再过滤 javascript:/vbscript: 等危险链接协议与属性；linkify 负责裸链接识别。
import security from "@comark/vue/plugins/security";
import linkify from "@comark/vue/plugins/linkify";
import { caret } from "comark/effects";

// security() 默认只过滤协议与属性，不会拦截 script/iframe 等标签，需显式拉黑。
const blockedTags = [
  "script", "style", "iframe", "frame", "frameset", "object", "embed",
  "applet", "base", "link", "meta", "noscript", "portal",
  "form", "input", "button", "textarea", "select", "option",
  "svg", "math", "template",
];

export const markdownPlugins = [security({ blockedTags }), linkify()];
export const markdownEffects = [caret()];
