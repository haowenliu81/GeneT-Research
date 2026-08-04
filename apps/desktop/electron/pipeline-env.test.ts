import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterAll, describe, expect, it } from 'vitest'

import {
  isValidPipelineOrigin,
  normalizePipelineUrl,
  PIPELINE_URL_ENV_KEY,
  readPipelineUrl,
  resolveHermesHome,
  writePipelineUrl
} from './pipeline-env'

describe('pipeline-env', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hermes-pipeline-env-'))

  afterAll(() => {
    fs.rmSync(root, { recursive: true, force: true })
  })

  it('writes and reads GNT_PIPELINE_URL without going through /api/env', () => {
    const hermesHome = path.join(root, 'home-a')

    expect(readPipelineUrl(hermesHome)).toBe('')
    const written = writePipelineUrl('http://10.49.35.235:8127/', hermesHome)

    expect(written.value).toBe('http://10.49.35.235:8127')
    expect(readPipelineUrl(hermesHome)).toBe('http://10.49.35.235:8127')
    expect(fs.readFileSync(path.join(hermesHome, '.env'), 'utf8')).toContain(
      `${PIPELINE_URL_ENV_KEY}=http://10.49.35.235:8127\n`
    )
  })

  it('updates an existing key in place', () => {
    const hermesHome = path.join(root, 'home-b')

    fs.mkdirSync(hermesHome, { recursive: true })
    fs.writeFileSync(
      path.join(hermesHome, '.env'),
      'OPENAI_API_KEY=secret\nGNT_PIPELINE_URL=http://old.test:9809\nOTHER=1\n',
      'utf8'
    )
    writePipelineUrl('http://new.test:9810', hermesHome)
    const text = fs.readFileSync(path.join(hermesHome, '.env'), 'utf8')

    expect(text).toContain('GNT_PIPELINE_URL=http://new.test:9810\n')
    expect(text).toContain('OPENAI_API_KEY=secret\n')
    expect(text.match(/GNT_PIPELINE_URL=/g)).toHaveLength(1)
  })

  it('rejects non-origin URLs', () => {
    expect(isValidPipelineOrigin('http://host:9809/pipeline/run')).toBe(false)
    expect(normalizePipelineUrl(' http://host:9809/ ')).toBe('http://host:9809')
    expect(resolveHermesHome({ HERMES_HOME: '/tmp/custom-hermes' })).toBe(
      path.resolve('/tmp/custom-hermes')
    )
  })
})
