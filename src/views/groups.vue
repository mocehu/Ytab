<template>
  <!--  <a-card>-->
  <a-flex gap="large" vertical>
    <a-flex justify='space-between' align="center">
      <a-typography-title>网址导航</a-typography-title>
      <Clock/>
    </a-flex>


    <a-input-search
        v-model:value="searchValue"
        placeholder="输入搜索内容"
        enter-button
        size="large"
        :allow-clear="true"
        @search="onSearch"
    />

    <a-card v-if="searchValue.length > 0" class="search_card">
      <h2>搜索结果</h2>

      <a-flex wrap="wrap" gap="large">
        <AppIcon
            v-for="url in searchResults"
            :key="url.id"
            :url="url.url"
            :icon="url.icon"
            :name="url.name"
            :desc="url.desc"
            @edit="editUrl(url)"
            @delete="deleteUrl(url.id)"
        />
      </a-flex>

      <p v-if="searchResults.length === 0">没有找到匹配的内容。</p>
    </a-card>


    <a-card v-for="group in groups"
            :key="group.id"
            :title="group.name">

      <a-flex wrap="wrap" gap="large">
        <AppIcon
            v-for="url in filteredUrlsByGroup(group.id)"
            :key="url.id"
            :url="url.url"
            :icon="url.icon"
            :name="url.name"
            :desc="url.desc"
            @edit="editUrl(url)"
            @delete="deleteUrl(url.id)"
        />
        <a-avatar shape="square" :size="64" @click="addUrl(group.id)">
          <PlusCircleOutlined/>
          添加
        </a-avatar>
      </a-flex>
    </a-card>
  </a-flex>
  <a-modal v-model:open="isModalVisible" title="添加/编辑网址" @ok="handleOk" @cancel="handleCancel">

    <a-form :model="urlForm" ref="urlFormRef">
      <a-form-item
          label="网址"
          :rules="[{ required: true, message: '网址是必填项' }]"
      >
        <a-input v-model:value="urlForm.url"/>
      </a-form-item>
      <a-form-item
          label="名称"
          :rules="[{ required: true, message: '名称是必填项' }]"
      >
        <a-input v-model:value="urlForm.name"/>
      </a-form-item>
      <a-form-item
          label="描述"
      >
        <a-input v-model:value="urlForm.desc"/>
      </a-form-item>
      <a-form-item label="图标">
        <a-flex gap="small" horizontal>
          <a-input v-model:value="urlForm.icon"/>
          <a-button type="primary" @click="fetchIcon">自动获取</a-button>
        </a-flex>
      </a-form-item>

      <a-form-item
          label="分类"
          :rules="[{ required: true, message: '分类是必填项' }]"
      >
        <a-select v-model:value="urlForm.group_id">
          <a-select-option v-for="group in groups" :key="group.id" :value="group.id">
            {{ group.name }}
          </a-select-option>
        </a-select>
      </a-form-item>
    </a-form>

  </a-modal>
  <!--  </a-card>-->
</template>

<script>
import AppIcon from '@/components/AppIcon.vue';
import axios from 'axios';
import Clock from "@/components/Clock.vue";
import {PlusCircleOutlined} from '@ant-design/icons-vue';

export default {
  components: {Clock, AppIcon},
  data() {
    return {
      PlusCircleOutlined,
      isModalVisible: false,
      searchValue: '', // 搜索值
      searchResults: [],
      groups: [], // 存储分组
      urlsByGroup: {}, // 根据分组ID存储网址数据
      urls: [],
      urlForm: {
        url: '',
        name: '',
        icon: '',
        group_id: null,
        desc: ''
      },
    };
  },
  created() {
    this.fetchGroups();
  },
  watch: {
    searchValue: {
      immediate: true,
      handler(newValue) {
        this.performSearch(newValue);
      },
    },
  },
  methods: {
    async performSearch(value) {
      if (!value) {
        this.searchResults = []; // 如果没有输入，清空结果
        return;
      }

      try {
        const response = await axios.get(`/urls/search?query=${value}`);
        if (response.data.code === 200) {
          this.searchResults = response.data.data; // 更新搜索结果
        } else {
          this.searchResults = []; // 如果查询失败，清空结果
        }
      } catch (error) {
        console.error('搜索失败:', error);
        this.searchResults = []; // 出现错误时清空结果
      }
    },

    // 获取分组信息
    async fetchGroups() {
      try {
        const response = await axios.get('/groups');
        this.groups = response.data.data;
        this.groups.forEach(group => {
          this.fetchUrlsByGroup(group.id);
        });
      } catch (error) {
        console.error('获取分组失败', error);
      }
    },

    // 根据分组ID获取URL
    async fetchUrlsByGroup(group_id) {
      try {
        const response = await axios.get(`/urls/group/${group_id}`);
        this.urlsByGroup[group_id] = response.data.data;
      } catch (error) {
        console.error(`获取分组 ${group_id} 的网址失败`, error);
      }
    },

    // 根据分组ID过滤出相关网址
    filteredUrlsByGroup(group_id) {
      return this.urlsByGroup[group_id] || [];
    },

    addUrl(group_id) {
      this.urlForm = {id: null, url: '', name: '', icon: '', group_id: group_id};
      this.isModalVisible = true;
    },
    editUrl(url) {
      this.urlForm = {...url};
      this.isModalVisible = true;
    },
    async handleOk() {
      if (this.urlForm.id) {
        await axios.put(`/urls/${this.urlForm.id}`, this.urlForm);
      } else {
        await axios.post('/urls', this.urlForm);
      }
      this.isModalVisible = false;
      this.fetchGroups();
    },
    handleCancel() {
      this.isModalVisible = false;
    },
    async deleteUrl(id) {
      await axios.delete(`/urls/${id}`);
      this.fetchGroups();
    },
    async fetchIcon() {
      const url = this.urlForm.url; // 获取用户输入的网址
      if (!url) {
        this.$message.error('请先输入网址');
        return;
      }

      try {
        const response = await axios.post('/get_url_icon', {url});
        if (response.data.code === 200 && response.data.data !== "") {
          this.urlForm.icon = response.data.data; // 设置图标地址
        } else {
          this.$message.error('获取图标失败: ' + response.data.msg);
        }
      } catch (error) {
        this.$message.error('获取图标失败: ' + error.message);
      }
    },

    async onSearch(value) {
      this.searchValue = value;
      if (!value) {
        this.searchResults = []; // 如果没有输入，清空结果
        return;
      }

      try {
        const response = await axios.get(`/urls/search?query=${value}`);
        if (response.data.code === 200) {
          this.searchResults = response.data.data; // 更新搜索结果
        } else {
          this.$message.error('搜索失败: ' + response.data.msg);
          this.searchResults = [];
        }
      } catch (error) {
        this.$message.error('搜索失败: ' + error.message);
        this.searchResults = [];
      }
    },
  },
}
</script>

<style scoped>

</style>


