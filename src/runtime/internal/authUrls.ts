import { useState } from '#imports';

export const getCallbackPath = (callbackUrl: string) => URL.canParse(callbackUrl) ? new URL(callbackUrl).pathname : callbackUrl;

export const toAbsoluteUrl = (url: string) => URL.canParse(url) ? url : location.origin.concat(url); // client only: a path is resolved against the app origin

export const toLocalPath = (target?: string | null) => target?.startsWith('/') && !/^\/[/\\]/.test(target) ? target : '/'; // a path of this app only: `//host` and `/\host` are other origins

export const useAuthStarting = () => useState('auth:starting', () => false); // the session hooks (tenant + auth) are running
