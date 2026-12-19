<script setup lang="ts">
// 公共工具条在 @silkor/web-ui/toolbar，这里只提供 mindmap 的领域按钮配置。
import { computed } from "vue";
import type { EdgeShape } from "@silkor/core";
import {
  edgeIcons,
  edgeOptions,
  layoutIcons,
  layoutOptions,
  type LayoutDirection,
} from "../lib/mindmap";
import Toolbar from "@silkor/web-ui/toolbar";
import type { ToolbarAction } from "@silkor/web-ui/toolbar-types";

defineOptions({ inheritAttrs: false });

const props = defineProps<{
  layout: LayoutDirection;
  edge: EdgeShape;
}>();

const emit = defineEmits<{
  "pick-layout": [value: LayoutDirection];
  "pick-edge": [value: EdgeShape];
  "collapse-others": [];
  "expand-all": [];
}>();

const actionsBefore = computed<ToolbarAction[]>(() => [
  {
    id: "layout",
    icon: layoutIcons[props.layout],
    title: "布局方向",
    menu: {
      id: "layout",
      variant: "icons",
      items: layoutOptions.map((opt) => ({
        key: opt.value,
        title: opt.title,
        icon: layoutIcons[opt.value],
        selected: props.layout === opt.value,
      })),
      onSelect: (key) => emit("pick-layout", key as LayoutDirection),
    },
  },
  {
    id: "edge",
    icon: edgeIcons[props.edge],
    title: "连线形状",
    menu: {
      id: "edge",
      variant: "icons",
      items: edgeOptions.map((opt) => ({
        key: opt.value,
        title: opt.title,
        icon: edgeIcons[opt.value],
        selected: props.edge === opt.value,
      })),
      onSelect: (key) => emit("pick-edge", key as EdgeShape),
    },
  },
]);

const actionsAfter = computed<ToolbarAction[]>(() => [
  {
    id: "fold",
    icon: "i-fold",
    title: "折叠 / 展开",
    menu: {
      id: "fold",
      variant: "list",
      items: [
        {
          key: "collapse-others",
          label: "折叠其他",
          icon: "i-collapse-others",
          title: "折叠除选中分支外的节点，无选中时折叠全部",
        },
        {
          key: "expand-all",
          label: "展开全部",
          icon: "i-expand-all",
          title: "展开全部折叠节点",
        },
      ],
      onSelect: (key) => emit(key as "collapse-others" | "expand-all"),
    },
  },
]);
</script>

<template>
  <Toolbar
    v-bind="$attrs"
    icon-stroke=""
    :actions-before="actionsBefore"
    :actions-after="actionsAfter"
  />
</template>
