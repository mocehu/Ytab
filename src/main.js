import './assets/main.css'
import Antd from 'ant-design-vue';
import { createApp } from 'vue'
import App from './App.vue'
import 'ant-design-vue/dist/reset.css';

// const baseURL = `${window.location.protocol}//${window.location.host}/web_tab`;
// console.log(baseURL)
// axios.defaults.baseURL = baseURL;

const app = createApp(App);
app.use(Antd).mount('#app');