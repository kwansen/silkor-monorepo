<script setup lang="ts">
// flowchart 的图标沿用统一描边尺度与默认尺寸；公共 svg 实现在 @silkor/web-ui/icon。
import SharedIcon from "@silkor/web-ui/icon";

withDefaults(
  defineProps<{ name: string; size?: string; stroke?: string }>(),
  { size: "h-4 w-4", stroke: "stroke-[1.5]" },
);
</script>

<template>
  <SharedIcon :name="name" :size="size" :stroke="stroke" />
</template>
