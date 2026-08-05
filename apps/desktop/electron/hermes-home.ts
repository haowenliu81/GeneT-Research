/**
 * GeneT biomedical desktop defaults for HERMES_HOME.
 *
 * Env var name stays `HERMES_HOME`. Only packaged GeneT builds
 * (`IS_BIOMEDICAL_DISTRIBUTION`) should call these helpers for the default
 * path so personal `hermes` CLI installs keep using ~/.hermes.
 */

import fs from 'node:fs'
import path from 'node:path'

export const GENET_POSIX_HOME_NAME = '.genet'
export const GENET_WINDOWS_HOME_NAME = 'genet'
export const HERMES_POSIX_HOME_NAME = '.hermes'
export const HERMES_WINDOWS_HOME_NAME = 'hermes'

export const BIOMEDICAL_MARKER_NAME = '.genet-research-installed.json'
export const LEGACY_BIOMEDICAL_MARKER_NAME = '.hermes-research-installed.json'

export function hasBiomedicalInstallMarker(
  hermesHome: string,
  exists: (filePath: string) => boolean = fs.existsSync
): boolean {
  return (
    exists(path.join(hermesHome, BIOMEDICAL_MARKER_NAME)) ||
    exists(path.join(hermesHome, LEGACY_BIOMEDICAL_MARKER_NAME))
  )
}

export function resolveBiomedicalMarkerPaths(hermesHome: string): {
  legacyPath: string
  readPath: string | null
  writePath: string
} {
  const writePath = path.join(hermesHome, BIOMEDICAL_MARKER_NAME)
  const legacyPath = path.join(hermesHome, LEGACY_BIOMEDICAL_MARKER_NAME)

  if (fs.existsSync(writePath)) {
    return { writePath, legacyPath, readPath: writePath }
  }

  if (fs.existsSync(legacyPath)) {
    return { writePath, legacyPath, readPath: legacyPath }
  }

  return { writePath, legacyPath, readPath: null }
}

/**
 * Default HERMES_HOME for packaged GeneT Research.
 *
 * Priority:
 * 1. Existing ~/.genet (or %LOCALAPPDATA%\genet)
 * 2. Legacy GeneT install under ~/.hermes / %LOCALAPPDATA%\hermes that already
 *    has a biomedical install marker (so upgrades keep data)
 * 3. Fresh default ~/.genet / %LOCALAPPDATA%\genet
 *
 * Never steal a plain personal Hermes ~/.hermes that has no GeneT marker.
 */
export function resolveBiomedicalDefaultHermesHome(options: {
  directoryExists: (dirPath: string) => boolean
  homeDir: string
  isWindows: boolean
  localAppData?: null | string
}): string {
  const posixGenet = path.join(options.homeDir, GENET_POSIX_HOME_NAME)
  const posixHermes = path.join(options.homeDir, HERMES_POSIX_HOME_NAME)

  if (options.isWindows && options.localAppData) {
    const winGenet = path.join(options.localAppData, GENET_WINDOWS_HOME_NAME)
    const winHermes = path.join(options.localAppData, HERMES_WINDOWS_HOME_NAME)

    if (options.directoryExists(winGenet)) {
      return winGenet
    }

    if (options.directoryExists(posixGenet)) {
      return posixGenet
    }

    if (options.directoryExists(winHermes) && hasBiomedicalInstallMarker(winHermes)) {
      return winHermes
    }

    if (options.directoryExists(posixHermes) && hasBiomedicalInstallMarker(posixHermes)) {
      return posixHermes
    }

    return winGenet
  }

  if (options.directoryExists(posixGenet)) {
    return posixGenet
  }

  if (options.directoryExists(posixHermes) && hasBiomedicalInstallMarker(posixHermes)) {
    return posixHermes
  }

  return posixGenet
}

/** Shorten an absolute home path for UI copy (best-effort tilde). */
export function displayConfigHome(absPath: string, homeDir = process.env.HOME || ''): string {
  const normalized = path.resolve(absPath)

  if (homeDir) {
    const home = path.resolve(homeDir)

    if (normalized === home) {
      return '~'
    }

    if (normalized.startsWith(`${home}${path.sep}`)) {
      return `~${normalized.slice(home.length).split(path.sep).join('/')}`
    }
  }

  return normalized
}
