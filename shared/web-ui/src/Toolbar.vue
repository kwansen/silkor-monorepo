<script setup lang="ts">
// 胶囊工具条：撤销/重做、适应视图/居中、导出、缩放、AI 开关为公共按钮；
// 领域按钮由 actionsBefore / actionsAfter 配置注入，插在视图按钮两侧。
// 悬浮面板采用 hover intent（200ms 延迟）+ 点击切换，点选项后自动收起。
import { computed, onUnmounted, ref, watch } from "vue";
import Icon from "./Icon.vue";
import type { ToolbarAction } from "./toolbar";

const props = withDefaults(
  defineProps<{
    canUndo: boolean;
    canRedo: boolean;
    zoom: number;
    copied: boolean;
    aiSidebarOpen: boolean;
    actionsBefore?: ToolbarAction[];
    actionsAfter?: ToolbarAction[];
    iconStroke?: string;
  }>(),
  { actionsBefore: () => [], actionsAfter: () => [], iconStroke: "stroke-[1.5]" },
);

const emit = defineEmits<{
  undo: [];
  redo: [];
  fit: [];
  center: [];
  "copy-json": [];
  "export-json": [];
  "export-image": [];
  "export-image-hd": [];
  "zoom-input": [scale: number];
  "toggle-ai": [];
}>();

const openMenu = ref<string | null>(null);
let menuTimer: ReturnType<typeof setTimeout> | null = null;

function showMenu(id: string | null) {
  openMenu.value = id;
}
function scheduleMenu(id: string) {
  if (menuTimer) clearTimeout(menuTimer);
  menuTimer = setTimeout(() => showMenu(id), 200);
}
function closeMenu() {
  if (menuTimer) {
    clearTimeout(menuTimer);
    menuTimer = null;
  }
  openMenu.value = null;
}
function toggleMenu(id: string) {
  const wasOpen = openMenu.value === id;
  closeMenu();
  if (!wasOpen) showMenu(id);
}
onUnmounted(closeMenu);

type RenderItem = { kind: "view" } | { kind: "action"; action: ToolbarAction };
const renderItems = computed<RenderItem[]>(() => [
  ...props.actionsBefore.map((action): RenderItem => ({ kind: "action", action })),
  { kind: "view" },
  ...props.actionsAfter.map((action): RenderItem => ({ kind: "action", action })),
]);

// 按钮变禁用（如 flowchart 清空形状选中）时收起对应面板，避免面板开着却不可用
watch(
  renderItems,
  (items) => {
    const current = items.find(
      (item) => item.kind === "action" && item.action.menu?.id === openMenu.value,
    );
    if (current?.kind === "action" && current.action.disabled) closeMenu();
  },
  { deep: true },
);

function selectItem(action: ToolbarAction, key: string) {
  action.menu?.onSelect(key);
  closeMenu();
}

function onZoomInput(event: Event) {
  emit("zoom-input", Number((event.target as HTMLInputElement).value) / 100);
}

const zoomTrackStyle = computed(() => {
  const value = Math.min(800, Math.max(20, props.zoom));
  const fill = ((value - 20) / (800 - 20)) * 100;
  return {
    background: `linear-gradient(to right, #8b5cf6 ${fill}%, #e5e7eb ${fill}%)`,
  };
});

const btnClass =
  "flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-gray-800 hover:bg-gray-100 disabled:cursor-not-allowed disabled:text-gray-300";
const menuClass =
  "absolute top-[calc(100%+10px)] right-0 z-20 flex flex-col gap-0.5 rounded-[10px] bg-white p-1 shadow-[0_4px_16px_rgba(0,0,0,0.12)] before:absolute before:-top-2.5 before:right-0 before:left-0 before:h-2.5 before:content-['']";
const gridMenuClass =
  "absolute top-[calc(100%+10px)] right-0 z-20 flex flex-row flex-wrap w-60 gap-0.5 rounded-[10px] bg-white p-1 shadow-[0_4px_16px_rgba(0,0,0,0.12)] before:absolute before:-top-2.5 before:right-0 before:left-0 before:h-2.5 before:content-['']";
const iconMenuClass =
  "absolute top-[calc(100%+10px)] right-0 z-20 flex flex-col items-center gap-0.5 rounded-[10px] bg-white p-1 shadow-[0_4px_16px_rgba(0,0,0,0.12)] before:absolute before:-top-2.5 before:right-0 before:left-0 before:h-2.5 before:content-['']";
const shapeItemClass =
  "flex h-14 w-14 cursor-pointer items-center justify-center rounded-md text-gray-500 hover:bg-gray-100 hover:text-violet-500";
const menuItemClass =
  "flex w-full cursor-pointer items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs whitespace-nowrap text-gray-700 hover:bg-gray-100";

function menuClassFor(variant: "icons" | "grid" | "list") {
  return variant === "grid" ? gridMenuClass : variant === "icons" ? iconMenuClass : menuClass;
}
function itemClassFor(variant: "icons" | "grid", selected?: boolean) {
  return selected
    ? `${shapeItemClass} bg-[#ede9fe] text-violet-700`
    : shapeItemClass;
}
function itemSizeFor(variant: "icons" | "grid") {
  return variant === "icons" ? "h-9 w-9" : "w-10 h-6";
}
</script>

<template>
  <div
    id="toolbar"
    class="absolute top-4 right-4 z-10 flex items-center gap-0.5 rounded-[10px] bg-white p-1 shadow-[0_2px_8px_rgba(0,0,0,0.1)]"
  >
    <button
      id="undo-btn"
      :class="btnClass"
      :disabled="!canUndo"
      title="撤销"
      aria-label="撤销"
      @click="emit('undo')"
    >
      <Icon name="i-undo" :stroke="iconStroke" />
    </button>
    <button
      id="redo-btn"
      :class="btnClass"
      :disabled="!canRedo"
      title="重做"
      aria-label="重做"
      @click="emit('redo')"
    >
      <Icon name="i-redo" :stroke="iconStroke" />
    </button>
    <span class="mx-0.5 h-4 w-px bg-gray-200"></span>

    <template
      v-for="item in renderItems"
      :key="item.kind === 'view' ? 'view' : item.action.id"
    >
      <template v-if="item.kind === 'view'">
        <button
          id="fit-btn"
          :class="btnClass"
          title="适应视图"
          aria-label="适应视图"
          @click="emit('fit')"
        >
          <Icon name="i-fit" :stroke="iconStroke" />
        </button>
        <button
          id="center-btn"
          :class="btnClass"
          title="居中"
          aria-label="居中"
          @click="emit('center')"
        >
          <Icon name="i-center" :stroke="iconStroke" />
        </button>
      </template>
      <template v-else>
        <div
          v-if="item.action.menu"
          class="relative"
          @mouseenter="!item.action.disabled && scheduleMenu(item.action.menu.id)"
          @mouseleave="closeMenu"
        >
          <button
            :id="`${item.action.menu.id}-trigger`"
            :class="btnClass"
            :disabled="item.action.disabled"
            :title="item.action.title"
            :aria-label="item.action.title"
            @click="!item.action.disabled && toggleMenu(item.action.menu.id)"
          >
            <Icon
              :name="item.action.icon"
              :stroke="item.action.iconStroke ?? iconStroke"
              :size="item.action.iconSize"
            />
          </button>
          <div
            v-show="openMenu === item.action.menu.id"
            :id="`${item.action.menu.id}-menu`"
            :class="menuClassFor(item.action.menu.variant)"
            :style="
              item.action.menu.minWidth ? { minWidth: item.action.menu.minWidth } : undefined
            "
          >
            <template v-if="item.action.menu.variant === 'list'">
              <button
                v-for="opt in item.action.menu.items"
                :key="opt.key"
                :id="`${opt.key}-btn`"
                :class="menuItemClass"
                @click="selectItem(item.action, opt.key)"
              >
                <Icon
                  v-if="opt.icon"
                  :name="opt.icon"
                  size="h-3.5 w-3.5"
                  stroke="stroke-[1]"
                  class="text-gray-400"
                />
                {{ opt.label ?? opt.title }}
              </button>
            </template>
            <template v-else>
              <button
                v-for="opt in item.action.menu.items"
                :key="opt.key"
                type="button"
                :class="
                  itemClassFor(item.action.menu.variant, opt.selected)
                "
                :title="opt.title"
                :aria-label="opt.title"
                @click="selectItem(item.action, opt.key)"
              >
                <Icon
                  :name="opt.icon ?? ''"
                  :size="opt.iconSize ?? itemSizeFor(item.action.menu.variant)"
                  :stroke="opt.iconStroke ?? iconStroke"
                />
              </button>
            </template>
          </div>
        </div>
        <button
          v-else
          :id="`${item.action.id}-btn`"
          :class="btnClass"
          :disabled="item.action.disabled"
          :title="item.action.title"
          :aria-label="item.action.title"
          @click="item.action.onClick?.()"
        >
          <Icon
            :name="item.action.icon"
            :stroke="item.action.iconStroke ?? iconStroke"
            :size="item.action.iconSize"
          />
        </button>
      </template>
    </template>

    <span class="mx-0.5 h-4 w-px bg-gray-200"></span>

    <!-- 导出：复制 JSON / 下载 JSON / 导出图片 -->
    <div class="relative" @mouseenter="scheduleMenu('export')" @mouseleave="closeMenu">
      <button
        id="export-trigger"
        :class="btnClass"
        title="导出"
        aria-label="导出"
        @click="toggleMenu('export')"
      >
        <Icon name="i-export" :stroke="iconStroke" />
      </button>
      <div v-show="openMenu === 'export'" id="export-menu" :class="menuClass">
        <button id="copy-json-btn" :class="menuItemClass" @click="emit('copy-json'); closeMenu()">
          {{ copied ? "已复制" : "复制 JSON" }}
        </button>
        <button id="export-json-btn" :class="menuItemClass" @click="emit('export-json'); closeMenu()">
          导出 JSON
        </button>
        <button id="export-img-btn" :class="menuItemClass" @click="emit('export-image'); closeMenu()">
          导出图片
        </button>
        <button id="export-hd-btn" :class="menuItemClass" @click="emit('export-image-hd'); closeMenu()">
          导出图片（2倍高清）
        </button>
      </div>
    </div>

    <!-- 缩放：以画布中心为锚点，范围与滚轮缩放一致（0.2–8） -->
    <div class="relative" @mouseenter="scheduleMenu('zoom')" @mouseleave="closeMenu">
      <button
        id="zoom-trigger"
        :class="btnClass"
        class="text-[11px] tabular-nums"
        title="缩放"
        @click="toggleMenu('zoom')"
      >
        <span id="zoom-label">{{ zoom }}</span>
      </button>
      <div
        v-show="openMenu === 'zoom'"
        :class="menuClass"
        class="min-w-45 items-center px-3.5 py-2.5"
      >
        <input
          id="zoom-range"
          class="h-1 w-35 cursor-pointer appearance-none rounded-full outline-none [&::-webkit-slider-thumb]:h-3.5 [&::-webkit-slider-thumb]:w-3.5 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-violet-500 [&::-webkit-slider-thumb]:shadow-[0_1px_3px_rgba(0,0,0,0.35)] [&::-moz-range-thumb]:h-3.5 [&::-moz-range-thumb]:w-3.5 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-violet-500"
          type="range"
          min="20"
          max="800"
          step="5"
          :value="zoom"
          :style="zoomTrackStyle"
          aria-label="缩放比例"
          @input="onZoomInput"
        />
      </div>
    </div>

    <!-- AI 侧边栏开关 -->
    <button
      id="ai-toggle"
      class="flex h-8 w-8 cursor-pointer items-center justify-center rounded-md hover:bg-gray-100"
      :class="aiSidebarOpen ? 'text-violet-500' : 'text-gray-400'"
      title="AI 助手"
      aria-label="AI 助手"
      @click="emit('toggle-ai')"
    >
      <Icon name="i-sparkles" :stroke="iconStroke" />
    </button>
  </div>
</template>
