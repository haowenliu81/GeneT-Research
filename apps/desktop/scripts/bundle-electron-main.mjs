#!/usr/bin/env node
// bundle-electron-main.mjs — bundles electron/main.ts and electron/preload.ts
// into self-contained js files in dist/ so the packaged app doesn't need
// node_modules/ or tsx at runtime.
//
// Output:
//   dist/electron-main.mjs    (MJS bundle — entry point for packaged app)
//   dist/electron-preload.js (CJS bundle — loaded via BrowserWindow preload)
//   dist/canvas/canvas-host.js + .css (sandboxed Canvas renderer)
//   dist/canvas/canvas-preload.js (Canvas → Desktop action bridge)
//
// `electron` and `node-pty` are external (provided by the runtime / staged
// separately via stage-native-deps).
import { build } from 'esbuild'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { mkdirSync } from 'node:fs'

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '..')
const distDir = resolve(root, 'dist')
mkdirSync(distDir, { recursive: true })

const mainEntry = resolve(root, 'electron/main.ts')
const mainOut = resolve(distDir, 'electron-main.mjs')
const preloadEntry = resolve(root, 'electron/preload.ts')
const preloadOut = resolve(distDir, 'electron-preload.js')
const canvasDistDir = resolve(distDir, 'canvas')
const canvasHostEntry = resolve(root, 'electron/canvas-host.tsx')
const canvasHostOut = resolve(canvasDistDir, 'canvas-host.js')
const canvasPreloadEntry = resolve(root, 'electron/canvas-preload.ts')
const canvasPreloadOut = resolve(canvasDistDir, 'canvas-preload.js')

mkdirSync(canvasDistDir, { recursive: true })

const external = ['electron', 'node-pty', 'fs']
// Production bundles bake packaged=true so unpackaged `electron .` still
// behaves like a packaged build. Dev bundles (`--dev`) leave the env alone
// so HERMES_DESKTOP_DEV_SERVER / source-tree resolution keep working.
const isDev = process.argv.includes('--dev')
const define = isDev
  ? {}
  : { 'process.env.HERMES_DESKTOP_IS_PACKAGED': JSON.stringify(true) }

// Bundle main.ts → dist/electron-main.mjs
await build({
  entryPoints: [mainEntry],
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
  outfile: mainOut,
  external,
  banner: {
    // Some CommonJS dependencies bundled into this ESM entry (notably
    // TypeScript, used by the Canvas compiler) still read Node's legacy path
    // globals at module initialization time. Electron does not define those
    // globals for an .mjs entry, so provide bundle-scoped equivalents.
    js: [
      "import { createRequire } from 'module';",
      "import { dirname as __pathDirname } from 'node:path';",
      "import { fileURLToPath as __fileURLToPath } from 'node:url';",
      'const require = createRequire(import.meta.url);',
      'const __filename = __fileURLToPath(import.meta.url);',
      'const __dirname = __pathDirname(__filename);',
    ].join(' '),
  },
  define,
  logLevel: 'info',
})
console.log(`bundled ${mainOut}${isDev ? ' (dev)' : ''}`)

// Bundle preload.ts → dist/electron-preload.js
await build({
  entryPoints: [preloadEntry],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node20',
  outfile: preloadOut,
  external,
  define,
  logLevel: 'info',
})
console.log(`bundled ${preloadOut}${isDev ? ' (dev)' : ''}`)

// Build the Canvas host once with the app. Runtime-generated .canvas.tsx files
// are compiled into a tiny CommonJS factory and run against this fixed,
// reviewable library bundle — packaged apps never need a source checkout.
await build({
  entryPoints: [canvasHostEntry],
  bundle: true,
  platform: 'browser',
  format: 'iife',
  target: 'chrome138',
  outfile: canvasHostOut,
  define: {
    'process.env.NODE_ENV': JSON.stringify('production'),
  },
  logLevel: 'info',
})
console.log(`bundled ${canvasHostOut}`)

// Narrow preload for the sandboxed Canvas webview. It exposes exactly one
// send-to-host action channel and no filesystem, shell, or generic IPC access.
await build({
  entryPoints: [canvasPreloadEntry],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node20',
  outfile: canvasPreloadOut,
  external,
  logLevel: 'info',
})
console.log(`bundled ${canvasPreloadOut}`)
