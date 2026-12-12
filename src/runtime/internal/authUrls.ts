import { useState } from '#imports';

export const getCallbackPath = (callbackUrl: string) => URL.canParse(callbackUrl) ? new URL(callbackUrl).pathname : callbackUrl;

export const toAbsoluteUrl = (url: string) => URL.canParse(url) ? url : location.origin.concat(url); // client only: a path is resolved against the app origin

export const useAuthStarting = () => useState('auth:starting', () => false); // the session hooks (tenant + auth) are running
