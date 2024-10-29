<template>
  <a-carousel autoplay>
    <div><a-image
          src="https://s1.xiaomiev.com/activity-outer-assets/0328/images/su7/su7_1.jpg"
          :preview="false"
        /></div>
    <div><h3>2</h3></div>
    <div><h3>3</h3></div>
    <div><h3>4</h3></div>
  </a-carousel>
</template>

<script setup>
import { ref } from 'vue';
const img_urls = ref([]);
</script>

<style scoped>
/* For demo */
:deep(.slick-slide) {
  text-align: center;
  height: 300px;
  width: 50%;
  line-height: 160px;
  background: #364d79;
  overflow: hidden;
  border-radius: 10px;
}
:deep(.slick-slide h3) {
  color: #fff;
}
</style>
