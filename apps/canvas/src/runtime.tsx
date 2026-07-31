/**
 * Web host runtime for canvases.
 *
 * These helpers are web and desktop host glue around the shared Canvas
 * primitive library.
 *
 * Consumers must still import Mantine's stylesheets once in their app:
 *   import '@mantine/core/styles.css';
 *   import '@mantine/charts/styles.css';
 */
import { StrictMode, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MantineProvider, type MantineColorScheme } from '@mantine/core';
import {
  CanvasHostProvider,
  type CanvasAction,
} from './index';

export interface CanvasRootProps {
  children: ReactNode;
  canvasId?: string;
  /** Initial color scheme; defaults to following the OS preference. */
  defaultColorScheme?: MantineColorScheme;
  onAction?: (action: CanvasAction) => void;
}

/**
 * Wraps a canvas in the `MantineProvider` the shim components require. Use this
 * when you manage your own React root (e.g. inside an existing app tree).
 */
export function CanvasRoot({
  children,
  canvasId = 'standalone',
  defaultColorScheme = 'auto',
  onAction,
}: CanvasRootProps) {
  return (
    <MantineProvider defaultColorScheme={defaultColorScheme}>
      <CanvasHostProvider canvasId={canvasId} onAction={onAction}>
        {children}
      </CanvasHostProvider>
    </MantineProvider>
  );
}

export interface MountCanvasOptions {
  canvasId?: string;
  defaultColorScheme?: MantineColorScheme;
  onAction?: (action: CanvasAction) => void;
  /** Skip `StrictMode` (e.g. for libraries that double-render badly). */
  strict?: boolean;
}

/**
 * One-call entry for a standalone page: resolves the container (element or id),
 * mounts the canvas inside `CanvasRoot`, and returns the React root so callers
 * can `unmount()` later.
 */
export function mountCanvas(
  container: HTMLElement | string,
  canvas: ReactNode,
  options: MountCanvasOptions = {},
): Root {
  const {
    canvasId = 'standalone',
    defaultColorScheme = 'auto',
    onAction,
    strict = true,
  } = options;
  const element =
    typeof container === 'string'
      ? document.getElementById(container)
      : container;
  if (!element) {
    throw new Error(
      `mountCanvas: container ${
        typeof container === 'string' ? `#${container}` : ''
      } not found`,
    );
  }

  const root = createRoot(element);
  const tree = (
    <CanvasRoot
      canvasId={canvasId}
      defaultColorScheme={defaultColorScheme}
      onAction={onAction}
    >
      {canvas}
    </CanvasRoot>
  );
  root.render(strict ? <StrictMode>{tree}</StrictMode> : tree);
  return root;
}
