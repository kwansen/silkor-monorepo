<script setup lang="ts">
// 公共侧边栏实现在 @silkor/web-ui/ai-sidebar，这里只保留 mindmap 的文案与描边约定。
import { useAttrs } from "vue";
import AiSidebar from "@silkor/web-ui/ai-sidebar";

defineOptions({ inheritAttrs: false });
// $attrs 承载父组件传入的全部必需 props；模板类型检查无法推断，这里显式标注。
const attrs = useAttrs() as unknown as InstanceType<typeof AiSidebar>["$props"];
</script>

<template>
  <AiSidebar
    v-bind="attrs"
    icon-stroke=""
    empty-hint="输入指令，如：绘制一本书的要点 / 撤销上一步"
  />
</template>
