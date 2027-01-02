export const GLOBAL_API_HEADER = 'x-merkaly-global';

export const CLIENT_HEADER = 'x-merkaly-client'; // the app's Auth0 client id, checked by the api against the token azp

export const CLIENT_IP_HEADER = 'x-merkaly-client-ip'; // browser IP, set only by the /api proxy

export const PROXY_KEY_HEADER = 'x-merkaly-proxy-key'; // proves to the api that CLIENT_IP_HEADER comes from the proxy

export const TENANT_HOST_HEADER = 'x-merkaly-host'; // the edge overwrites x-forwarded-host, this one travels untouched

export const allowLocalCertificates = (apiUrl: string) => { // dev only: local mkcert certificates of *.test APIs are not trusted by Node
  if (import.meta.dev && new URL(apiUrl).hostname.endsWith('.test')) {
    process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';
  }
};
