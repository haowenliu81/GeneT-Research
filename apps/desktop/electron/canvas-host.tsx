import '@mantine/core/styles.css'
import '@mantine/charts/styles.css'
import './canvas-host.css'

import * as HermesCanvas from '@hermes/canvas'
import { CanvasRoot } from '@hermes/canvas/runtime'
import React from 'react'
import { createRoot } from 'react-dom/client'
import * as ReactJsxRuntime from 'react/jsx-runtime'

interface CanvasModule {
  default?: React.ComponentType
}

declare global {
  interface Window {
    __HERMES_CANVAS_FACTORY__?: (
      require: (id: string) => unknown,
      module: { exports: CanvasModule },
      exports: CanvasModule
    ) => void
    hermesCanvasHost?: {
      sendAction: (action: HermesCanvas.CanvasAction) => void
    }
  }
}

const rootElement = document.getElementById('hermes-canvas-root')
const errorElement = document.getElementById('hermes-canvas-error')

function showError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error)

  if (rootElement) {
    rootElement.replaceChildren()
  }

  if (errorElement) {
    errorElement.hidden = false
    errorElement.textContent = `Canvas failed to render: ${message}`
  }

  console.error('[hermes/canvas]', error)
}

function canvasRequire(id: string): unknown {
  if (id === '@hermes/canvas') {
    return HermesCanvas
  }

  if (id === 'react') {
    return React
  }

  if (id === 'react/jsx-runtime') {
    return ReactJsxRuntime
  }

  throw new Error(`Canvas module "${id}" is not available.`)
}

try {
  if (!rootElement) {
    throw new Error('Canvas root element is missing.')
  }

  if (!window.__HERMES_CANVAS_FACTORY__) {
    throw new Error('Canvas module did not load.')
  }

  const module: { exports: CanvasModule } = { exports: {} }

  window.__HERMES_CANVAS_FACTORY__(canvasRequire, module, module.exports)

  const CanvasComponent = module.exports.default

  if (typeof CanvasComponent !== 'function') {
    throw new Error('Canvas module must default-export a React component.')
  }

  const canvasId = rootElement.dataset.canvasId || 'standalone'
  const root = createRoot(rootElement)

  root.render(
    <React.StrictMode>
      <CanvasRoot
        canvasId={canvasId}
        onAction={action => {
          window.hermesCanvasHost?.sendAction(action)
        }}
      >
        <CanvasComponent />
      </CanvasRoot>
    </React.StrictMode>
  )
} catch (error) {
  showError(error)
}
