#!/usr/bin/env node
// Stamp the Hermes Research icon and Windows version metadata onto the packed
// executable without enabling electron-builder's signing pipeline.
//
// `build.win.signAndEditExecutable=false` intentionally keeps unsigned
// internal builds independent from certificate and winCodeSign setup. The
// trade-off is that electron-builder skips its own PE resource editing. This
// script restores the product identity using resedit, whose PE parser/writer
// is pure JavaScript and therefore works on macOS, Linux, and Windows without
// Wine.
//
// Primarily invoked by after-pack.mjs. It is also runnable directly:
//   node scripts/set-exe-identity.mjs <path-to-exe>

import {
  chmodSync,
  existsSync,
  readFileSync,
  renameSync,
  statSync,
  unlinkSync,
  writeFileSync
} from 'node:fs'
import { join, resolve } from 'node:path'

import { Data, NtExecutable, NtExecutableResource, Resource } from 'resedit'

import { isMain } from './utils.mjs'

function numericVersion(version) {
  const parts = version.match(/\d+/g)?.slice(0, 4).map(Number) || [0, 17, 0, 1]
  while (parts.length < 4) {
    parts.push(0)
  }
  return parts
}

async function stampExeIdentity(exe, desktopRoot = resolve(import.meta.dirname, '..')) {
  if (!exe || !existsSync(exe)) {
    throw new Error(`target exe not found: ${exe}`)
  }

  const icon = join(desktopRoot, 'assets', 'icon.ico')
  if (!existsSync(icon)) {
    throw new Error(`icon not found: ${icon}`)
  }

  console.log(`[set-exe-identity] stamping ${exe}`)
  console.log(`[set-exe-identity] icon: ${icon}`)

  const executable = NtExecutable.from(readFileSync(exe), { ignoreCert: true })
  const resources = NtExecutableResource.from(executable)
  const iconFile = Data.IconFile.from(readFileSync(icon))
  const existingGroups = Resource.IconGroupEntry.fromEntries(resources.entries)
  const groups = existingGroups.length > 0 ? existingGroups : [{ id: 1, lang: 1033 }]

  for (const group of groups) {
    Resource.IconGroupEntry.replaceIconsForResource(
      resources.entries,
      group.id,
      group.lang,
      iconFile.icons.map(item => item.data)
    )
  }

  const packageJson = JSON.parse(readFileSync(join(desktopRoot, 'package.json'), 'utf8'))
  const version = numericVersion(packageJson.version)
  const versionInfos = Resource.VersionInfo.fromEntries(resources.entries)
  for (const versionInfo of versionInfos) {
    const languages = versionInfo.getAllLanguagesForStringValues()
    const targets = languages.length > 0 ? languages : [{ lang: 1033, codepage: 1200 }]
    versionInfo.setFileVersion(...version, 1033)
    versionInfo.setProductVersion(...version, 1033)
    for (const language of targets) {
      versionInfo.setStringValues(language, {
        ProductName: 'Hermes Research',
        FileDescription: 'Hermes Research — Biomedical AI Agent',
        CompanyName: 'Internal Biomedical AI',
        InternalName: 'Hermes Research',
        OriginalFilename: 'Hermes Research.exe',
        LegalCopyright: 'Copyright (c) 2026 Internal Biomedical AI'
      })
    }
    versionInfo.outputToResourceEntries(resources.entries)
  }

  resources.outputResource(executable)
  const output = Buffer.from(executable.generate())
  const temporary = `${exe}.resource-stamp.tmp`
  const originalMode = statSync(exe).mode
  try {
    writeFileSync(temporary, output)
    chmodSync(temporary, originalMode)
    renameSync(temporary, exe)
  } finally {
    if (existsSync(temporary)) {
      unlinkSync(temporary)
    }
  }

  console.log('[set-exe-identity] done — Hermes Research icon + identity stamped')
}

export { stampExeIdentity }

if (isMain(import.meta.url)) {
  const exe = process.argv[2]
  if (!exe) {
    console.error('[set-exe-identity] usage: set-exe-identity.mjs <path-to-exe>')
    process.exit(2)
  }
  stampExeIdentity(exe).catch(err => {
    console.error(`[set-exe-identity] ${err.message}`)
    process.exit(1)
  })
}
