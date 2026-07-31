import fs from 'node:fs'
import path from 'node:path'

import { resolveRequestedPathForIpc } from './hardening'

const GNT_CANVAS_FILENAME = /^gnt-result-[a-z0-9_-]{1,80}\.canvas\.tsx$/i
const MAX_CANVAS_SOURCE_LENGTH = 750_000

export interface WriteGntCanvasFileOptions {
  content: string
  filename: string
  workspaceRoot: string
}

function isInside(root: string, candidate: string): boolean {
  const relative = path.relative(root, candidate)

  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative))
}

/**
 * Persist a generated GNT Canvas only inside the active workspace's dedicated
 * `.hermes/canvases` directory. The renderer cannot choose another directory,
 * extension, or arbitrary filename.
 */
export async function writeGntCanvasFile({
  content,
  filename,
  workspaceRoot
}: WriteGntCanvasFileOptions): Promise<{ path: string }> {
  const safeFilename = String(filename || '').trim()

  if (!GNT_CANVAS_FILENAME.test(safeFilename)) {
    throw new Error('Invalid GNT Canvas filename')
  }

  const source = String(content ?? '')

  if (!source.trim() || source.length > MAX_CANVAS_SOURCE_LENGTH) {
    throw new Error('Invalid GNT Canvas source')
  }

  const resolvedWorkspace = resolveRequestedPathForIpc(String(workspaceRoot || '').trim(), {
    purpose: 'GNT Canvas workspace'
  })

  const workspaceStat = await fs.promises.stat(resolvedWorkspace)

  if (!workspaceStat.isDirectory()) {
    throw new Error('GNT Canvas workspace is not a directory')
  }

  const realWorkspace = await fs.promises.realpath(resolvedWorkspace)
  const canvasDirectory = path.join(realWorkspace, '.hermes', 'canvases')

  await fs.promises.mkdir(canvasDirectory, { recursive: true })

  const realCanvasDirectory = await fs.promises.realpath(canvasDirectory)

  if (!isInside(realWorkspace, realCanvasDirectory)) {
    throw new Error('GNT Canvas directory escapes the workspace')
  }

  const targetPath = path.join(realCanvasDirectory, safeFilename)

  if (!isInside(realCanvasDirectory, targetPath)) {
    throw new Error('GNT Canvas path escapes its output directory')
  }

  const existing = await fs.promises.lstat(targetPath).catch(error => {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return null
    }

    throw error
  })

  if (existing?.isSymbolicLink() || (existing && !existing.isFile())) {
    throw new Error('GNT Canvas target is not a regular file')
  }

  await fs.promises.writeFile(targetPath, source, 'utf8')

  return { path: targetPath }
}
