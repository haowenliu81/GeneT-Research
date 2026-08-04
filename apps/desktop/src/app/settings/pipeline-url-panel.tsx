import { useEffect, useState } from 'react'

import { useGatewayRequest } from '@/app/gateway/hooks/use-gateway-request'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useI18n } from '@/i18n'
import { Globe, Loader2, Save } from '@/lib/icons'
import { notify, notifyError } from '@/store/notifications'

import { SectionHeading } from './primitives'

function normalizePipelineUrl(raw: string): string {
  return raw.trim().replace(/\/+$/, '')
}

function isValidPipelineOrigin(value: string): boolean {
  try {
    const url = new URL(value)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      return false
    }
    if (!url.hostname) {
      return false
    }
    // Origin only — reject path/query so callers don't paste /pipeline/run.
    return (url.pathname === '/' || url.pathname === '') && !url.search && !url.hash
  } catch {
    return false
  }
}

export function PipelineUrlPanel() {
  const { t } = useI18n()
  const c = t.settings.config
  const { requestGateway } = useGatewayRequest()
  const [value, setValue] = useState('')
  const [saved, setSaved] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    let cancelled = false

    void (async () => {
      try {
        // Read ~/.hermes/.env directly from Electron — do not depend on
        // Hermes serve /api/env OPTIONAL_ENV_VARS catalog (older agents omit
        // GNT_PIPELINE_URL, so setEnvVar/getEnvVars can look like a no-op).
        const result = await window.hermesDesktop.settings.getPipelineUrl()
        const next = result.value?.trim() || ''

        if (!cancelled) {
          setValue(next)
          setSaved(next)
        }
      } catch (err) {
        if (!cancelled) {
          notifyError(err, c.pipelineUrlLoadFailed)
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    })()

    return () => {
      cancelled = true
    }
  }, [c.pipelineUrlLoadFailed])

  async function handleSave() {
    const next = normalizePipelineUrl(value)

    if (!next) {
      notifyError(new Error(c.pipelineUrlRequired), c.pipelineUrlRequired)
      return
    }

    if (!isValidPipelineOrigin(next)) {
      notifyError(new Error(c.pipelineUrlInvalid), c.pipelineUrlInvalid)
      return
    }

    if (next === saved) {
      return
    }

    setSaving(true)

    try {
      const written = await window.hermesDesktop.settings.setPipelineUrl(next)
      setValue(written.value)
      setSaved(written.value)
      // Ask the live gateway to re-read ~/.hermes/.env into os.environ so
      // slash workers / tools see the new URL without a full app restart.
      await requestGateway('reload.env').catch(() => undefined)
      notify({
        kind: 'success',
        title: c.pipelineUrlSaved,
        message: c.pipelineUrlAppliesNextSubmit
      })
    } catch (err) {
      notifyError(err, c.pipelineUrlSaveFailed)
    } finally {
      setSaving(false)
    }
  }

  const dirty = normalizePipelineUrl(value) !== saved

  return (
    <div className="mb-6" data-slot="pipeline-url-panel">
      <SectionHeading icon={Globe} title={c.pipelineUrlTitle} />
      <p className="mb-3 text-[length:var(--conversation-caption-font-size)] text-(--ui-text-tertiary)">
        {c.pipelineUrlDesc}
      </p>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <Input
          aria-label={c.pipelineUrlTitle}
          className="font-mono text-[0.8rem]"
          disabled={loading || saving}
          onChange={event => setValue(event.target.value)}
          onKeyDown={event => {
            if (event.key === 'Enter' && dirty && !saving) {
              event.preventDefault()
              void handleSave()
            }
          }}
          placeholder={c.pipelineUrlPlaceholder}
          spellCheck={false}
          value={value}
        />
        <Button
          className="shrink-0 gap-1.5"
          disabled={loading || saving || !dirty}
          onClick={() => void handleSave()}
          type="button"
        >
          {saving ? <Loader2 className="size-3.5 animate-spin" /> : <Save className="size-3.5" />}
          {saving ? c.pipelineUrlSaving : c.pipelineUrlSave}
        </Button>
      </div>
    </div>
  )
}
