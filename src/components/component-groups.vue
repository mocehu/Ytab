<template>
  <div class="model-groups">
    <a-avatar
      class="user-avatar"
      shape="square"
      src="https://www.baidu.com/favicon.ico"
      >123</a-avatar
    >
    <div class="model-group-container">
      <a-popover
        v-for="group in props.groups"
        :key="group.id"
        class="model-group"
        placement="right"
        @click="handleGroupClick(group.id)"
      >
        <template #content>
          {{ group.name }}
        </template>
        <HomeOutlined />
      </a-popover>
    </div>
  </div>
</template>

<script setup>
import { HomeOutlined } from "@ant-design/icons-vue";
const props = defineProps(["groups"]);
const emit = defineEmits(["handleGroupClick"]);
const handleGroupClick = (id) => {
  emit("handleGroupClick", id);
};
</script>
<style scoped lang="less">
.model-groups {
  position: fixed;
  left: 1.2vw;
  top: 50%;
  transform: translateY(-50%);
  width: 3.2vw;
  min-width: 45px;
  min-height: 550px;
  height: 60vh;
  border-radius: 10px;
  background-color: rgba(105, 104, 107, 0.6);
  z-index: 1000;
  opacity: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 0.4vw;
  transition: all 0.3s;
  .user-avatar {
    width: 36px;
    height: 36px;
    border-radius: 10px;
    margin-bottom: 20px;
  }
  .model-group-container {
    width: 100%;
    min-width: 40px;
    min-height: 480px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: flex-start;
    border-top: 1px solid #212325;
    border-bottom: 1px solid #212325;
    .model-group {
      border-radius: 10px;
      padding: 8px;
      font-size: 20px;
      color: #b8b9bc;
      margin-top: 10px;
    }
    .model-group:hover {
      background-color: #75797d;
      color: #fff;
      cursor: pointer;
    }
  }
}
.model-groups:hover {
  opacity: 1;
}
</style>
