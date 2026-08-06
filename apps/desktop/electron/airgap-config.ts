import fs from 'node:fs'
import path from 'node:path'

import { applyAirgapModelCatalogYaml } from '../src/lib/airgap'

function writeAtomic(target: string, contents: string, mode = 0o644): void {
  const temporary = `${target}.airgap-new-${process.pid}`

  fs.writeFileSync(temporary, contents, { mode })
  fs.renameSync(temporary, target)
}

/**
 * Force GeneT air-gap model catalog defaults into HERMES_HOME/config.yaml.
 * Always sets `model_catalog.enabled: false` and excludes the `nous` provider.
 */
export function ensureAirgapConfigDefaults(hermesHome: string, backupRoot?: string): boolean {
  const configPath = path.join(hermesHome, 'config.yaml')
  const original = fs.existsSync(configPath) ? fs.readFileSync(configPath, 'utf8') : ''
  const { changed, text } = applyAirgapModelCatalogYaml(original)

  if (!changed) {
    return false
  }

  fs.mkdirSync(hermesHome, { recursive: true })

  if (backupRoot && fs.existsSync(configPath)) {
    const backup = path.join(backupRoot, 'hermes-home', 'config.yaml')

    fs.mkdirSync(path.dirname(backup), { recursive: true })
    fs.copyFileSync(configPath, backup)
  }

  writeAtomic(configPath, text, 0o600)

  return true
}
