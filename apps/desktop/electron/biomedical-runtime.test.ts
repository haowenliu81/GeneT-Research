import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import { installBiomedicalRuntime } from './biomedical-runtime'

const roots: string[] = []

function temporaryRoot(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hermes-biomedical-runtime-test-'))

  roots.push(root)

  return root
}

function hash(content: string): string {
  return crypto.createHash('sha256').update(content).digest('hex')
}

function fixture() {
  const root = temporaryRoot()
  const payloadRoot = path.join(root, 'payload')
  const sourceRoot = path.join(root, 'source')
  const hermesHome = path.join(root, 'home')
  const backend = 'custom backend\n'
  const skill = 'canvas skill\n'

  fs.mkdirSync(path.join(payloadRoot, 'backend-overlay'), { recursive: true })
  fs.mkdirSync(path.join(payloadRoot, 'skills', 'canvas'), { recursive: true })
  fs.mkdirSync(sourceRoot, { recursive: true })
  fs.mkdirSync(hermesHome, { recursive: true })
  fs.writeFileSync(path.join(payloadRoot, 'backend-overlay', 'model_tools.py'), backend)
  fs.writeFileSync(path.join(payloadRoot, 'skills', 'canvas', 'SKILL.md'), skill)

  const body = {
    schemaVersion: 1 as const,
    distribution: { id: 'test', name: 'Test runtime', version: '1.0.0' },
    defaults: { gntPipelineUrl: 'http://pipeline.test:9809' },
    plugins: ['canvas-artifact', 'gnt-pipeline'],
    files: [
      {
        source: 'backend-overlay/model_tools.py',
        scope: 'source-root' as const,
        target: 'model_tools.py',
        sha256: hash(backend),
        mode: 0o644
      }
    ],
    directories: [
      {
        source: 'skills/canvas',
        scope: 'hermes-home' as const,
        target: 'skills/creative/canvas',
        files: [{ path: 'SKILL.md', sha256: hash(skill), mode: 0o644 }]
      }
    ]
  }
  const manifest = { ...body, manifestHash: hash(JSON.stringify(body)), builtAt: new Date().toISOString() }

  fs.writeFileSync(path.join(payloadRoot, 'manifest.json'), JSON.stringify(manifest))

  return { hermesHome, payloadRoot, sourceRoot }
}

afterEach(() => {
  for (const root of roots.splice(0)) {
    fs.rmSync(root, { force: true, recursive: true })
  }
})

describe('installBiomedicalRuntime', () => {
  it('installs managed files, preserves unrelated env values, and enables both plugins', async () => {
    const input = fixture()
    const enabled: string[] = []

    fs.writeFileSync(path.join(input.hermesHome, '.env'), 'OPENAI_API_KEY=secret\n')

    const result = await installBiomedicalRuntime({
      ...input,
      enablePlugin: async name => {
        enabled.push(name)
      }
    })

    expect(result.changed).toBe(true)
    expect(fs.readFileSync(path.join(input.sourceRoot, 'model_tools.py'), 'utf8')).toBe('custom backend\n')
    expect(fs.readFileSync(path.join(input.hermesHome, 'skills', 'creative', 'canvas', 'SKILL.md'), 'utf8')).toBe(
      'canvas skill\n'
    )
    expect(fs.readFileSync(path.join(input.hermesHome, '.env'), 'utf8')).toBe(
      'OPENAI_API_KEY=secret\n\nGNT_PIPELINE_URL=http://pipeline.test:9809\n'
    )
    expect(fs.readFileSync(path.join(input.hermesHome, 'config.yaml'), 'utf8')).toContain('model_catalog:')
    expect(fs.readFileSync(path.join(input.hermesHome, 'config.yaml'), 'utf8')).toContain('enabled: false')
    expect(fs.readFileSync(path.join(input.hermesHome, 'config.yaml'), 'utf8')).toContain('- nous')
    expect(enabled).toEqual(['canvas-artifact', 'gnt-pipeline'])
    expect(fs.existsSync(result.markerPath)).toBe(true)
  })

  it('forces model_catalog air-gap defaults even when already installed', async () => {
    const input = fixture()
    const options = {
      ...input,
      enablePlugin: async () => void 0
    }

    await installBiomedicalRuntime(options)
    fs.writeFileSync(path.join(input.hermesHome, 'config.yaml'), 'model_catalog:\n  enabled: true\n')

    const second = await installBiomedicalRuntime(options)

    expect(second.changed).toBe(true)
    expect(fs.readFileSync(path.join(input.hermesHome, 'config.yaml'), 'utf8')).toContain('enabled: false')
    expect(fs.readFileSync(path.join(input.hermesHome, 'config.yaml'), 'utf8')).toContain('- nous')
  })

  it('is idempotent and leaves an explicitly configured Pipeline URL unchanged', async () => {
    const input = fixture()
    const enabled: string[] = []
    const options = {
      ...input,
      enablePlugin: async (name: string) => {
        enabled.push(name)
      }
    }

    fs.writeFileSync(path.join(input.hermesHome, '.env'), 'GNT_PIPELINE_URL=https://override.test\n')

    await installBiomedicalRuntime(options)
    const second = await installBiomedicalRuntime(options)

    expect(second.changed).toBe(false)
    expect(enabled).toEqual(['canvas-artifact', 'gnt-pipeline'])
    expect(fs.readFileSync(path.join(input.hermesHome, '.env'), 'utf8')).toBe(
      'GNT_PIPELINE_URL=https://override.test\n'
    )
  })

  it('rejects a manifest target that escapes the managed roots', async () => {
    const input = fixture()
    const manifestPath = path.join(input.payloadRoot, 'manifest.json')
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'))

    manifest.files[0].target = '../escaped.py'
    const { builtAt: _builtAt, manifestHash: _manifestHash, ...body } = manifest
    manifest.manifestHash = hash(JSON.stringify(body))
    fs.writeFileSync(manifestPath, JSON.stringify(manifest))

    await expect(
      installBiomedicalRuntime({
        ...input,
        enablePlugin: async () => void 0
      })
    ).rejects.toThrow('unsafe')
  })

  it('migrates a legacy install marker to the GeneT marker name', async () => {
    const input = fixture()
    const options = {
      ...input,
      enablePlugin: async () => void 0
    }

    const first = await installBiomedicalRuntime(options)
    const legacyPath = path.join(input.hermesHome, '.hermes-research-installed.json')
    const genetPath = path.join(input.hermesHome, '.genet-research-installed.json')

    expect(first.markerPath).toBe(genetPath)
    fs.renameSync(genetPath, legacyPath)

    const second = await installBiomedicalRuntime(options)

    expect(second.changed).toBe(true)
    expect(second.markerPath).toBe(genetPath)
    expect(fs.existsSync(genetPath)).toBe(true)
    expect(fs.existsSync(legacyPath)).toBe(false)

    const third = await installBiomedicalRuntime(options)

    expect(third.changed).toBe(false)
  })
})
