// 创建用户相关的小仓库 user
import { defineStore } from "pinia";
import { theme } from "ant-design-vue";
import * as home from "@/api/home/index";
const useThemeStore = defineStore("Theme", {
  state: () => {
    return {
      theme: {
        token: {
          borderRadiusLG: 16,
          colorPrimary: "#1677ff",
        },
        algorithm: theme.defaultAlgorithm,
      },
    };
  },
  actions: {
    async getColorPrimary() {
      const res = await home.getSettingByKey("themeColor_model");
      this.theme.token.colorPrimary = res.data.value;
    },
    changeTheme(color) {
      const body = document.body;
      if (color) {
        this.theme.algorithm = theme.defaultAlgorithm;
        body.classList.remove("dark");
        body.classList.add("light");
      } else {
        this.theme.algorithm = theme.darkAlgorithm;
        body.classList.add("dark");
        body.classList.remove("light");
      }
    },
    changeBackgroundImage(image) {
      const body = document.body;
      body.style.backgroundImage = `url(${image})`;
    },
  },
});

export default useThemeStore;
