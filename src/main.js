import './assets/main.css'
import Antd from 'ant-design-vue';

import { createApp } from 'vue'
import App from './App.vue'
import { createPinia } from 'pinia'
import './styles/index.less';
const pinia = createPinia()

const app = createApp(App);
app.use(Antd).use(pinia).mount('#app');