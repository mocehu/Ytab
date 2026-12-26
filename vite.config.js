import { fileURLToPath, URL } from 'node:url'

import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
// 使用插件提供的 CommonJS 入口，避免 Node 22 加载 ESM 包时无法调用 workbox-build。
import { VitePWA } from 'vite-plugin-pwa/dist/index.cjs';

export default defineConfig({
  plugins: [
    vue(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.ico', 'icon.svg'],
      manifest: {
        name: 'Y-Tab',
        short_name: 'Y-Tab',
        description: '本地优先的书签桌面与起始页',
        lang: 'zh-CN',
        theme_color: '#4b78f5',
        background_color: '#f4f7fd',
        display: 'standalone',
        icons: [
          {
            src: 'icon.svg',
            sizes: 'any',
            type: 'image/svg+xml',
            purpose: 'any'
          },
          {
            src: 'pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png'
          },
          {
            src: 'pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png'
          },
          {
            src: 'pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable'
          }
        ]
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
        // 页面加载失败后主动淘汰不透明图标响应；见 public/icon-cache-control.js。
        // 相对路径随部署目录（例如 GitHub Pages 的 /Ytab/）解析，不能指向站点根目录。
        importScripts: ['icon-cache-control.js'],
        runtimeCaching: [
          {
            // 图标接口响应跨域且通常不提供 CORS，交给 Service Worker 缓存原始响应；
            // 页面仍以普通 <img> 加载，无需读取响应内容。
            urlPattern: /^https:\/\/(?:a\.favicon\.im\/|icon\.horse\/|icons\.duckduckgo\.com\/ip3\/|www\.google\.com\/s2\/favicons(?:\?|$)|t\d+\.gstatic\.com\/faviconV2(?:\?|$))/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'ytab-site-icons-v1',
              cacheableResponse: { statuses: [0, 200] },
              expiration: {
                maxEntries: 300,
                maxAgeSeconds: 7 * 24 * 60 * 60,
              },
            },
          },
        ],
      }
    })
  ],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url))
    }
  }
})
