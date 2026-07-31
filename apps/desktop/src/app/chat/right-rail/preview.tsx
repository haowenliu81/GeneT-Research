import { useStore } from '@nanostores/react'
import { useCallback, useEffect, useMemo, useRef } from 'react'

import { requestComposerFocus, requestComposerInsert } from '@/app/chat/composer/focus'
import type { SetTitlebarToolGroup } from '@/app/shell/titlebar-controls'
import { Codicon } from '@/components/ui/codicon'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger
} from '@/components/ui/context-menu'
import { PANE_TAB_STRIP_LINE, PaneTab, PaneTabLabel } from '@/components/ui/pane-tab'
import { Tip } from '@/components/ui/tooltip'
import { translateNow, useI18n } from '@/i18n'
import type { HermesCanvasAction } from '@/lib/canvas-actions'
import { formatCombo } from '@/lib/keybinds/combo'
import { normalizeOrLocalPreviewTarget } from '@/lib/local-preview'
import { cn } from '@/lib/utils'
import {
  $panesFlipped,
  $rightRailActiveTabId,
  RIGHT_RAIL_PREVIEW_TAB_ID,
  type RightRailTabId,
  selectRightRailTab
} from '@/store/layout'
import {
  $filePreviewTabs,
  $previewReloadRequest,
  $previewTarget,
  closeOtherRightRailTabs,
  closeRightRail,
  closeRightRailTab,
  closeRightRailTabsToRight,
  type PreviewTarget,
  replaceFilePreviewTabTarget,
  setCurrentSessionPreviewTarget
} from '@/store/preview'
import { $dirtyPreviewUrls } from '@/store/preview-edit'
import { requestFreshSession } from '@/store/profile'

import { PreviewPane } from './preview-pane'

export const PREVIEW_RAIL_MIN_WIDTH = '18rem'
export const PREVIEW_RAIL_MAX_WIDTH = '38rem'

interface ChatPreviewRailProps {
  onRestartServer?: (url: string, context?: string) => Promise<string>
  setTitlebarToolGroup?: SetTitlebarToolGroup
}

interface RailTab {
  id: RightRailTabId
  label: string
  target: PreviewTarget
}

function tabLabelFor(target: PreviewTarget): string {
  const value = target.label || target.path || target.source || target.url
  const tail = value.split(/[\\/]/).filter(Boolean).at(-1)

  return tail || value || translateNow('preview.tab')
}

function parentPath(value?: string): string | undefined {
  if (!value) {
    return undefined
  }

  const index = Math.max(value.lastIndexOf('/'), value.lastIndexOf('\\'))

  return index > 0 ? value.slice(0, index) : undefined
}

export function ChatPreviewRail({ onRestartServer, setTitlebarToolGroup }: ChatPreviewRailProps) {
  const { t } = useI18n()
  const previewReloadRequest = useStore($previewReloadRequest)
  const activeTabId = useStore($rightRailActiveTabId)
  const panesFlipped = useStore($panesFlipped)
  const filePreviewTabs = useStore($filePreviewTabs)
  const previewTarget = useStore($previewTarget)
  const dirtyPreviewUrls = useStore($dirtyPreviewUrls)
  const refreshedCanvasTabsRef = useRef(new Set<string>())

  const tabs = useMemo<readonly RailTab[]>(
    () => [
      ...(previewTarget
        ? [{ id: RIGHT_RAIL_PREVIEW_TAB_ID, label: t.preview.tab, target: previewTarget } as RailTab]
        : []),
      ...filePreviewTabs.map(({ id, target }) => ({ id, label: tabLabelFor(target), target }) as RailTab)
    ],
    [filePreviewTabs, previewTarget, t.preview.tab]
  )

  const activeTab = tabs.find(tab => tab.id === activeTabId) ?? tabs[0]

  useEffect(() => {
    for (const tab of filePreviewTabs) {
      if (
        tab.target.previewKind !== 'canvas' ||
        !tab.target.path ||
        refreshedCanvasTabsRef.current.has(tab.id)
      ) {
        continue
      }

      refreshedCanvasTabsRef.current.add(tab.id)
      void normalizeOrLocalPreviewTarget(tab.target.path)
        .then(target => {
          if (target?.previewKind === 'canvas') {
            replaceFilePreviewTabTarget(tab.id, target)
          }
        })
        .catch(() => undefined)
    }
  }, [filePreviewTabs])

  const handleCanvasAction = useCallback(
    (action: HermesCanvasAction) => {
      if (action.type === 'newComposerChat') {
        requestFreshSession()

        window.setTimeout(() => {
          if (action.userPrompt) {
            requestComposerInsert(action.userPrompt, { mode: 'block', target: 'main' })
          }

          requestComposerFocus('main')
        }, 0)

        return
      }

      if (action.type === 'openFile') {
        void normalizeOrLocalPreviewTarget(action.path, parentPath(activeTab?.target.path))
          .then(target => {
            if (target) {
              setCurrentSessionPreviewTarget(target, 'manual', action.path)
            }
          })
          .catch(() => undefined)
      }
    },
    [activeTab?.target.path]
  )

  useEffect(() => {
    if (activeTab && activeTab.id !== activeTabId) {
      selectRightRailTab(activeTab.id)
    }
  }, [activeTab, activeTabId])

  if (!activeTab) {
    return null
  }

  const isPreview = activeTab.id === RIGHT_RAIL_PREVIEW_TAB_ID

  return (
    <aside
      className={cn(
        'relative flex h-full w-full min-w-0 flex-col overflow-hidden border-(--ui-stroke-tertiary) bg-(--ui-editor-surface-background) text-(--ui-text-tertiary)',
        panesFlipped ? 'border-r' : 'border-l'
      )}
      // Windows/WSLg paint Electron's Window Controls Overlay across our
      // titlebar band, so the editor-style tab strip (which normally sits IN that
      // band) would land under the fixed titlebar tools. --right-rail-top-inset
      // (set by AppShell only when the overlay is present) drops the rail one
      // titlebar-height so it opens below the band. 0px elsewhere → unchanged.
      style={{ paddingTop: 'var(--right-rail-top-inset, 0px)' }}
    >
      <div
        className={cn(
          'file-preview-tab-strip group/rail-tabs flex shrink-0 bg-(--ui-sidebar-surface-background)',
          PANE_TAB_STRIP_LINE
        )}
        data-slot="file-preview-tab-strip"
      >
        <div
          className="file-preview-tab-scroll flex min-w-0 flex-1 overflow-x-auto overflow-y-hidden overscroll-x-contain [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          role="tablist"
        >
          {tabs.map((tab, index) => {
            const active = tab.id === activeTab.id
            const hasOthers = tabs.length > 1
            const hasTabsToRight = index < tabs.length - 1
            const dirty = Boolean(dirtyPreviewUrls[tab.target.url])

            return (
              <ContextMenu key={tab.id}>
                <ContextMenuTrigger asChild>
                  <PaneTab
                    active={active}
                    className="file-preview-tab"
                    data-dirty={dirty || undefined}
                    onClose={() => closeRightRailTab(tab.id)}
                  >
                    <Tip label={tab.target.path || tab.target.url || tab.label}>
                      <PaneTabLabel
                        aria-selected={active}
                        as="button"
                        className="file-preview-tab-label normal-case tracking-normal"
                        onClick={() => selectRightRailTab(tab.id)}
                        role="tab"
                        type="button"
                      >
                        <span aria-hidden className="file-preview-tab-icon">
                          <Codicon name="file" size="0.75rem" />
                        </span>
                        <span className="min-w-0 truncate">{tab.label}</span>
                      </PaneTabLabel>
                    </Tip>
                    <button
                      aria-label={`${t.common.close}: ${tab.label}`}
                      className="file-preview-tab-close"
                      onClick={event => {
                        event.preventDefault()
                        event.stopPropagation()
                        closeRightRailTab(tab.id)
                      }}
                      onPointerDown={event => event.stopPropagation()}
                      type="button"
                    >
                      <Codicon name="close" size="0.6875rem" />
                    </button>
                  </PaneTab>
                </ContextMenuTrigger>
                <ContextMenuContent>
                  <ContextMenuItem onSelect={() => closeRightRailTab(tab.id)}>
                    {t.common.close}
                    <span className="ml-auto pl-4 text-(--ui-text-tertiary)">{formatCombo('mod+w')}</span>
                  </ContextMenuItem>
                  <ContextMenuItem disabled={!hasOthers} onSelect={() => closeOtherRightRailTabs(tab.id)}>
                    {t.preview.closeOthers}
                  </ContextMenuItem>
                  <ContextMenuItem disabled={!hasTabsToRight} onSelect={() => closeRightRailTabsToRight(tab.id)}>
                    {t.preview.closeToRight}
                  </ContextMenuItem>
                  <ContextMenuSeparator />
                  <ContextMenuItem onSelect={closeRightRail}>{t.preview.closeAll}</ContextMenuItem>
                </ContextMenuContent>
              </ContextMenu>
            )
          })}
        </div>
        <button
          aria-label={t.preview.closePane}
          className="file-preview-pane-close mr-1 grid size-7 shrink-0 self-center place-items-center rounded-lg text-(--ui-text-tertiary) transition-colors hover:bg-(--ui-control-hover-background) hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring [-webkit-app-region:no-drag]"
          onClick={closeRightRail}
          type="button"
        >
          <Codicon name="close" size="0.75rem" />
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-hidden">
        <PreviewPane
          embedded
          onCanvasAction={handleCanvasAction}
          onRestartServer={isPreview ? onRestartServer : undefined}
          reloadRequest={previewReloadRequest}
          setTitlebarToolGroup={setTitlebarToolGroup}
          target={activeTab.target}
        />
      </div>
    </aside>
  )
}
