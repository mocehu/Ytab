<template>
  <a-card v-for="group in props.groups" :key="group.id" class="icon_group_card">
    <a-flex gap="large" vertical>
      <a-typography-title :level="3">{{ group.name }}</a-typography-title>
      <transition-group
        name="move"
        tag="a-flex"
        wrap="wrap"
        gap="40"
        class="container"
      >
        <AppIcon
          v-for="(url, index) in filteredUrlsByGroup(group.id)"
          :key="url.id"
          :url="url.url"
          :icon="url.icon"
          :name="url.name"
          :description="url.description"
          :cardOpacity="cardOpacity"
          :gutter="40"
          :draggable="true"
          @edit="editUrl(url)"
          @delete="deleteUrl(url)"
          @dragstart="dragstart($event, index)"
          @dragenter="dragenter($event, index, group.id)"
          @dragend="dragend"
          @dragover="dragover"
        />
        <a-avatar
          shape="square"
          :size="60"
          @click="addUrl(group.id)"
          style="background-color: rgba(0, 0, 0, 0.2)"
          class="add-icon"
        >
          添加
        </a-avatar>
      </transition-group>
    </a-flex>
  </a-card>
</template>

<script setup>
import { ref } from "vue";
import AppIcon from "@/components/AppIcon.vue";
const props = defineProps(["groups", "urlsByGroup"]);
const emit = defineEmits(["addUrl", "deleteUrl", "editUrl"]);
const dragIndex = ref(0);
const cardOpacity = ref(1);
// Perform search
const editUrl = (url, search = "") => {
  emit("editUrl", url, search);
};

const filteredUrlsByGroup = (group_id) => {
  return props.urlsByGroup[group_id] || [];
};

const addUrl = (group_id) => {
  emit("addUrl", group_id);
};

const deleteUrl = (id) => {
  emit("deleteUrl", id);
};
// 拖拽

function dragstart(e, index) {
  e.stopPropagation();
    dragIndex.value = index;
  cardOpacity.value = 0;
  setTimeout(() => {
      e.target.classList.add("moveing");
      e.target.style.opacity = 0;
  }, 0);
}

function dragenter(e, index, id) {
  e.preventDefault();
  // 拖拽到原位置时不触发
  if (dragIndex.value !== index) {
    const source = filteredUrlsByGroup(id)[dragIndex.value];
    filteredUrlsByGroup(id).splice(dragIndex.value, 1);
    filteredUrlsByGroup(id).splice(index, 0, source);
    // 更新节点位置
    dragIndex.value = index;
    // console.log('拖拽完成', filteredUrlsByGroup(id));
  }
}

function dragover(e) {
  e.preventDefault();
  e.dataTransfer.dropEffect = "move";
}

function dragend(e) {
    cardOpacity.value = 1;
    e.target.classList.remove("moveing");
    e.target.style.opacity = 1; 
}
</script>

<style scoped>
.icon_group_card {
  box-shadow: 0 10px 20px 4px rgba(0, 0, 0, 0.05);
  min-width: 360px;
}

.container {
  position: relative;
  padding: 0;
  width: 100%;
  height: 100%;
  display: grid;
  grid-template-columns: repeat(12, 1fr);
  gap: 2.4vw;
}
/* 针对小屏幕的自适应布局 */
@media (max-width: 768px) {
  .container {
    grid-template-columns: repeat(6, 1fr); /* 小屏幕使用 6 列 */
    gap: 5vw; /* 调整 gap */
  }
  
}

/* 针对更小屏幕（例如手机） */
@media (max-width: 480px) {
  .container {
    grid-template-columns: repeat(3, 1fr); /* 极小屏幕使用 4 列 */
    gap: 8vw; /* 更大的 gap */
  }
  .add-icon {
    margin: 0 0 3.2vw 3.2vw;
  }
}

.moveing {
  opacity: 0;
}

.move-move,
.move-enter-active,
.move-leave-active {
  transition: all 0.2s ease;
}
</style>
