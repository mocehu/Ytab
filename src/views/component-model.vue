<template>
  <div>
    <a-space>
      <a-button type="primary" @click="saveLayout">保存布局到本地</a-button>
      <a-button type="primary" @click="loadLayout">加载本地布局</a-button>
    </a-space>
    <VueDraggable
      ref="el"
      v-model="local_layout"
      :animation="250"
      ghostClass="ghost"
      class="app_grid"
    >
      <div
        v-for="component in local_layout"
        :key="component.id"
        :class="['app_item', component.sizeClass]"
      >
        <div
          v-if="component.isFolder"
          class="icon_folder"
          :class="component.folderClass"
        >
          <div class="app_mini_icon" v-for="n in 3" :key="n"></div>
        </div>
      </div>
    </VueDraggable>
  </div>
</template>

<script setup>
import { ref, onMounted } from "vue";
import { VueDraggable } from "vue-draggable-plus";

const local_layout = ref([]);
const layout = ref([
  {
    id: 1,
    sizeClass: "icon_size_1_2 icon_folder_1_2",
    isFolder: true,
    folderClass: "icon_folder_1_2",
  },
  {
    id: 2,
    sizeClass: "icon_size_2_1 icon_folder_2_1",
    isFolder: true,
    folderClass: "icon_folder_2_1",
  },
  { id: 3, sizeClass: "icon_size_2_2" },
  {
    id: 4,
    sizeClass: "icon_size_1_2 icon_folder_1_2",
    isFolder: true,
    folderClass: "icon_folder_1_2",
  },
  { id: 5, sizeClass: "icon_size_2_4" },
  {
    id: 6,
    sizeClass: "icon_size_1_2 icon_folder_1_2",
    isFolder: true,
    folderClass: "icon_folder_1_2",
  },
  { id: 7, sizeClass: "" },
  { id: 8, sizeClass: "" },
]);

const saveLayout = () => {
  localStorage.setItem("layout", JSON.stringify(local_layout.value));
  alert("Layout saved!");
};

const loadLayout = () => {
  const savedLayout = localStorage.getItem("layout");
  if (savedLayout) {
    local_layout.value = JSON.parse(savedLayout);
    if (local_layout.value.length !== layout.value.length) {
      local_layout.value = layout.value;
    }
  } else {
    alert("No saved layout found.");
    local_layout.value = layout.value;
  }
};

onMounted(() => {
  loadLayout(); // 初次加载时调用
});
</script>

<style scoped>
.app_grid {
  --icon-radius: 30px;
  --icon-size: 100px;
  --icon-gap-x: 40px;
  --icon-gap-y: 40px;
  width: 100%;
  height: fit-content;
  position: relative;
  display: grid;
  user-select: none;
  grid-template-columns: repeat(8, var(--icon-size));
  grid-template-rows: repeat(8, var(--icon-size));
  grid-gap: var(--icon-gap-x) var(--icon-gap-y);
  justify-content: center;
  padding-top: 2vh;
  padding-bottom: 50px;
  grid-auto-flow: dense;
}

.app_item {
  border-radius: var(--icon-radius);
  width: var(--icon-size);
  height: var(--icon-size);

  background: rgba(0, 0, 0, 0.1);
  box-shadow: 0px 4px 10px rgba(0, 0, 0, 0.2),
    inset 0px 0px 0px 1px rgba(0, 0, 0, 0.5),
    inset 0px 0px 0px 2px rgba(255, 255, 255, 0.3);
  backdrop-filter: blur(100px) contrast(1.2) brightness(1.2);
}

.icon_size_2_4 {
  grid-column: span 4;
  grid-row: span 2;
  width: calc(var(--icon-size) * 4 + var(--icon-gap-y) * 3);
  height: calc(var(--icon-size) * 2 + var(--icon-gap-x));
}

.icon_size_2_2 {
  grid-column: span 2;
  grid-row: span 2;
  width: calc(var(--icon-size) * 2 + var(--icon-gap-y) * 1);
  height: calc(var(--icon-size) * 2 + var(--icon-gap-x));
}

.icon_size_1_2 {
  grid-column: span 2;
  width: calc(var(--icon-size) * 2 + var(--icon-gap-y) * 1);
  height: var(--icon-size);
}

.icon_size_2_1 {
  grid-row: span 2;
  width: var(--icon-size);
  height: calc(var(--icon-size) * 2 + var(--icon-gap-x) * 1);
}

.icon_folder {
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 10px;
}

.icon_folder_2_1 {
  display: flex;
  justify-content: center;
  align-items: center;
  flex-direction: column;
}

.icon_folder_1_2 {
  display: flex;
  justify-content: center;
  align-items: center;
  flex-direction: row;
}

.app_mini_icon {
  background-color: rgba(0, 0, 0, 0.2);
  border-radius: 30%;
  width: calc(var(--icon-size) * 2 / 3 - 10px);
  height: calc(var(--icon-size) * 2 / 3 - 10px);
}

/* 屏幕宽度小于1200px时，将列和行重复数量设为6 */
@media (max-width: 1200px) {
  .app_grid {
    grid-template-columns: repeat(6, var(--icon-size));
    grid-template-rows: repeat(6, var(--icon-size));
  }
}

/* 屏幕宽度小于800px时，将列和行重复数量设为4 */
@media (max-width: 800px) {
  .app_grid {
    grid-template-columns: repeat(4, var(--icon-size));
    grid-template-rows: repeat(4, var(--icon-size));
  }
}

/* 屏幕宽度小于500px时，将列和行重复数量设为2 */
@media (max-width: 500px) {
  .app_grid {
    grid-template-columns: repeat(2, var(--icon-size));
    grid-template-rows: repeat(2, var(--icon-size));
  }
}

@media (max-width: 430px) {
  .app_grid {
    --icon-radius: 3vw;
    --icon-size: 16vw;
    --icon-gap-x: 8vw;
    --icon-gap-y: 8vw;
  }
}

</style>
