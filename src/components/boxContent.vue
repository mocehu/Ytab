<template>
  <div
    ref="boxContent"
    class="box-content"
    :style="{
      padding: boxSize === '1x1' ? '0' : '16px',
      background: backgroundColor,
    }"
    @dragend="dragEnd"
  >
    <div v-if="boxSize === '2x1' || boxSize === '2x2'" class="box-header">
      <a-avatar shape="square" :size="100" :src="props.item.icon">{{ props.item.name }}</a-avatar>
      <span style="font-size: 24px">{{ props.item.name }}</span>
    </div>
    <div v-if="boxSize === '1x2'" class="box-header-column">
      <a-avatar
        shape="square"
        :size="100"
        style="min-height: 100px"
        :src="props.item.icon"
      >{{ props.item.name }}</a-avatar>
      <a-popover>
        <template #content>
          <span>{{ props.item.name }}</span>
        </template>
        <span style="font-size: 24px; width: 24px">{{ props.item.name.slice(0, 5) }}</span>
      </a-popover>
    </div>
    <a-avatar
      v-if="boxSize === '1x1'"
      shape="square"
      :size="125"
      :src="props.item.icon"
    >{{ props.item.name }}</a-avatar>
    <span v-if="boxSize === '2x2'" style="font-size: 24px">{{ props.item.description }}</span>
  </div>
</template>

<script setup>
import { defineProps, onMounted, ref } from "vue";
import ColorThief from "colorthief";

const props = defineProps(["item"]);
const emit = defineEmits(["stopRefresh"]);
const boxContent = ref(null);
const boxSize = ref("");
const backgroundColor = ref("transparent"); // 新增一个响应式变量用于存储背景色

// 计算组件大小
const computeBoxSize = () => {
  const box = boxContent.value.parentElement;
  console.log(box);
  if (box) {
    const w = box.offsetWidth;
    const h = box.offsetHeight;
    if (w > 270 && h > 270) {
      boxSize.value = "2x2";
    } else if (w < 130 && h > 270) {
      boxSize.value = "1x2";
    } else if (w > 270 && h < 130) {
      boxSize.value = "2x1";
    } else if (w < 140 && h < 140) {
      boxSize.value = "1x1";
    }
  }
};

// 获取并设置背景色
const setBackground = async (url) => {
  try {
    const bgc = await new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = "Anonymous";
      img.src = url;
      img.onload = () => {
        const colorThief = new ColorThief();
        const color = colorThief.getColor(img);
        resolve(`${color[0]}, ${color[1]}, ${color[2]}`);
      };
      img.onerror = () => {
        reject(new Error("Image loading failed"));
      };
    });

    backgroundColor.value =
    boxSize.value === "1x1" ? "transparent" : `rgba(${bgc}, 1)`;
  } catch (error) {
    backgroundColor.value = "transparent"; 
  }
};


const dragEnd = () => {
  computeBoxSize();
};

onMounted(() => {
  computeBoxSize();
  setBackground(props.item.icon);
});
</script>

<style scoped lang="less">
.box-content {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  border-radius: 10px;
  width: 100%;
  height: 100%;
  .box-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .box-header-column {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-direction: column;
    height: 100%;
  }
}
</style>
