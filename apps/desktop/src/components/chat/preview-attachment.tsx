import { useStore } from '@nanostores/react'
import { useEffect, useRef, useState } from 'react'

import { useI18n } from '@/i18n'
import { FileText, Loader2, MonitorPlay } from '@/lib/icons'
import { normalizeOrLocalPreviewTarget } from '@/lib/local-preview'
import { previewName } from '@/lib/preview-targets'
import { cn } from '@/lib/utils'
import { notifyError } from '@/store/notifications'
import {
  $filePreviewTarget,
  $previewTarget,
  dismissPreviewTarget,
  type PreviewRecordSource,
  setCurrentSessionPreviewTarget
} from '@/store/preview'
import { $currentCwd } from '@/store/session'

interface PreviewAttachmentProps {
  autoOpen?: boolean
  label?: string
  source?: PreviewRecordSource
  target: string
  variant?: 'card' | 'chip'
}

export function PreviewAttachment({
  autoOpen = false,
  label,
  source = 'manual',
  target,
  variant = 'card'
}: PreviewAttachmentProps) {
  const { t } = useI18n()
  const cwd = useStore($currentCwd)
  const activePreview = useStore($previewTarget)
  const activeFilePreview = useStore($filePreviewTarget)
  const [opening, setOpening] = useState(false)
  const activePreviewRef = useRef(activePreview)
  const autoOpenAttemptedRef = useRef(false)
  const cwdRef = useRef(cwd)
  const mountedRef = useRef(false)
  const requestTokenRef = useRef(0)
  const targetRef = useRef(target)
  const togglePreviewRef = useRef<() => Promise<void>>(async () => undefined)
  const name = previewName(target)
  const isActive = activePreview?.source === target || activeFilePreview?.source === target

  activePreviewRef.current = activePreview
  cwdRef.current = cwd
  targetRef.current = target

  useEffect(() => {
    mountedRef.current = true

    return () => {
      mountedRef.current = false
      requestTokenRef.current += 1
    }
  }, [])

  useEffect(() => {
    requestTokenRef.current += 1
    autoOpenAttemptedRef.current = false
    setOpening(false)
  }, [cwd, target])

  async function togglePreview() {
    if (opening) {
      return
    }

    // Artifact cards represent a toggleable live preview. File chips behave
    // like editor tabs: clicking the active file simply reveals it again.
    if (variant === 'card' && isActive) {
      dismissPreviewTarget()

      return
    }

    const requestToken = ++requestTokenRef.current
    const requestTarget = target
    const requestCwd = cwd

    setOpening(true)

    try {
      const preview = await normalizeOrLocalPreviewTarget(requestTarget, requestCwd || undefined)

      if (
        !mountedRef.current ||
        requestTokenRef.current !== requestToken ||
        targetRef.current !== requestTarget ||
        cwdRef.current !== requestCwd
      ) {
        return
      }

      if (!preview) {
        throw new Error(`Could not open preview target: ${requestTarget}`)
      }

      const currentPreview = activePreviewRef.current

      if (currentPreview?.source === preview.source && currentPreview.url === preview.url) {
        return
      }

      setCurrentSessionPreviewTarget(preview, source, requestTarget)
    } catch (error) {
      if (
        !mountedRef.current ||
        requestTokenRef.current !== requestToken ||
        targetRef.current !== requestTarget ||
        cwdRef.current !== requestCwd
      ) {
        return
      }

      notifyError(error, t.preview.unavailable)
    } finally {
      if (mountedRef.current && requestTokenRef.current === requestToken) {
        setOpening(false)
      }
    }
  }

  togglePreviewRef.current = togglePreview

  useEffect(() => {
    if (!autoOpen || autoOpenAttemptedRef.current || isActive) {
      return
    }

    autoOpenAttemptedRef.current = true
    void togglePreviewRef.current()
  }, [autoOpen, isActive])

  if (variant === 'chip') {
    return (
      <button
        aria-label={`Open ${label || name} in file preview`}
        className={cn(
          'not-prose mx-0.5 inline-flex max-w-full translate-y-px items-center gap-1.5 rounded-md border px-1.5 py-0.5 align-baseline font-mono text-[0.82em] leading-[1.35] transition-colors',
          isActive
            ? 'border-primary/30 bg-primary/10 text-foreground'
            : 'border-border/65 bg-muted/55 text-foreground/90 hover:border-border hover:bg-accent/70',
          opening && 'cursor-wait opacity-70'
        )}
        data-file-preview-target={target}
        disabled={opening}
        onClick={() => void togglePreview()}
        title={target}
        type="button"
      >
        {opening ? <Loader2 className="size-3 shrink-0 animate-spin" /> : <FileText className="size-3 shrink-0" />}
        <span className="truncate">{label || name}</span>
      </button>
    )
  }

  return (
    <div className="flex w-full max-w-160 items-center gap-2 rounded-lg border border-border/55 bg-card/55 px-2.5 py-1.5 text-sm">
      <span className="grid size-6 shrink-0 place-items-center rounded-md bg-muted/55 text-muted-foreground/85">
        <MonitorPlay className="size-3.5" />
      </span>
      <span className="min-w-0 flex-1 truncate text-[0.78rem] font-medium text-foreground/90" title={target}>
        {name}
      </span>
      <button
        className="shrink-0 rounded-md border border-border/55 bg-background/40 px-2 py-1 text-[0.7rem] font-medium text-muted-foreground transition-colors hover:bg-accent/55 hover:text-foreground disabled:opacity-50"
        disabled={opening}
        onClick={() => void togglePreview()}
        type="button"
      >
        {opening ? t.preview.opening : isActive ? t.preview.hide : t.preview.openPreview}
      </button>
    </div>
  )
}
