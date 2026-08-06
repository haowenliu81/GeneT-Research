import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

import { ensureAirgapConfigDefaults } from './airgap-config'
import { resolveBiomedicalMarkerPaths } from './hermes-home'

interface ManifestFile {
  mode: number
  scope: 'hermes-home' | 'source-root'
  sha256: string
  source: string
  target: string
}

interface ManifestDirectory {
  files: Array<{
    mode: number
    path: string
    sha256: string
  }>
  scope: 'hermes-home' | 'source-root'
  source: string
  target: string
}

export interface BiomedicalRuntimeManifest {
  builtAt?: string
  defaults: {
    gntPipelineUrl: string
  }
  directories: ManifestDirectory[]
  distribution: {
    id: string
    name: string
    version: string
  }
  files: ManifestFile[]
  manifestHash: string
  plugins: string[]
  schemaVersion: 1
}

export interface BiomedicalRuntimeInstallOptions {
  enablePlugin: (name: string) => Promise<void>
  hermesHome: string
  log?: (message: string) => void
  payloadRoot: string
  sourceRoot: string
}

export interface BiomedicalRuntimeInstallResult {
  changed: boolean
  manifest: BiomedicalRuntimeManifest
  markerPath: string
}

function sha256(content: Buffer | string): string {
  return crypto.createHash('sha256').update(content).digest('hex')
}

function canonicalManifestHash(manifest: BiomedicalRuntimeManifest): string {
  const { builtAt: _builtAt, manifestHash: _manifestHash, ...body } = manifest

  return sha256(JSON.stringify(body))
}

function isSafeRelativePath(value: string): boolean {
  if (!value || path.isAbsolute(value)) {
    return false
  }

  const normalized = path.normalize(value)

  return normalized !== '..' && !normalized.startsWith(`..${path.sep}`)
}

function resolveInside(root: string, relativePath: string): string {
  if (!isSafeRelativePath(relativePath)) {
    throw new Error(`Biomedical runtime path is unsafe: ${relativePath}`)
  }

  const resolvedRoot = path.resolve(root)
  const resolved = path.resolve(resolvedRoot, relativePath)

  if (resolved !== resolvedRoot && !resolved.startsWith(`${resolvedRoot}${path.sep}`)) {
    throw new Error(`Biomedical runtime path escapes its root: ${relativePath}`)
  }

  return resolved
}

function assertNoSymlinkParents(root: string, target: string): void {
  const resolvedRoot = path.resolve(root)
  const resolvedTarget = path.resolve(target)
  const relative = path.relative(resolvedRoot, resolvedTarget)
  let current = resolvedRoot

  for (const part of relative.split(path.sep).filter(Boolean).slice(0, -1)) {
    current = path.join(current, part)

    try {
      if (fs.lstatSync(current).isSymbolicLink()) {
        throw new Error(`Biomedical runtime target contains a symbolic-link parent: ${current}`)
      }
    } catch (error: any) {
      if (error?.code !== 'ENOENT') {
        throw error
      }
    }
  }
}

function readJson(filePath: string): any {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'))
  } catch {
    return null
  }
}

function writeAtomic(filePath: string, content: string, mode = 0o600): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true })
  const temporary = `${filePath}.${process.pid}.${crypto.randomBytes(5).toString('hex')}.tmp`

  try {
    fs.writeFileSync(temporary, content, { encoding: 'utf8', mode })
    fs.renameSync(temporary, filePath)
  } finally {
    try {
      fs.unlinkSync(temporary)
    } catch {
      void 0
    }
  }
}

function verifyRegularFile(filePath: string, expectedHash: string): boolean {
  try {
    const stat = fs.lstatSync(filePath)

    return stat.isFile() && !stat.isSymbolicLink() && sha256(fs.readFileSync(filePath)) === expectedHash
  } catch {
    return false
  }
}

function scopeRoot(scope: ManifestFile['scope'], options: BiomedicalRuntimeInstallOptions): string {
  return scope === 'source-root' ? options.sourceRoot : options.hermesHome
}

function directoryMatches(entry: ManifestDirectory, options: BiomedicalRuntimeInstallOptions): boolean {
  const targetRoot = resolveInside(scopeRoot(entry.scope, options), entry.target)

  return entry.files.every(file => {
    const target = resolveInside(targetRoot, file.path)

    return verifyRegularFile(target, file.sha256)
  })
}

function copyPayloadFile(source: string, target: string, mode: number): void {
  const stat = fs.lstatSync(source)

  if (!stat.isFile() || stat.isSymbolicLink()) {
    throw new Error(`Biomedical runtime source is not a regular file: ${source}`)
  }

  fs.mkdirSync(path.dirname(target), { recursive: true })
  fs.copyFileSync(source, target)
  fs.chmodSync(target, mode)
}

function backupPath(backupRoot: string, scope: string, relativePath: string): string {
  return resolveInside(path.join(backupRoot, scope), relativePath)
}

function replaceManagedFile(
  entry: ManifestFile,
  options: BiomedicalRuntimeInstallOptions,
  backupRoot: string
): boolean {
  const payload = resolveInside(options.payloadRoot, entry.source)
  const root = scopeRoot(entry.scope, options)
  const target = resolveInside(root, entry.target)

  if (!verifyRegularFile(payload, entry.sha256)) {
    throw new Error(`Biomedical runtime payload checksum failed: ${entry.source}`)
  }
  if (verifyRegularFile(target, entry.sha256)) {
    return false
  }

  assertNoSymlinkParents(root, target)

  if (fs.existsSync(target)) {
    const backup = backupPath(backupRoot, entry.scope, entry.target)

    fs.mkdirSync(path.dirname(backup), { recursive: true })
    fs.copyFileSync(target, backup)
  }

  const temporary = `${target}.biomedical-new-${crypto.randomBytes(5).toString('hex')}`

  try {
    copyPayloadFile(payload, temporary, entry.mode)
    fs.renameSync(temporary, target)
  } finally {
    fs.rmSync(temporary, { force: true })
  }

  return true
}

function replaceManagedDirectory(
  entry: ManifestDirectory,
  options: BiomedicalRuntimeInstallOptions,
  backupRoot: string
): boolean {
  if (directoryMatches(entry, options)) {
    return false
  }

  const payloadRoot = resolveInside(options.payloadRoot, entry.source)
  const root = scopeRoot(entry.scope, options)
  const target = resolveInside(root, entry.target)

  assertNoSymlinkParents(root, target)

  for (const file of entry.files) {
    const payload = resolveInside(payloadRoot, file.path)

    if (!verifyRegularFile(payload, file.sha256)) {
      throw new Error(`Biomedical runtime payload checksum failed: ${entry.source}/${file.path}`)
    }
  }

  fs.mkdirSync(path.dirname(target), { recursive: true })
  const temporary = `${target}.biomedical-new-${crypto.randomBytes(5).toString('hex')}`

  try {
    fs.mkdirSync(temporary, { recursive: true })

    for (const file of entry.files) {
      copyPayloadFile(resolveInside(payloadRoot, file.path), resolveInside(temporary, file.path), file.mode)
    }

    if (fs.existsSync(target)) {
      const backup = backupPath(backupRoot, entry.scope, entry.target)

      fs.mkdirSync(path.dirname(backup), { recursive: true })
      fs.renameSync(target, backup)
    }

    fs.renameSync(temporary, target)
  } finally {
    fs.rmSync(temporary, { force: true, recursive: true })
  }

  return true
}

function ensureEnvDefault(hermesHome: string, key: string, value: string, backupRoot: string): boolean {
  const envPath = path.join(hermesHome, '.env')
  const original = fs.existsSync(envPath) ? fs.readFileSync(envPath, 'utf8') : ''
  const existing = original
    .split(/\r?\n/)
    .find(line => line.trimStart().startsWith(`${key}=`))

  if (existing) {
    return false
  }

  const cleanValue = value.trim().replace(/\/+$/, '')

  if (!cleanValue || /[\r\n]/.test(cleanValue)) {
    throw new Error(`Biomedical runtime default ${key} is invalid`)
  }

  if (fs.existsSync(envPath)) {
    const backup = backupPath(backupRoot, 'hermes-home', '.env')

    fs.mkdirSync(path.dirname(backup), { recursive: true })
    fs.copyFileSync(envPath, backup)
  }

  const rendered = `${original.trimEnd()}${original.trim() ? '\n\n' : ''}${key}=${cleanValue}\n`

  writeAtomic(envPath, rendered, 0o600)

  return true
}

export function loadBiomedicalRuntimeManifest(payloadRoot: string): BiomedicalRuntimeManifest | null {
  const manifestPath = path.join(payloadRoot, 'manifest.json')
  const manifest = readJson(manifestPath) as BiomedicalRuntimeManifest | null

  if (!manifest) {
    return null
  }
  if (
    manifest.schemaVersion !== 1 ||
    !manifest.distribution?.version ||
    !Array.isArray(manifest.files) ||
    !Array.isArray(manifest.directories) ||
    !Array.isArray(manifest.plugins)
  ) {
    throw new Error(`Biomedical runtime manifest is malformed: ${manifestPath}`)
  }
  if (canonicalManifestHash(manifest) !== manifest.manifestHash) {
    throw new Error(`Biomedical runtime manifest checksum failed: ${manifestPath}`)
  }

  return manifest
}

export async function installBiomedicalRuntime(
  options: BiomedicalRuntimeInstallOptions
): Promise<BiomedicalRuntimeInstallResult> {
  const manifest = loadBiomedicalRuntimeManifest(options.payloadRoot)

  if (!manifest) {
    throw new Error(`Biomedical runtime payload is missing at ${options.payloadRoot}`)
  }

  const { legacyPath, readPath, writePath: markerPath } = resolveBiomedicalMarkerPaths(options.hermesHome)
  const marker = readPath ? readJson(readPath) : null
  const filesMatch = manifest.files.every(entry =>
    verifyRegularFile(resolveInside(scopeRoot(entry.scope, options), entry.target), entry.sha256)
  )
  const directoriesMatch = manifest.directories.every(entry => directoryMatches(entry, options))
  const alreadyInstalled =
    marker?.schemaVersion === 1 &&
    marker?.manifestHash === manifest.manifestHash &&
    filesMatch &&
    directoriesMatch

  // Air-gap defaults must apply on every launch/upgrade, not only first install.
  if (alreadyInstalled) {
    const airgapChanged = ensureAirgapConfigDefaults(options.hermesHome)

    if (readPath && readPath !== markerPath) {
      writeAtomic(
        markerPath,
        `${JSON.stringify(
          {
            schemaVersion: 1,
            distribution: manifest.distribution,
            manifestHash: manifest.manifestHash,
            installedAt: new Date().toISOString(),
            sourceRoot: path.resolve(options.sourceRoot),
            migratedFrom: path.basename(readPath)
          },
          null,
          2
        )}\n`
      )

      try {
        fs.unlinkSync(legacyPath)
      } catch {
        void 0
      }

      options.log?.(`[biomedical] migrated install marker to ${markerPath}`)

      return { changed: true, manifest, markerPath }
    }

    return { changed: airgapChanged, manifest, markerPath }
  }

  const stamp = new Date().toISOString().replaceAll(/[:.]/g, '-')
  const backupRoot = path.join(options.hermesHome, 'biomedical-runtime-backups', stamp)
  let changed = false

  options.log?.(
    `[biomedical] installing ${manifest.distribution.name} ${manifest.distribution.version} (${manifest.manifestHash.slice(0, 12)})`
  )

  for (const entry of manifest.files) {
    changed = replaceManagedFile(entry, options, backupRoot) || changed
  }
  for (const entry of manifest.directories) {
    changed = replaceManagedDirectory(entry, options, backupRoot) || changed
  }

  changed =
    ensureEnvDefault(
      options.hermesHome,
      'GNT_PIPELINE_URL',
      manifest.defaults.gntPipelineUrl,
      backupRoot
    ) || changed

  changed = ensureAirgapConfigDefaults(options.hermesHome, backupRoot) || changed

  for (const plugin of manifest.plugins) {
    await options.enablePlugin(plugin)
  }

  writeAtomic(
    markerPath,
    `${JSON.stringify(
      {
        schemaVersion: 1,
        distribution: manifest.distribution,
        manifestHash: manifest.manifestHash,
        installedAt: new Date().toISOString(),
        sourceRoot: path.resolve(options.sourceRoot)
      },
      null,
      2
    )}\n`
  )

  if (fs.existsSync(legacyPath) && legacyPath !== markerPath) {
    try {
      fs.unlinkSync(legacyPath)
    } catch {
      void 0
    }
  }

  options.log?.(`[biomedical] runtime ready; marker written at ${markerPath}`)

  return { changed: true, manifest, markerPath }
}
