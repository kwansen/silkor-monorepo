<script setup lang="ts">
// 公共工具条在 @silkor/web-ui/toolbar，这里只提供 flowchart 的领域按钮配置。
import { computed } from "vue";
import type { ShapeKind } from "@silkio/flowchart";
import type { ShapeOption } from "../lib/flowchart";
import Toolbar from "@silkor/web-ui/toolbar";
import type { ToolbarAction } from "@silkor/web-ui/toolbar-types";

defineOptions({ inheritAttrs: false });

const props = defineProps<{
  hasShapeSelection: boolean;
  shapeOptions: readonly ShapeOption[];
}>();

const emit = defineEmits<{
  "add-shape": [kind: ShapeKind, text: string];
  "replace-shape": [kind: ShapeKind];
}>();

const actionsBefore = computed<ToolbarAction[]>(() => {
  const items = props.shapeOptions.map((opt) => ({
    key: opt.kind,
    title: opt.label,
    icon: opt.symbol,
    iconSize: "w-10 h-6",
    iconStroke: "stroke-[1]",
  }));
  return [
    {
      id: "add",
      icon: "i-plus-box",
      title: "添加节点",
      menu: {
        id: "add",
        variant: "grid" as const,
        items,
        onSelect: (key: string) => {
          const opt = props.shapeOptions.find((o) => o.kind === key);
          if (opt) emit("add-shape", opt.kind, opt.text);
        },
      },
    },
    {
      id: "replace",
      icon: "i-swap",
      title: "替换选中节点形状",
      disabled: !props.hasShapeSelection,
      menu: {
        id: "replace",
        variant: "grid" as const,
        items,
        onSelect: (key: string) => emit("replace-shape", key as ShapeKind),
      },
    },
  ];
});
</script>

<template>
  <Toolbar v-bind="$attrs" :actions-before="actionsBefore" />
</template>
