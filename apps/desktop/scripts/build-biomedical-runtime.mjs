#!/usr/bin/env node

import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url))
const desktopRoot = path.resolve(scriptDirectory, '..')
const repositoryRoot = path.resolve(desktopRoot, '../..')
const outputRoot = path.join(desktopRoot, 'build', 'biomedical-runtime')
const packageVersion = '0.2.5'
const pipelineUrl = 'http://10.49.35.235:9809'

const ignoredNames = new Set(['.DS_Store', '.git', '__pycache__', 'dist', 'tests'])
const ignoredSuffixes = ['.pyc', '.zip']

const fileEntries = [
  {
    source: 'hermes_cli/default_soul.py',
    target: 'hermes_cli/default_soul.py'
  },
  {
    source: 'agent/prompt_builder.py',
    target: 'agent/prompt_builder.py'
  },
  {
    source: 'agent/display.py',
    target: 'agent/display.py'
  },
  {
    source: 'agent/skill_commands.py',
    target: 'agent/skill_commands.py'
  },
  {
    source: 'agent/tool_guardrails.py',
    target: 'agent/tool_guardrails.py'
  },
  {
    source: 'model_tools.py',
    target: 'model_tools.py'
  },
  {
    source: 'hermes_state.py',
    target: 'hermes_state.py'
  },
  {
    source: 'tui_gateway/server.py',
    target: 'tui_gateway/server.py'
  },
  {
    // Keep the WebSocket transport and gateway server on the same overlay
    // revision. Shipping only server.py can leave an independently updated
    // ws.py calling APIs that this managed server revision does not expose.
    source: 'tui_gateway/ws.py',
    target: 'tui_gateway/ws.py'
  },
  {
    source: 'apps/desktop/electron/canvas-compiler.ts',
    target: 'apps/desktop/electron/canvas-compiler.ts'
  }
]

const directoryEntries = [
  {
    source: 'skills/creative/canvas',
    payload: 'skills/canvas',
    scope: 'hermes-home',
    target: 'skills/creative/canvas'
  },
  {
    source: 'skills/research/genet',
    payload: 'skills/genet',
    scope: 'hermes-home',
    target: 'skills/research/genet'
  },
  {
    source: 'theme-kit/plugins/canvas-artifact',
    payload: 'plugins/canvas-artifact',
    scope: 'hermes-home',
    target: 'plugins/canvas-artifact'
  },
  {
    source: 'theme-kit/plugins/gnt-pipeline',
    payload: 'plugins/gnt-pipeline',
    scope: 'hermes-home',
    target: 'plugins/gnt-pipeline'
  }
]

function shouldIgnore(name) {
  return ignoredNames.has(name) || ignoredSuffixes.some(suffix => name.endsWith(suffix))
}

function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex')
}

function ensureSource(relativePath) {
  const resolved = path.join(repositoryRoot, relativePath)

  if (!fs.existsSync(resolved)) {
    throw new Error(`Biomedical runtime source is missing: ${relativePath}`)
  }

  return resolved
}

function copyFile(source, destination) {
  fs.mkdirSync(path.dirname(destination), { recursive: true })
  fs.copyFileSync(source, destination)
  fs.chmodSync(destination, fs.statSync(source).mode & 0o777)
}

function copyDirectory(source, destination) {
  fs.mkdirSync(destination, { recursive: true })

  for (const entry of fs.readdirSync(source, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (shouldIgnore(entry.name)) {
      continue
    }

    const sourcePath = path.join(source, entry.name)
    const destinationPath = path.join(destination, entry.name)

    if (entry.isDirectory()) {
      copyDirectory(sourcePath, destinationPath)
    } else if (entry.isFile()) {
      copyFile(sourcePath, destinationPath)
    } else {
      throw new Error(`Biomedical runtime does not allow symbolic links or special files: ${sourcePath}`)
    }
  }
}

function inventory(directory) {
  const files = []

  function visit(current, relativeRoot = '') {
    for (const entry of fs.readdirSync(current, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const relativePath = path.posix.join(relativeRoot, entry.name)
      const absolutePath = path.join(current, entry.name)

      if (entry.isDirectory()) {
        visit(absolutePath, relativePath)
      } else if (entry.isFile()) {
        const content = fs.readFileSync(absolutePath)
        files.push({
          path: relativePath,
          sha256: sha256(content),
          mode: fs.statSync(absolutePath).mode & 0o777
        })
      } else {
        throw new Error(`Biomedical runtime inventory found a non-regular file: ${absolutePath}`)
      }
    }
  }

  visit(directory)

  return files
}

fs.rmSync(outputRoot, { force: true, recursive: true })
fs.mkdirSync(outputRoot, { recursive: true })
copyFile(ensureSource('LICENSE'), path.join(outputRoot, 'licenses', 'Hermes-Agent-MIT.txt'))
copyFile(ensureSource('apps/canvas/LICENSE'), path.join(outputRoot, 'licenses', 'Hermes-Canvas-MIT.txt'))
copyFile(ensureSource('apps/canvas/UPSTREAM.md'), path.join(outputRoot, 'licenses', 'Hermes-Canvas-UPSTREAM.md'))

const manifestFiles = fileEntries.map(entry => {
  const source = ensureSource(entry.source)
  const payload = path.posix.join('backend-overlay', entry.target)
  const destination = path.join(outputRoot, ...payload.split('/'))

  copyFile(source, destination)

  return {
    source: payload,
    scope: 'source-root',
    target: entry.target,
    sha256: sha256(fs.readFileSync(destination)),
    mode: fs.statSync(destination).mode & 0o777
  }
})

const manifestDirectories = directoryEntries.map(entry => {
  const source = ensureSource(entry.source)
  const destination = path.join(outputRoot, ...entry.payload.split('/'))

  copyDirectory(source, destination)

  return {
    source: entry.payload,
    scope: entry.scope,
    target: entry.target,
    files: inventory(destination)
  }
})

const manifestBody = {
  schemaVersion: 1,
  distribution: {
    id: 'genet-research-internal',
    name: 'GeneT Research Internal',
    version: packageVersion
  },
  defaults: {
    gntPipelineUrl: pipelineUrl
  },
  plugins: ['canvas-artifact', 'gnt-pipeline'],
  files: manifestFiles,
  directories: manifestDirectories
}
const manifestHash = sha256(Buffer.from(JSON.stringify(manifestBody)))
const manifest = {
  ...manifestBody,
  manifestHash,
  builtAt: new Date().toISOString()
}

fs.writeFileSync(path.join(outputRoot, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`)
console.log(`built biomedical runtime ${packageVersion} (${manifestHash.slice(0, 12)}) at ${outputRoot}`)
