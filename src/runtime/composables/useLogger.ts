import { tryUseNuxtApp } from '#app';

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface LogEntry {
  detail?: unknown; // the error or data behind the message
  group: string; // area of the app: checkout, cart, auth...
  level: LogLevel;
  message: string;
}

export function useLogger(group: string) { // console everywhere; in production the browser also sends it to PostHog Logs
  const print = (level: LogLevel) => (message: string, detail?: unknown) => {
    console[level](`[${group}] ${message}`, ...(detail === undefined ? [] : [detail]));

    if (import.meta.server || import.meta.dev) {
      return; // dev never sends
    }

    void tryUseNuxtApp()?.callHook('merkaly:log', { detail, group, level, message }); // resolved on each line: a logger can live outside setup; without a key nobody listens
  };

  return { debug: print('debug'), error: print('error'), info: print('info'), warn: print('warn') };
}
