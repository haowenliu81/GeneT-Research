import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import { writeGntCanvasFile } from './gnt-canvas-file'

const temporaryRoots: string[] = []

async function temporaryRoot() {
  const root = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'hermes-gnt-canvas-test-'))

  temporaryRoots.push(root)

  return root
}

afterEach(async () => {
  await Promise.all(temporaryRoots.splice(0).map(root => fs.promises.rm(root, { force: true, recursive: true })))
})

describe('writeGntCanvasFile', () => {
  it('creates the dedicated workspace directory and writes a stable Canvas file', async () => {
    const workspaceRoot = await temporaryRoot()

    const result = await writeGntCanvasFile({
      content: "import { H1 } from '@hermes/canvas'\nexport default function Result(){return <H1>结果</H1>}",
      filename: 'gnt-result-tool-123.canvas.tsx',
      workspaceRoot
    })

    expect(result.path).toBe(
      path.join(await fs.promises.realpath(workspaceRoot), '.hermes', 'canvases', 'gnt-result-tool-123.canvas.tsx')
    )
    expect(await fs.promises.readFile(result.path, 'utf8')).toContain('<H1>结果</H1>')
  })

  it('rejects arbitrary filenames and a canvases symlink that escapes the workspace', async () => {
    const workspaceRoot = await temporaryRoot()
    const outside = await temporaryRoot()

    await fs.promises.mkdir(path.join(workspaceRoot, '.hermes'))
    await fs.promises.symlink(outside, path.join(workspaceRoot, '.hermes', 'canvases'))

    await expect(
      writeGntCanvasFile({
        content: 'safe',
        filename: '../report.canvas.tsx',
        workspaceRoot
      })
    ).rejects.toThrow('Invalid GNT Canvas filename')

    await expect(
      writeGntCanvasFile({
        content: 'safe',
        filename: 'gnt-result-safe.canvas.tsx',
        workspaceRoot
      })
    ).rejects.toThrow('escapes the workspace')
  })
})
