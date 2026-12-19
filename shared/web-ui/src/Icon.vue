<script setup lang="ts">
// 线性图标统一走各 app 的 IconSprites symbol（按 name 取用）。
// 默认 1rem 尺寸；描边留空，由各 app 的 symbol 或调用方决定。
withDefaults(
  defineProps<{ name: string; size?: string; stroke?: string }>(),
  { size: "h-4 w-4", stroke: "" },
);
</script>

<template>
  <svg
    :class="[
      'shrink-0 fill-none stroke-current [stroke-linecap:round] [stroke-linejoin:round]',
      stroke,
      size,
    ]"
    aria-hidden="true"
  >
    <use :href="`#${name}`" />
  </svg>
</template>
