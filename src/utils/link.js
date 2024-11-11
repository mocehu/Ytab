export const openUrl = (url) => {
    let formattedUrl = url;
  
    // 检查网址是否以 http:// 或 https:// 开头
    if (!/^https?:\/\//i.test(formattedUrl)) {
      formattedUrl = `http://${formattedUrl}`; // 默认添加 http://
    }
  
    window.open(formattedUrl, "_blank");
  };