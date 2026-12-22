import '@testing-library/jest-dom/vitest';
import { configure } from '@testing-library/react';

// pages are lazy loaded and the first import can take over a second on a busy machine
configure({ asyncUtilTimeout: 5000 });

class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}

if (typeof window !== 'undefined' && !window.ResizeObserver) {
  window.ResizeObserver = ResizeObserverMock;
}
