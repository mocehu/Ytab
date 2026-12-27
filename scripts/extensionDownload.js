import { readFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { build } from 'vite'
import { zipSync } from 'fflate'

const fileName = 'downloads/Y-Tab-extension.zip'

// 两种扩展构建共用资源清单，避免把产品入口、预览图和下载包本身装进扩展。
export function extensionAssets(withHistory = false) {
  let publicDir
  return {
    name: 'ytab-extension-assets',
    configResolved(config) {
      publicDir = config.publicDir
    },
    async generateBundle() {
      const wallpapers = await readdir(join(publicDir, 'wallpapers'))
      const files = [
        'manifest.json', 'capture.html', 'capture.js', 'favicon.ico', 'ytab_logo.png', 'icon.svg', 'pwa-192x192.png', 'pwa-512x512.png',
        ...wallpapers.filter(name => name.endsWith('.svg')).map(name => 'wallpapers/' + name),
      ]
      for (const fileName of files) {
        let source = await readFile(join(publicDir, fileName))
        if (withHistory && fileName === 'manifest.json') {
          const manifest = JSON.parse(source)
          manifest.optional_permissions.push('history')
          source = JSON.stringify(manifest, null, 2)
        }
        this.emitFile({ type: 'asset', fileName, source })
      }
    },
  }
}

// 在内存中构建，不写入当前可能由浏览器加载的扩展目录。
async function packageExtension() {
  const { output } = await build({
    mode: 'extension',
    build: { write: false },
    define: { 'process.env.NODE_ENV': '"production"' },
    logLevel: 'error',
  })
  const files = {}
  for (const item of output) {
    files[item.fileName] = Buffer.from(item.type === 'chunk' ? item.code : item.source)
  }
  return zipSync(files)
}

export function extensionDownload() {
  return {
    name: 'ytab-extension-download',
    async generateBundle() {
      this.emitFile({ type: 'asset', fileName, source: await packageExtension() })
    },
    configureServer(server) {
      let cached
      server.watcher.on('all', () => { cached = undefined })
      server.middlewares.use(server.config.base + fileName, async (req, res, next) => {
        if (req.method !== 'GET' && req.method !== 'HEAD') return next()
        try {
          cached ??= packageExtension()
          const zip = await cached
          res.setHeader('Content-Type', 'application/zip')
          res.setHeader('Content-Disposition', 'attachment; filename="Y-Tab-extension.zip"')
          res.setHeader('Content-Length', zip.length)
          res.end(zip)
        } catch (error) {
          cached = undefined
          next(error)
        }
      })
    },
  }
}
