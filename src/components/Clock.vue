<template>
  <div class="clock" aria-live="off">
    <div class="clock-time desktop-copy" :aria-label="`当前时间 ${timeText}`">
      <span>{{ hours }}</span>
      <span class="clock-colon" aria-hidden="true">:</span>
      <span>{{ minutes }}</span>
      <span v-if="theme.clockShowSeconds" class="clock-colon clock-colon-seconds" aria-hidden="true">:</span>
      <span v-if="theme.clockShowSeconds" class="clock-seconds">{{ seconds }}</span>
    </div>
    <p class="clock-meta desktop-copy">
      <span>{{ greeting }}</span>
      <span class="clock-dot" aria-hidden="true"></span>
      <span>{{ dateText }}</span>
    </p>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import useThemeStore from '@/stores/modules/theme';

const theme = useThemeStore();
const now = ref(new Date());
let timer = null;

const pad = (value) => String(value).padStart(2, '0');
const hours = computed(() => pad(now.value.getHours()));
const minutes = computed(() => pad(now.value.getMinutes()));
const seconds = computed(() => pad(now.value.getSeconds()));
const timeText = computed(() => `${hours.value}:${minutes.value}${theme.clockShowSeconds ? `:${seconds.value}` : ''}`);

const greeting = computed(() => {
  const hour = now.value.getHours();
  if (hour < 5) return '夜深了';
  if (hour < 9) return '早上好';
  if (hour < 12) return '上午好';
  if (hour < 14) return '中午好';
  if (hour < 18) return '下午好';
  return '晚上好';
});

const dateText = computed(() => {
  try {
    return new Intl.DateTimeFormat('zh-CN', { month: 'long', day: 'numeric', weekday: 'long' }).format(now.value);
  } catch {
    return `${now.value.getMonth() + 1}月${now.value.getDate()}日`;
  }
});

function tick() {
  now.value = new Date();
}

onMounted(() => {
  tick();
  // 对齐整秒，避免分钟切换时延迟跳动。
  timer = window.setInterval(tick, 1000);
});

onBeforeUnmount(() => {
  if (timer) window.clearInterval(timer);
});
</script>

<style scoped>
.clock {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
}

.clock-time {
  display: flex;
  align-items: baseline;
  color: var(--text);
  font-family: var(--font-desktop);
  font-size: clamp(56px, 8vw, 88px);
  font-weight: 350;
  line-height: 1;
  letter-spacing: -0.045em;
  font-variant-numeric: tabular-nums;
  user-select: none;
}

.clock-colon {
  display: inline-block;
  margin: 0 0.03em;
  transform: translateY(-0.055em);
  color: inherit;
  opacity: 0.74;
}

.clock-colon-seconds {
  font-size: 0.38em;
  margin-left: 0.1em;
  opacity: 0.46;
}

.clock-seconds {
  margin-left: 0.04em;
  font-size: 0.38em;
  font-weight: 420;
  letter-spacing: -0.02em;
  opacity: 0.72;
}

.clock-meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
  margin: 0;
  color: var(--text-soft);
  font-size: 16px;
  font-weight: 500;
  letter-spacing: -0.005em;
}

.clock-dot {
  width: 3px;
  height: 3px;
  border-radius: 50%;
  background: var(--faint);
}

</style>
