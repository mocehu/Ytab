// 创建用户相关的小仓库 user
import { defineStore } from 'pinia';
import { theme } from 'ant-design-vue';
const useThemeStore = defineStore('Theme', {
  state: () => {
    return {
      theme: {
          token: {
            borderRadiusLG: 16,
            colorPrimary: '#1677ff',
          },
          algorithm: theme.defaultAlgorithm
      }
    };
  }
});

export default useThemeStore;
