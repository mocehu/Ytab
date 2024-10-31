import './assets/main.css'
import Antd from 'ant-design-vue';

import { createApp } from 'vue'
import App from './App.vue'
import { createPinia } from 'pinia'
import './styles/index.less';
import { ConfigProvider } from 'ant-design-vue';
const pinia = createPinia()
// const baseURL = `${window.location.protocol}//${window.location.host}/web_tab`;
// console.log(baseURL)
// axios.defaults.baseURL = baseURL;

const app = createApp(App);
app.use(Antd).use(pinia).component(ConfigProvider.name, ConfigProvider).mount('#app');