/**
 * TLS configuration for the API Gateway.
 *
 * In production, pass these options to Node's https.createServer() or
 * the equivalent in your HTTP framework (Express, Fastify, etc.).
 *
 * Enforces TLS 1.2 as the minimum protocol version (Requirement 8.2).
 */
export const tlsOptions = {
  minVersion: 'TLSv1.2' as const,
  // In production, provide actual cert/key paths:
  // key: fs.readFileSync('/etc/ssl/private/server.key'),
  // cert: fs.readFileSync('/etc/ssl/certs/server.crt'),
};

/**
 * Middleware that rejects non-HTTPS requests in production.
 * Usage: call enforceHttps(req) before processing any request.
 */
export function enforceHttps(req: { protocol?: string; secure?: boolean }): void {
  if (process.env.NODE_ENV === 'production') {
    if (!req.secure && req.protocol !== 'https') {
      const err = new Error('HTTPS is required. Plain HTTP connections are not allowed.') as any;
      err.code = 'HTTPS_REQUIRED';
      err.status = 403;
      throw err;
    }
  }
}
