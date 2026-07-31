#!/usr/bin/env node

import { execFile } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { promisify } from 'node:util'

import { installBiomedicalRuntime } from '../electron/biomedical-runtime'

const execFileAsync = promisify(execFile)
const [payloadRoot, sourceRoot, hermesHome] = process.argv.slice(2).map(value => value && path.resolve(value))

if (!payloadRoot || !sourceRoot || !hermesHome) {
  throw new Error('Usage: verify-biomedical-runtime.ts <payload-root> <source-root> <hermes-home>')
}

const python = path.join(sourceRoot, 'venv', 'bin', 'python')

if (!fs.existsSync(python)) {
  throw new Error(`Managed Hermes Python is missing: ${python}`)
}

const enablePlugin = async (name: string) => {
  await execFileAsync(
    python,
    ['-m', 'hermes_cli.main', 'plugins', 'enable', name, '--no-allow-tool-override'],
    {
      cwd: sourceRoot,
      env: {
        ...process.env,
        HERMES_HOME: hermesHome,
        PYTHONPATH: [sourceRoot, process.env.PYTHONPATH].filter(Boolean).join(path.delimiter)
      },
      maxBuffer: 4 * 1024 * 1024
    }
  )
}

const options = {
  payloadRoot,
  sourceRoot,
  hermesHome,
  enablePlugin,
  log: (message: string) => process.stderr.write(`${message}\n`)
}

const first = await installBiomedicalRuntime(options)
const second = await installBiomedicalRuntime(options)
const config = fs.readFileSync(path.join(hermesHome, 'config.yaml'), 'utf8')

if (!config.includes('canvas-artifact') || !config.includes('gnt-pipeline')) {
  throw new Error('Bundled plugins were not persisted in the isolated Hermes config')
}
if (!first.changed || second.changed) {
  throw new Error(`Biomedical runtime idempotence failed: first=${first.changed}, second=${second.changed}`)
}

process.stdout.write(
  `${JSON.stringify(
    {
      ok: true,
      distribution: first.manifest.distribution,
      manifestHash: first.manifest.manifestHash,
      markerPath: first.markerPath,
      plugins: first.manifest.plugins,
      pipelineUrlConfigured: fs
        .readFileSync(path.join(hermesHome, '.env'), 'utf8')
        .includes('GNT_PIPELINE_URL=http://10.49.35.235:9809')
    },
    null,
    2
  )}\n`
)
