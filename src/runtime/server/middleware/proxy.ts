import type { H3Event } from 'h3';
import { createError, defineEventHandler, getRequestHeader, getRequestIP, getRequestURL, proxyRequest } from 'h3';
import type { IncomingHttpHeaders } from 'node:http';
import { useRuntimeConfig } from '#imports';
import { allowLocalCertificates, CLIENT_HEADER, CLIENT_IP_HEADER, GLOBAL_API_HEADER, PROXY_KEY_HEADER, TENANT_HOST_HEADER } from '../../internal/headers';

const API_PREFIX_PATTERN = /^\/api\/?/;
const API_ROUTE_PATTERN = /^\/api(?:\/|$)/;
const EDGE_SLASH_PATTERN = /^\/|\/$/g;
const EDGE_HEADER_PATTERN = /^(cf-|cdn-loop$|true-client-ip$)/;
const MAX_BODY_BYTES = 1024 * 1024; // json bodies; the api itself parses up to 100 KB
const MAX_UPLOAD_BYTES = 32 * 1024 * 1024; // multipart: up to 3 images of 10 MB (the api's multer guard) plus the form overhead
const MULTIPART_PATTERN = /^multipart\/form-data/i;

function normalizeSegment(value: string) {
  return value.replace(EDGE_SLASH_PATTERN, '');
}

function resolveProxyPath(prefix: string, pathname: string, search: string) {
  const normalizedPathname = pathname.replace(API_PREFIX_PATTERN, '');

  return `/${[prefix, normalizedPathname]
    .map(normalizeSegment)
    .filter(Boolean)
    .join('/')}${search}`;
}

function stripEdgeHeaders(headers: IncomingHttpHeaders) {
  Object.keys(headers)
    .filter((name) => EDGE_HEADER_PATTERN.test(name))
    .forEach((name) => Reflect.deleteProperty(headers, name));
}

function assertBodySize(event: H3Event) { // proxyRequest reads the whole body into memory
  const length = getRequestHeader(event, 'content-length');

  if (!length && getRequestHeader(event, 'transfer-encoding')) { // unknown size; browsers always send the length
    throw createError({ statusCode: 411, statusMessage: 'Length Required' });
  }

  const limit = MULTIPART_PATTERN.test(getRequestHeader(event, 'content-type') ?? '') ? MAX_UPLOAD_BYTES : MAX_BODY_BYTES;

  if (Number(length) > limit) {
    throw createError({ statusCode: 413, statusMessage: 'Payload Too Large' });
  }
}

function isGlobalRequest(value?: string | string[]) {
  if (Array.isArray(value)) {
    return value.includes('true');
  }

  return value === 'true';
}

export default defineEventHandler((event) => {
  if (!API_ROUTE_PATTERN.test(event.path)) {
    return;
  }

  const { merkaly: $private, public: $config } = useRuntimeConfig();

  const targetOrigin = new URL($config.merkaly.api.url);
  const url = getRequestURL(event, { xForwardedHost: true }); // public host behind Railway/Cloudflare, same as the SSR plugin
  const prefix = isGlobalRequest(event.node.req.headers[GLOBAL_API_HEADER])
    ? ''
    : $config.merkaly.api.prefix;

  const path = resolveProxyPath(prefix, url.pathname, url.search);
  event.node.req.headers['x-forwarded-host'] = url.host; // the edge (Railway) overwrites it: TENANT_HOST_HEADER carries the host
  event.node.req.headers[TENANT_HOST_HEADER] = url.host;

  if ($config.merkaly.auth0.client) {
    event.node.req.headers[CLIENT_HEADER] = $config.merkaly.auth0.client; // the app's Auth0 client id, set here so the browser value never counts
  } else {
    Reflect.deleteProperty(event.node.req.headers, CLIENT_HEADER);
  }

  const clientIp = event.node.req.headers['cf-connecting-ip'] || getRequestIP(event); // Cloudflare overwrites it; the socket only locally, never X-Forwarded-For

  if ($private.proxy?.key && clientIp) {
    event.node.req.headers[CLIENT_IP_HEADER] = String(clientIp);
    event.node.req.headers[PROXY_KEY_HEADER] = $private.proxy.key;
  } else {
    Reflect.deleteProperty(event.node.req.headers, CLIENT_IP_HEADER); // the browser value never travels
    Reflect.deleteProperty(event.node.req.headers, PROXY_KEY_HEADER);
  }

  stripEdgeHeaders(event.node.req.headers); // Cloudflare answers Error 1000 to inbound cf-* headers

  allowLocalCertificates($config.merkaly.api.url);

  const target = new URL(targetOrigin.origin + path); // concatenated: `//host` stays a path of the api

  if (target.origin !== targetOrigin.origin) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid api path' });
  }

  assertBodySize(event); // before proxyRequest buffers it

  return proxyRequest(event, target.toString(), { fetchOptions: { redirect: 'manual' } }); // the browser follows redirects, never the server
});
