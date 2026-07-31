import type { ReactNode } from 'react';
import { render } from '@testing-library/react';

/** Render a canvas test tree. */
export function renderWithProvider(ui: ReactNode) {
  return render(ui);
}
