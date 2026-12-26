import 'ant-design-vue/dist/reset.css';
import './assets/main.css';

import {
  Button,
  ConfigProvider,
  Input,
  Modal,
  Popconfirm,
  Popover,
  Slider,
  Switch,
  Upload,
} from 'ant-design-vue';
import { createApp } from 'vue';
import { createPinia } from 'pinia';
import App from './App.vue';

const app = createApp(App);
app.use(createPinia());
const antdComponents = {
  'a-button': Button,
  'a-config-provider': ConfigProvider,
  'a-input': Input,
  'a-modal': Modal,
  'a-popconfirm': Popconfirm,
  'a-popover': Popover,
  'a-slider': Slider,
  'a-switch': Switch,
  'a-upload': Upload,
};
Object.entries(antdComponents).forEach(([name, component]) => app.component(name, component));
app.mount('#app');
