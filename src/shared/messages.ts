/**
 * Typed message channel between popup and service worker.
 * The popup never touches chrome.proxy directly: one writer only.
 */

import type { AppState, BgRequest, BgResponse, ImportResult } from './types.ts';

export const sendMessage = async (request: BgRequest): Promise<BgResponse> => {
  try {
    const response = (await chrome.runtime.sendMessage(request)) as BgResponse | undefined;
    if (!response) {
      return { type: 'error', message: 'Service worker не ответил. Попробуйте ещё раз.' };
    }
    return response;
  } catch (error) {
    return {
      type: 'error',
      message: error instanceof Error ? messageFor(error) : 'Не удалось связаться с service worker',
    };
  }
};

const messageFor = (error: Error): string => {
  // "Could not establish connection. Receiving end does not exist."
  if (/receiving end does not exist/i.test(error.message)) {
    return 'Service worker перезапускается. Повторите действие.';
  }
  return error.message.slice(0, 200);
};

export const isStateResponse = (r: BgResponse): r is Extract<BgResponse, { type: 'state' }> =>
  r.type === 'state';

export const stateOrThrow = (r: BgResponse): AppState => {
  if (r.type !== 'state') throw new Error(r.type === 'error' ? r.message : 'Unexpected response');
  return r.state;
};

export const importOrThrow = (r: BgResponse): ImportResult => {
  if (r.type !== 'import') throw new Error(r.type === 'error' ? r.message : 'Unexpected response');
  return r.result;
};
