<script setup lang="ts">
// 公共侧边栏实现在 @silkor/web-ui/ai-sidebar，flowchart 使用其默认交互与视觉。
import AiSidebar from "@silkor/web-ui/ai-sidebar";

defineOptions({ inheritAttrs: false });
</script>

<template>
  <AiSidebar v-bind="$attrs" />
</template>
