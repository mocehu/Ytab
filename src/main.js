import './assets/main.css'
import Antd from 'ant-design-vue';
import { createApp } from 'vue'
import App from './App.vue'
import 'ant-design-vue/dist/reset.css';
import axios from 'axios';
axios.defaults.baseURL = 'http://192.168.2.83:8070/web_tab'; // 替换为你的后端接口地址

// const baseURL = `${window.location.protocol}//${window.location.host}/web_tab`;
// console.log(baseURL)
// axios.defaults.baseURL = baseURL;

const app = createApp(App);
app.use(Antd).mount('#app');


