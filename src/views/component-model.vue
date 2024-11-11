<template>
  <transition-group
    name="move"
    tag="div"
    class="parent"
    :style="{ gridTemplateRows: `repeat(${rowCount}, 125px)` }"
  >
    <div
      v-for="(item, index) in groupByID"
      :key="item.id"
      class="box"
      :style="{
        gridArea: boxes[index].gridArea,
      }"
      @click="openUrl(item.url)"
      @dragstart="dragstart($event, index)"
      @dragenter="dragenter($event, index)"
      @dragend="dragend"
      @dragover="dragover"
    >
      <box-content :item="item" />
    </div>
  </transition-group>
</template>

<script setup>
import { ref, onMounted, onBeforeUnmount, watch } from "vue";
import * as home from "@/api/home/index";
import boxContent from "@/components/boxContent.vue";
import { openUrl } from "@/utils/link";
const props = defineProps(["groupID"]);
const emit = defineEmits(["changeModel"]);
const groupByID = ref([]);
const boxes = ref([
  { gridArea: "1 / 3 / 2 / 5" },
  { gridArea: "1 / 1 / 3 / 3" },
  { gridArea: "1 / 5 / 2 / 6" },
  { gridArea: "1 / 6 / 3 / 8" },
  { gridArea: "1 / 8 / 3 / 9" },
  { gridArea: "2 / 3 / 4 / 4" },
  { gridArea: "2 / 4 / 3 / 5" },
  { gridArea: "2 / 5 / 3 / 6" },
  { gridArea: "3 / 1 / 4 / 3" },
  { gridArea: "3 / 4 / 4 / 5" },
  { gridArea: "3 / 5 / 4 / 6" },
  { gridArea: "3 / 6 / 4 / 8" },
  { gridArea: "3 / 8 / 5 / 9" },
  { gridArea: "4 / 1 / 5 / 2" }
]);
const rowCount = ref(0);
const dragIndex = ref(0);

// 获取组件组
const getGroupByID = async (id) => {
  const res = await home.getGroupByID(id);
  groupByID.value = res.data;
};

// 计算行数
const maxFirstNumber = () => {
  rowCount.value =
    Math.max(
      ...boxes.value.map((box) => parseInt(box.gridArea.split(" / ")[0]))
    ) + 1;
};


// 拖拽
function dragstart(e, index) {
  e.stopPropagation();
  dragIndex.value = index;
  setTimeout(() => {
    e.target.classList.add("moveing");
    e.target.style.opacity = 0;
  }, 0);
}

function dragenter(e, index) {
  e.preventDefault();
  const id = props.groupByID;
  // 拖拽到原位置时不触发
  if (dragIndex.value !== index) {
    const source = groupByID.value[dragIndex.value];
    groupByID.value.splice(dragIndex.value, 1);
    groupByID.value.splice(index, 0, source);
    // 更新节点位置
    dragIndex.value = index;
  }
}

function dragover(e) {
  e.preventDefault();
  e.dataTransfer.dropEffect = "move";
}

function dragend(e) {
  e.target.classList.remove("moveing");
  e.target.style.opacity = 1;
}

// 监听视口变化的函数
const handleResize = () => {
  if (window.innerWidth < 1330) {
    emit("changeModel", "card");
  }
};

watch(
  () => props.groupID,
  (newVal) => {
    getGroupByID(newVal);
  }
);

onMounted(() => {
  getGroupByID(props.groupID);
  // 组件挂载时添加 resize 事件监听器
  window.addEventListener("resize", handleResize);
  // 初始检查一次
  handleResize();
  maxFirstNumber();
});

// 组件销毁时移除 resize 事件监听器
onBeforeUnmount(() => {
  window.removeEventListener("resize", handleResize);
});
</script>
<style scoped lang="less">
.parent {
  display: grid;
  grid-template-columns: repeat(8, 125px);
  grid-gap: 40px;
  width: 100%;
}

.box {
  text-align: center;
  cursor: pointer;
  transition: all 0.2s;
}
.box:hover {
  transform: scale(1.05);
}

.move-move,
.move-enter-active,
.move-leave-active {
  transition: all 0.2s ease;
}
</style>
