// 防抖函数：delay 是防抖等待的时间
function debounce(func, delay) {
    let timeout;
    return function (...args) {
      clearTimeout(timeout);
      timeout = setTimeout(() => func.apply(this, args), delay);
    };
}
  

export { debounce };
