import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import { CanvasCompileError, compileCanvasFile, validateCanvasSource } from './canvas-compiler'

const temporaryRoots: string[] = []

async function temporaryRoot() {
  const root = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'hermes-canvas-test-'))

  temporaryRoots.push(root)

  return root
}

afterEach(async () => {
  await Promise.all(temporaryRoots.splice(0).map(root => fs.promises.rm(root, { force: true, recursive: true })))
})

describe('Canvas compiler', () => {
  it('compiles a valid single-file canvas into a stable, CSP-locked preview', async () => {
    const root = await temporaryRoot()
    const sourcePath = path.join(root, 'evidence.canvas.tsx')
    const cacheRoot = path.join(root, 'cache')
    const assetRoot = path.join(root, 'assets')

    await fs.promises.mkdir(assetRoot)
    await fs.promises.writeFile(
      sourcePath,
      `
        import { Button, H1, Stack, useCanvasAction } from '@hermes/canvas'

        export default function EvidenceCanvas() {
          const act = useCanvasAction()
          return (
            <Stack>
              <H1>Evidence map</H1>
              <Button onClick={() => act({ type: 'newComposerChat', userPrompt: 'Explain the result' })}>
                Ask Hermes
              </Button>
            </Stack>
          )
        }
      `
    )

    const first = await compileCanvasFile({ assetRoot, cacheRoot, sourcePath })
    const second = await compileCanvasFile({ assetRoot, cacheRoot, sourcePath })
    const html = await fs.promises.readFile(first.htmlPath, 'utf8')
    const compiledModule = await fs.promises.readFile(
      path.join(path.dirname(first.htmlPath), 'canvas-module.js'),
      'utf8'
    )

    expect(second.url).toBe(first.url)
    expect(second.canvasId).toBe(first.canvasId)
    expect(html).toContain("connect-src 'none'")
    expect(html).toContain('canvas-host.js')
    expect(compiledModule).toContain('hermesCanvasModule')
    expect(compiledModule).toContain('Explain the result')
  })

  it('rejects imports and browser capabilities outside the Canvas contract', () => {
    expect(() =>
      validateCanvasSource(`
        import React from 'react'
        export default function BadCanvas() {
          fetch('https://example.com')
          return <iframe src="https://example.com" />
        }
      `)
    ).toThrow(CanvasCompileError)

    try {
      validateCanvasSource(`
        import { H1 } from '@hermes/canvas'
        export default function BadCanvas() {
          return <script dangerouslySetInnerHTML={{ __html: 'bad' }} />
        }
      `)
    } catch (error) {
      expect(error).toBeInstanceOf(CanvasCompileError)
      expect((error as CanvasCompileError).issues.map(item => item.message).join(' ')).toContain(
        'dangerouslySetInnerHTML'
      )
    }
  })

  it('requires the durable default-export component contract', () => {
    expect(() =>
      validateCanvasSource(`
        import { H1 } from '@hermes/canvas'
        export function Fragment() {
          return <H1>Not the root</H1>
        }
      `)
    ).toThrow(/default-export/)
  })

  it('distinguishes imported React components from blocked intrinsic tags', () => {
    expect(() =>
      validateCanvasSource(`
        import { Link, Stack } from '@hermes/canvas'
        export default function LinkedCanvas() {
          return <Stack><Link href="https://pubmed.ncbi.nlm.nih.gov/20301515/">PMID 20301515</Link></Stack>
        }
      `)
    ).not.toThrow()

    expect(() =>
      validateCanvasSource(`
        import { Stack } from '@hermes/canvas'
        export default function RawLinkCanvas() {
          return <Stack><link rel="stylesheet" href="https://example.com/style.css" /></Stack>
        }
      `)
    ).toThrow(/<link> is not allowed/)
  })
})
