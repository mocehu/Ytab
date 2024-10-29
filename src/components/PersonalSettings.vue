<template>
  <div>
    <a-flex vertical gap="small" justify="center">
      <a-button type="primary" @click="addSetting" style="width: fit-content;">新增设置</a-button>

      <a-list
          item-layout="horizontal"
          :data-source="settings"
          v-if="settings.length"
      >
        <template #renderItem="{ item }">
          <a-list-item>
            <a-list-item-meta :title="item.desc " :description="item.key "/>
            <div>{{ item.value }}</div>
            <template #actions>
              <a-button type="primary" @click="editSetting(item)">编辑</a-button>
              <a-button type="primary" danger @click="deleteSetting(item.id)">删除</a-button>
            </template>
          </a-list-item>
        </template>
      </a-list>

    </a-flex>

    <!-- 编辑/添加设置的模态框 -->
    <a-modal :open="isEditing" title="新增/编辑设置项" @cancel="closeEditModal" @ok="handleEdit">
      <a-flex vertical gap="small">
        <span>键名</span>
        <a-input v-model:value="currentSetting.key" placeholder="键名"/>
        <span>值</span>
        <a-input v-model:value="currentSetting.value" placeholder="值"/>
        <span>描述</span>
        <a-input v-model:value="currentSetting.desc" placeholder="描述"/>
      </a-flex>
    </a-modal>
  </div>
</template>

<script setup>
import {onMounted, ref} from 'vue';
import {Empty, List, Input, Modal, Button, message} from 'ant-design-vue';
import axios from "axios";

const open = ref(false);
const settings = ref([]);
const isEditing = ref(false);
const currentSetting = ref({desc: '', id: null, key: '', value: ''});

onMounted(() => {
  fetchSettings();
});


// 模拟从 API 获取设置项
const fetchSettings = async () => {
  try {
    const response = await axios.get('/settings');
    settings.value = response.data.data;
  } catch (error) {
    message.error('获取设置项失败', error);
  }
};

// 新增设置
const addSetting = () => {
  currentSetting.value = {desc: '', id: null, key: '', value: ''};
  isEditing.value = true;
};


const handleEdit = async () => {
  if (currentSetting.value.id) {
    await axios.put(`/settings/${currentSetting.value.key}`, currentSetting.value);
  } else {
    await axios.post('/settings', currentSetting.value);
  }
  closeEditModal();
  await fetchSettings();
};

// 编辑设置
const handleEditx = () => {
  if (currentSetting.value.id) {
    // 更新已有的设置
    const index = settings.value.findIndex(item => item.id === currentSetting.value.id);
    if (index !== -1) {
      settings.value[index].value = currentSetting.value.value;
      settings.value[index].desc = currentSetting.value.desc;
    }
  } else {
    // 添加新设置
    settings.value.push({...currentSetting.value});
  }
  closeEditModal();
};

// 删除设置
const deleteSetting = (id) => {
  settings.value = settings.value.filter(item => item.id !== id);
};

// 编辑设置项
const editSetting = (item) => {
  currentSetting.value = {...item};
  isEditing.value = true;
};

// 关闭编辑模态框
const closeEditModal = () => {
  currentSetting.value = {desc: '', id: null, key: '', value: ''};
  isEditing.value = false;
};

// 取消操作
const handleCancel = () => {
  currentSetting.value = {desc: '', id: null, key: '', value: ''};
  open.value = false;
};
</script>

<style scoped>
</style>
