import { describe, expect, it } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { CanvasHostProvider, useCanvasState } from '../src';

describe('useCanvasState', () => {
  it('returns the initial value when storage is empty', () => {
    const { result } = renderHook(() => useCanvasState('count', 1), {
      wrapper: ({ children }) => (
        <CanvasHostProvider canvasId="state-test">
          {children}
        </CanvasHostProvider>
      ),
    });
    expect(result.current[0]).toBe(1);
  });

  it('persists updates to localStorage under the canvas namespace', () => {
    const { result } = renderHook(() => useCanvasState('count', 1), {
      wrapper: ({ children }) => (
        <CanvasHostProvider canvasId="state-test">
          {children}
        </CanvasHostProvider>
      ),
    });

    act(() => result.current[1](42));

    expect(result.current[0]).toBe(42);
    expect(localStorage.getItem('hermes:canvas:state-test:count')).toBe('42');
  });

  it('supports functional updates', () => {
    const { result } = renderHook(() => useCanvasState('count', 1), {
      wrapper: ({ children }) => (
        <CanvasHostProvider canvasId="state-test">
          {children}
        </CanvasHostProvider>
      ),
    });

    act(() => result.current[1]((prev) => prev + 9));

    expect(result.current[0]).toBe(10);
  });

  it('rehydrates a previously stored value on mount', () => {
    localStorage.setItem('hermes:canvas:state-test:flag', JSON.stringify(true));

    const { result } = renderHook(() => useCanvasState('flag', false), {
      wrapper: ({ children }) => (
        <CanvasHostProvider canvasId="state-test">
          {children}
        </CanvasHostProvider>
      ),
    });

    expect(result.current[0]).toBe(true);
  });
});
