#!/usr/bin/env node
/**
 * Build the Desktop renderer as a browser SPA for GeneT Research Web.
 *
 * Output: ../../static/app  (+ mirror to vendor hermes_cli/desktop_web_dist)
 * Sets VITE_HERMES_WEB=1 so the bundle is not Electron.
 */

import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const desktopRoot = path.resolve(__dirname, '..')
const repoRoot = path.resolve(desktopRoot, '../..')
const outDir = path.resolve(repoRoot, 'static/app')
const mirrorDir = path.resolve(repoRoot, 'vendor/hermes-agent/hermes_cli/desktop_web_dist')

fs.rmSync(outDir, { recursive: true, force: true })
fs.mkdirSync(outDir, { recursive: true })

const env = {
  ...process.env,
  VITE_HERMES_WEB: '1',
}

const result = spawnSync(
  'npx',
  ['vite', 'build', '--config', 'vite.config.ts', '--outDir', outDir, '--base', '/'],
  {
    cwd: desktopRoot,
    env,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  },
)

if (result.status !== 0) {
  process.exit(result.status || 1)
}

fs.writeFileSync(
  path.join(outDir, 'genet-research-web.json'),
  JSON.stringify(
    {
      kind: 'genet-research-desktop-web',
      builtAt: new Date().toISOString(),
      source: 'apps/desktop',
      note: 'Independent web port — not Electron',
    },
    null,
    2,
  ) + '\n',
)

fs.rmSync(mirrorDir, { recursive: true, force: true })
fs.cpSync(outDir, mirrorDir, { recursive: true })

console.log(`GeneT Research desktop web UI built → ${outDir}`)
