import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import {
  BIOMEDICAL_MARKER_NAME,
  displayConfigHome,
  hasBiomedicalInstallMarker,
  LEGACY_BIOMEDICAL_MARKER_NAME,
  resolveBiomedicalDefaultHermesHome,
  resolveBiomedicalMarkerPaths
} from './hermes-home'

const roots: string[] = []

function temporaryRoot(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'genet-hermes-home-'))

  roots.push(root)

  return root
}

afterEach(() => {
  for (const root of roots.splice(0)) {
    fs.rmSync(root, { force: true, recursive: true })
  }
})

describe('resolveBiomedicalDefaultHermesHome', () => {
  it('defaults to ~/.genet for a fresh POSIX install', () => {
    const homeDir = temporaryRoot()

    expect(
      resolveBiomedicalDefaultHermesHome({
        homeDir,
        isWindows: false,
        directoryExists: dir => fs.existsSync(dir)
      })
    ).toBe(path.join(homeDir, '.genet'))
  })

  it('keeps a legacy GeneT install under ~/.hermes when the marker exists', () => {
    const homeDir = temporaryRoot()
    const hermes = path.join(homeDir, '.hermes')

    fs.mkdirSync(hermes, { recursive: true })
    fs.writeFileSync(path.join(hermes, LEGACY_BIOMEDICAL_MARKER_NAME), '{}\n')

    expect(
      resolveBiomedicalDefaultHermesHome({
        homeDir,
        isWindows: false,
        directoryExists: dir => fs.existsSync(dir)
      })
    ).toBe(hermes)
  })

  it('does not steal a personal ~/.hermes without a GeneT marker', () => {
    const homeDir = temporaryRoot()
    const hermes = path.join(homeDir, '.hermes')

    fs.mkdirSync(hermes, { recursive: true })

    expect(
      resolveBiomedicalDefaultHermesHome({
        homeDir,
        isWindows: false,
        directoryExists: dir => fs.existsSync(dir)
      })
    ).toBe(path.join(homeDir, '.genet'))
  })

  it('prefers an existing ~/.genet over a marked legacy ~/.hermes', () => {
    const homeDir = temporaryRoot()
    const genet = path.join(homeDir, '.genet')
    const hermes = path.join(homeDir, '.hermes')

    fs.mkdirSync(genet, { recursive: true })
    fs.mkdirSync(hermes, { recursive: true })
    fs.writeFileSync(path.join(hermes, BIOMEDICAL_MARKER_NAME), '{}\n')

    expect(
      resolveBiomedicalDefaultHermesHome({
        homeDir,
        isWindows: false,
        directoryExists: dir => fs.existsSync(dir)
      })
    ).toBe(genet)
  })

  it('defaults to %LOCALAPPDATA%/genet on Windows', () => {
    const homeDir = temporaryRoot()
    const localAppData = temporaryRoot()

    expect(
      resolveBiomedicalDefaultHermesHome({
        homeDir,
        isWindows: true,
        localAppData,
        directoryExists: dir => fs.existsSync(dir)
      })
    ).toBe(path.join(localAppData, 'genet'))
  })
})

describe('biomedical marker helpers', () => {
  it('detects legacy and new markers', () => {
    const home = temporaryRoot()

    expect(hasBiomedicalInstallMarker(home)).toBe(false)
    fs.writeFileSync(path.join(home, LEGACY_BIOMEDICAL_MARKER_NAME), '{}\n')
    expect(hasBiomedicalInstallMarker(home)).toBe(true)

    const paths = resolveBiomedicalMarkerPaths(home)

    expect(paths.readPath).toBe(paths.legacyPath)
    expect(paths.writePath).toBe(path.join(home, BIOMEDICAL_MARKER_NAME))
  })
})

describe('displayConfigHome', () => {
  it('replaces the user home prefix with a tilde', () => {
    const homeDir = temporaryRoot()
    const target = path.join(homeDir, '.genet')

    expect(displayConfigHome(target, homeDir).replaceAll('\\', '/')).toBe('~/.genet')
  })
})
