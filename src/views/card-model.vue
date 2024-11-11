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
          :url="url"
          :draggable="true"
          @edit="editUrl(url)"
          @delete="deleteUrl(url)"
          @dragstart="dragstart($event, index)"
          @dragenter="dragenter($event, index, group.id)"
          @dragend="dragend"
          @dragover="dragover"
        />
        <a-avatar
          :key="group.id"
          shape="square"
          :size="60"
          @click="addUrl(group.id)"
          style="background-color: rgba(0, 0, 0, 0.2)"
          class="add-icon aa"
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
  setTimeout(() => {
    e.target.classList.add("moveing");
    e.target.parentElement.style.opacity = 0;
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
  }
}

function dragover(e) {
  e.preventDefault();
  e.dataTransfer.dropEffect = "move";
}

function dragend(e) {
  e.target.classList.remove("moveing");
  e.target.parentElement.style.opacity = 1;
}
</script>

<style scoped>
.ant-card {
  min-width: 360px;
}
.icon_group_card {
  box-shadow: 0 10px 20px 4px rgba(0, 0, 0, 0.05);
  min-width: 360px;
}

.container {
  position: relative;
  padding: 0;
  width: 100%;
  height: 100%;
  max-width: 100vw;
  display: grid;
  grid-template-columns: repeat(12, 1fr);
  gap: 2.4vw;
}

@media (min-width: 2560px) { 
  .grid-container {
    grid-template-columns: repeat(8, 1fr); 
  }
}

@media (max-width: 1320px) {
  .container {
    grid-template-columns: repeat(8, 1fr);
    gap: 5vw;
  }
}

@media (max-width: 900px) {
  .container {
    grid-template-columns: repeat(6, 1fr);
    gap: 5vw;
  }
}

@media (max-width: 600px) {
  .container {
    grid-template-columns: repeat(4, 1fr);
    gap: 5vw;
  }
}

@media (max-width: 480px) {
  .container {
    grid-template-columns: repeat(3, 1fr);
    gap: 8vw;
  }
  .add-icon {
    margin: 0 0 3.2vw 3.2vw;
  }
}

@media (max-width: 380px) {
  .container {
    grid-template-columns: repeat(2, 1fr);
    gap: 2.4vw;
  }
  .add-icon {
    margin-left: 12vw;
  }
}

@media (max-width: 200px) {
  .container {
    grid-template-columns: repeat(1, 1fr);
    gap: 2.4vw;
  }
  .add-icon {
    margin-left: 31vw;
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
