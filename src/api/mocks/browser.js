import { setupWorker } from 'msw/browser';

export async function startBrowserMocks(...handlers) {
  const worker = setupWorker(...handlers);
  await worker.start({ onUnhandledRequest: 'bypass' });
}
