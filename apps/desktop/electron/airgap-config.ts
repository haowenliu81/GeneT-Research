/**
 * Legacy GeneT air-gap config writer.
 * No-op: GeneT does not rewrite Hermes config.yaml.
 */
export function ensureAirgapConfigDefaults(_hermesHome: string, _backupRoot?: string): boolean {
  return false
}
