<script setup lang="ts">
// AI 助手侧边栏：对话历史 / 流式思考 / 执行反馈 / 服务配置。
// 只负责展示与交互事件，状态与网络逻辑由各 app 的 composable 提供。
import { computed, reactive, ref, watch } from "vue";
import { Markdown } from "@comark/vue";
import { isOpsStream } from "./ai";
import type { AIConfig, PendingReply } from "./ai";
import { markdownEffects, markdownPlugins } from "./markdown";
import Icon from "./Icon.vue";
import { OverlayScrollbarsComponent } from "overlayscrollbars-vue";
import type { OverlayScrollbarsComponentRef } from "overlayscrollbars-vue";

interface StepLike {
  label: string;
  status: string;
}
interface MessageLike {
  id: number;
  role: "user" | "assistant" | "error";
  text: string;
  steps?: StepLike[];
  reasoning?: string;
}

const props = withDefaults(
  defineProps<{
    messages: MessageLike[];
    pending: PendingReply | null;
    busy: boolean;
    ready: boolean;
    settingsOpen: boolean;
    // 各 app 的 IconSprites 描边约定不同：flowchart 用 CSS 类（默认 1.5），
    // mindmap 的 symbol 自带 stroke-width，传空字符串即可。
    iconStroke?: string;
    emptyHint?: string;
  }>(),
  {
    iconStroke: "stroke-[1.5]",
    emptyHint: "输入指令，如：画一个注册流程 / 撤销上一步",
  },
);

const emit = defineEmits<{
  send: [];
  stop: [];
  clear: [];
  collapse: [];
  "toggle-settings": [];
}>();

const prompt = defineModel<string>({ required: true });
const config = defineModel<AIConfig>("config", { required: true });

// 草稿：输入不直接落盘，点「保存」后写回 config，由 composable 的 watch 持久化。
const draft = reactive({
  baseURL: "",
  apiKey: "",
  model: "",
  format: "openai" as AIConfig["format"],
});
watch(
  () => props.settingsOpen,
  (open) => {
    if (open) Object.assign(draft, config.value);
  },
  { immediate: true },
);

const saved = ref(false);
let savedTimer: ReturnType<typeof setTimeout> | undefined;
function saveConfig() {
  config.value = { ...draft };
  saved.value = true;
  clearTimeout(savedTimer);
  savedTimer = setTimeout(() => (saved.value = false), 1500);
}

const pendingStatus = computed(() => {
  const p = props.pending;
  if (!p) return "";
  if (p.content) return isOpsStream(p.content) ? "生成流程中…" : "回答中…";
  return p.reasoning ? "思考中…" : "等待响应…";
});

const chatBox = ref<OverlayScrollbarsComponentRef | null>(null);
const osOptions = {
  scrollbars: { autoHide: "move" as const, autoHideDelay: 500 },
};
watch(
  () => [props.messages, props.pending] as const,
  () => {
    const viewport = chatBox.value?.osInstance()?.elements().viewport;
    if (viewport) viewport.scrollTop = viewport.scrollHeight;
  },
  { deep: true, flush: "post" },
);

function onKeydown(event: KeyboardEvent) {
  if (event.key === "Enter" && !event.isComposing) emit("send");
}
</script>

<template>
  <aside
    id="ai-sidebar"
    class="flex h-full w-90 shrink-0 flex-col border-l border-gray-100 bg-white"
  >
    <div class="flex items-center gap-2 border-b border-gray-100 px-4 py-3">
      <Icon name="i-sparkles" :stroke="iconStroke" class="text-violet-500" />
      <span class="flex-1 text-[13px] font-medium">AI 助手</span>
      <button
        id="ai-clear"
        class="cursor-pointer text-xs text-gray-400 hover:text-gray-600 disabled:cursor-not-allowed disabled:opacity-50"
        :disabled="busy || !messages.length"
        @click="emit('clear')"
      >
        清空
      </button>
      <button
        id="ai-settings-toggle"
        class="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg hover:bg-gray-100 hover:text-gray-600"
        :class="settingsOpen || ready ? 'text-violet-500' : 'text-gray-400'"
        title="AI 服务配置"
        aria-label="AI 服务配置"
        @click="emit('toggle-settings')"
      >
        <Icon name="i-settings" :stroke="iconStroke" />
      </button>
      <button
        id="ai-collapse"
        class="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-gray-400 hover:bg-gray-100 hover:text-gray-600"
        title="收起"
        aria-label="收起"
        @click="emit('collapse')"
      >
        <Icon name="i-chevron-right" :stroke="iconStroke" />
      </button>
    </div>

    <!-- 服务配置：草稿输入，点「保存」落盘 localStorage -->
    <div
      v-if="settingsOpen"
      id="ai-settings"
      class="flex flex-col gap-2 border-b border-gray-100 bg-gray-50 p-3"
    >
      <select
        id="ai-format"
        v-model="draft.format"
        class="h-8 w-full rounded-lg border border-gray-200 bg-white px-2 text-xs text-gray-800 outline-none focus:border-violet-400"
      >
        <option value="openai">OpenAI兼容</option>
        <option value="anthropic">Anthropic兼容</option>
      </select>
      <input
        id="ai-base-url"
        v-model="draft.baseURL"
        placeholder="如 https://api.deepseek.com"
        class="h-8 w-full rounded-lg border border-gray-200 bg-white px-2.5 text-xs text-gray-800 outline-none focus:border-violet-400"
        @keydown.enter="saveConfig"
      />
      <input
        id="ai-api-key"
        v-model="draft.apiKey"
        type="password"
        placeholder="API Key"
        class="h-8 w-full rounded-lg border border-gray-200 bg-white px-2.5 text-xs text-gray-800 outline-none focus:border-violet-400"
        @keydown.enter="saveConfig"
      />
      <input
        id="ai-model"
        v-model="draft.model"
        placeholder="如 deepseek-flash"
        class="h-8 w-full rounded-lg border border-gray-200 bg-white px-2.5 text-xs text-gray-800 outline-none focus:border-violet-400"
        @keydown.enter="saveConfig"
      />
      <div class="flex items-center justify-between gap-2">
        <p class="min-w-0 text-[10px] text-gray-400">
          配置保存在浏览器本地；服务端需允许跨域或走本地代理
        </p>
        <button
          id="ai-config-save"
          class="h-7 shrink-0 cursor-pointer rounded-lg px-3 text-xs text-white transition-colors"
          :class="
            saved
              ? 'bg-emerald-500 hover:bg-emerald-500'
              : 'bg-violet-500 hover:bg-violet-600'
          "
          @click="saveConfig"
        >
          {{ saved ? "已保存" : "保存" }}
        </button>
      </div>
    </div>

    <OverlayScrollbarsComponent
      id="chat-box"
      ref="chatBox"
      element="div"
      class="flex min-h-0 flex-1"
      :options="osOptions"
    >
      <div class="flex flex-col gap-3 p-3">
        <div
          v-if="!messages.length && !pending"
          id="ai-empty"
          class="mt-10 text-center text-xs leading-[1.9] text-gray-400"
        >
          {{ emptyHint }}
        </div>

        <div v-for="m in messages" :key="m.id">
          <div v-if="m.role === 'user'" class="flex justify-end">
            <div
              class="max-w-[85%] rounded-xl rounded-br-sm bg-violet-500 px-3 py-2 text-xs leading-5 text-white whitespace-pre-wrap break-words"
            >
              {{ m.text }}
            </div>
          </div>
          <div
            v-else-if="m.role === 'error'"
            class="text-xs leading-5 text-red-500 whitespace-pre-wrap break-words"
          >
            {{ m.text }}
          </div>
          <div v-else class="flex flex-col gap-2">
            <details
              v-if="m.reasoning"
              class="rounded-lg bg-gray-50 px-2.5 py-1.5"
            >
              <summary class="cursor-pointer text-xs text-gray-400 select-none">
                思考过程
              </summary>
              <div
                class="mt-1 text-[11px] leading-5 text-gray-400 whitespace-pre-wrap"
              >
                {{ m.reasoning }}
              </div>
            </details>
            <Suspense v-if="m.text && !isOpsStream(m.text)">
              <Markdown
                :value="m.text"
                :plugins="markdownPlugins"
                class="ai-md text-xs leading-5 text-gray-600"
              />
            </Suspense>
            <div
              v-else-if="m.text"
              class="text-xs leading-5 text-gray-600 whitespace-pre-wrap break-words"
            >
              {{ m.text }}
            </div>
            <div v-if="m.steps?.length" class="flex flex-col gap-1">
              <div
                v-for="(s, i) in m.steps"
                :key="i"
                class="flex items-start gap-1.5 text-xs leading-5"
              >
                <span
                  :class="
                    s.status === 'applied'
                      ? 'text-emerald-500'
                      : 'text-gray-300'
                  "
                  >{{ s.status === "applied" ? "✓" : "–" }}</span
                >
                <span
                  :class="
                    s.status === 'applied' ? 'text-gray-600' : 'text-gray-400'
                  "
                  >{{ s.label }}</span
                >
              </div>
            </div>
          </div>
        </div>

        <div v-if="pending" class="flex flex-col gap-2">
          <details
            v-if="pending.reasoning"
            open
            class="rounded-lg bg-gray-50 px-2.5 py-1.5"
          >
            <summary class="cursor-pointer text-xs text-gray-400 select-none">
              思考中…
            </summary>
            <div
              class="mt-1 text-[11px] leading-5 text-gray-400 whitespace-pre-wrap"
            >
              {{ pending.reasoning }}
            </div>
          </details>
          <Suspense v-if="pending.content && !isOpsStream(pending.content)">
            <Markdown
              :value="pending.content"
              streaming
              :plugins="markdownPlugins"
              :effects="markdownEffects"
              class="ai-md text-xs leading-5 text-gray-600"
            />
          </Suspense>
          <div class="flex items-center gap-1.5 text-xs text-gray-400">
            <Icon
              name="i-sparkles"
              size="h-3.5 w-3.5"
              :stroke="iconStroke"
              class="animate-pulse text-violet-400"
            />
            <span>{{ pendingStatus }}</span>
          </div>
        </div>
      </div>
    </OverlayScrollbarsComponent>

    <div class="flex items-center gap-2 border-t border-gray-100 p-2.5">
      <input
        id="ai-prompt"
        v-model="prompt"
        placeholder="输入指令或提问…"
        autocomplete="off"
        class="h-9 min-w-0 flex-1 rounded-lg bg-gray-50 px-3 text-sm text-gray-800 outline-none placeholder:text-gray-400 focus:shadow-[inset_0_0_0_1px_#ddd6fe]"
        @keydown="onKeydown"
      />
      <button
        id="ai-send"
        class="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg text-white hover:bg-violet-600 disabled:cursor-not-allowed disabled:opacity-50"
        :class="busy ? 'bg-gray-900 hover:bg-gray-700' : 'bg-violet-500'"
        :disabled="!busy && !prompt.trim()"
        :title="busy ? '停止生成' : '发送'"
        :aria-label="busy ? '停止生成' : '发送'"
        @click="busy ? emit('stop') : emit('send')"
      >
        <Icon v-if="busy" id="stop-icon" name="i-stop" stroke="stroke-2" />
        <Icon v-else id="send-icon" name="i-arrow-up" stroke="stroke-2" />
      </button>
    </div>
  </aside>
</template>
