/**
 * Direct read/write of GNT_PIPELINE_URL in $HERMES_HOME/.env from the Electron
 * main process. Avoids depending on the Hermes serve `/api/env` catalog, which
 * only lists OPTIONAL_ENV_VARS — older installed agents do not know this key.
 *
 * Packaged GeneT defaults HERMES_HOME to ~/.genet; callers should pass the
 * desktop-resolved home rather than assuming ~/.hermes.
 */

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

export const PIPELINE_URL_ENV_KEY = 'GNT_PIPELINE_URL'

export function resolveHermesHome(env = process.env): string {
  const fromEnv = (env.HERMES_HOME || '').trim()

  if (fromEnv) {
    return path.resolve(fromEnv)
  }

  return path.join(os.homedir(), '.hermes')
}

export function normalizePipelineUrl(raw: string): string {
  return String(raw || '')
    .trim()
    .replace(/\/+$/, '')
}

export function isValidPipelineOrigin(value: string): boolean {
  try {
    const url = new URL(value)

    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      return false
    }

    if (!url.hostname) {
      return false
    }

    return (url.pathname === '/' || url.pathname === '') && !url.search && !url.hash
  } catch {
    return false
  }
}

function envPath(hermesHome: string): string {
  return path.join(hermesHome, '.env')
}

function lineDefinesKey(line: string, key: string): boolean {
  const stripped = line.trim()

  if (!stripped || stripped.startsWith('#')) {
    return false
  }

  const body = stripped.startsWith('export ') ? stripped.slice(7).trimStart() : stripped

  return body.startsWith(`${key}=`)
}

export function readPipelineUrl(hermesHome = resolveHermesHome()): string {
  const file = envPath(hermesHome)

  if (!fs.existsSync(file)) {
    return ''
  }

  const text = fs.readFileSync(file, 'utf8')

  for (const line of text.split(/\r?\n/)) {
    if (!lineDefinesKey(line, PIPELINE_URL_ENV_KEY)) {
      continue
    }

    const body = line.trim().startsWith('export ')
      ? line.trim().slice(7).trimStart()
      : line.trim()
    const raw = body.slice(PIPELINE_URL_ENV_KEY.length + 1)
    const unquoted = raw.replace(/^(['"])(.*)\1$/, '$2')

    return normalizePipelineUrl(unquoted)
  }

  return ''
}

export function writePipelineUrl(
  rawValue: string,
  hermesHome = resolveHermesHome()
): { ok: true; value: string; path: string } {
  const value = normalizePipelineUrl(rawValue)

  if (!value) {
    throw new Error('Pipeline URL is required')
  }

  if (!isValidPipelineOrigin(value)) {
    throw new Error('Pipeline URL must be an http(s) origin without a path')
  }

  if (/[\r\n]/.test(value)) {
    throw new Error('Pipeline URL contains invalid characters')
  }

  fs.mkdirSync(hermesHome, { recursive: true })
  const file = envPath(hermesHome)
  const original = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : ''
  const lines = original.length ? original.split(/\r?\n/) : []
  const nextLine = `${PIPELINE_URL_ENV_KEY}=${value}`
  let found = false

  for (let i = 0; i < lines.length; i += 1) {
    if (lineDefinesKey(lines[i], PIPELINE_URL_ENV_KEY)) {
      lines[i] = nextLine
      found = true
      break
    }
  }

  if (!found) {
    if (lines.length && lines[lines.length - 1] !== '') {
      lines.push('')
    }

    lines.push(nextLine)
  }

  let rendered = lines.join('\n')

  if (!rendered.endsWith('\n')) {
    rendered += '\n'
  }

  const temporary = `${file}.${process.pid}.tmp`

  fs.writeFileSync(temporary, rendered, { encoding: 'utf8', mode: 0o600 })
  fs.renameSync(temporary, file)

  try {
    fs.chmodSync(file, 0o600)
  } catch {
    // Best-effort; Docker/shared mounts may refuse chmod.
  }

  process.env[PIPELINE_URL_ENV_KEY] = value

  return { ok: true, value, path: file }
}
