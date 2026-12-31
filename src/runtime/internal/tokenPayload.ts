// Claims of an access token (JWT, base64url), only to compare them: the api is who verifies it
export const readTokenPayload = (token: string): { org_id?: string } => {
  const [, payload = ''] = token.split('.');

  return JSON.parse(atob(payload.replaceAll('-', '+').replaceAll('_', '/')));
};
