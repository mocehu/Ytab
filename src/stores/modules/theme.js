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
      isFrostedGlass: false,
      isDarkTheme: false,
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
        this.isDarkTheme = false;
        body.classList.remove("dark");
        body.classList.add("light");
      } else {
        this.theme.algorithm = theme.darkAlgorithm;
        this.isDarkTheme = true;
        body.classList.add("dark");
        body.classList.remove("light");
      }
    },
    changeBackgroundImage(image) {
      const body = document.body;
      if (image) {
        body.style.background = `url(${image}) no-repeat center center / cover`;
        this.isFrostedGlass = true;
      } else {
        body.style.background = "";
        this.isFrostedGlass = false;
      }
    },
  },
});

export default useThemeStore;
