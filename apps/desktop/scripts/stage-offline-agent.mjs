#!/usr/bin/env node
/**
 * Stage a network-independent Hermes Agent source tree for first-launch
 * bootstrap on air-gapped / GitHub-blocked machines (e.g. internal Windows).
 *
 * Output: apps/desktop/build/offline-agent
 * Packaged via electron-builder extraResources → resources/offline-agent
 */

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

import { isMain } from './utils.mjs'

const desktopRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const repoRoot = path.resolve(desktopRoot, '..', '..')
const outputRoot = path.join(desktopRoot, 'build', 'offline-agent')
const bootstrapOut = path.join(desktopRoot, 'build', 'bootstrap')

const EXCLUDES = [
  '.git',
  'node_modules',
  '.venv',
  'venv',
  '__pycache__',
  '.pytest_cache',
  'hermes_agent.egg-info',
  'apps/desktop/release',
  'apps/desktop/dist',
  'apps/desktop/build',
  'apps/desktop/node_modules',
  'dist/GeneT-skill-1.1.0',
  'dist/GeneT-skill-1.1.0.zip',
  '.cursor',
  'website/node_modules',
  'website/build',
  'website/.docusaurus'
]

function shouldSkip(relativePosix) {
  return EXCLUDES.some(
    rule => relativePosix === rule || relativePosix.startsWith(`${rule}/`) || relativePosix.includes(`/${rule}/`)
  )
}

function copyTree(source, destination, relativeRoot = '') {
  fs.mkdirSync(destination, { recursive: true })
  for (const entry of fs.readdirSync(source, { withFileTypes: true })) {
    if (entry.name === '.' || entry.name === '..') continue
    const relative = relativeRoot ? `${relativeRoot}/${entry.name}` : entry.name
    if (shouldSkip(relative.replace(/\\/g, '/'))) continue

    const from = path.join(source, entry.name)
    const to = path.join(destination, entry.name)

    if (entry.isDirectory()) {
      copyTree(from, to, relative)
    } else if (entry.isSymbolicLink()) {
      continue
    } else if (entry.isFile()) {
      fs.mkdirSync(path.dirname(to), { recursive: true })
      fs.copyFileSync(from, to)
    }
  }
}

function stage() {
  if (!fs.existsSync(path.join(repoRoot, 'hermes_cli', 'main.py'))) {
    throw new Error(`Cannot stage offline agent: missing hermes_cli/main.py under ${repoRoot}`)
  }
  if (!fs.existsSync(path.join(repoRoot, 'scripts', 'install.ps1'))) {
    throw new Error(`Cannot stage offline agent: missing scripts/install.ps1 under ${repoRoot}`)
  }

  fs.rmSync(outputRoot, { recursive: true, force: true })
  fs.rmSync(bootstrapOut, { recursive: true, force: true })
  fs.mkdirSync(path.dirname(outputRoot), { recursive: true })

  copyTree(repoRoot, outputRoot)
  fs.mkdirSync(bootstrapOut, { recursive: true })
  fs.copyFileSync(path.join(repoRoot, 'scripts', 'install.ps1'), path.join(bootstrapOut, 'install.ps1'))
  if (fs.existsSync(path.join(repoRoot, 'scripts', 'install.sh'))) {
    fs.copyFileSync(path.join(repoRoot, 'scripts', 'install.sh'), path.join(bootstrapOut, 'install.sh'))
  }

  const marker = {
    kind: 'hermes-offline-agent',
    stagedAt: new Date().toISOString(),
    source: repoRoot
  }
  fs.writeFileSync(path.join(outputRoot, 'hermes-offline-agent.json'), `${JSON.stringify(marker, null, 2)}\n`)

  console.log(`staged offline agent at ${outputRoot}`)
  console.log(`staged bootstrap scripts at ${bootstrapOut}`)
}

if (isMain(import.meta.url)) {
  stage()
}

export { stage, outputRoot, bootstrapOut }
