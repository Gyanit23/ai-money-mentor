import { randomBytes } from 'crypto';

const SESSION_TIMEOUT_MS = 15 * 60 * 1000; // 15 minutes

interface Session {
  userId: string;
  lastActivityAt: number;
}

const sessions = new Map<string, Session>();

/**
 * Creates a new session for a user and returns the session token.
 */
export function createSession(userId: string): string {
  const token = randomBytes(32).toString('hex');
  sessions.set(token, { userId, lastActivityAt: Date.now() });
  return token;
}

/**
 * Validates a session token.
 * Returns the userId if valid, throws with code SESSION_EXPIRED or SESSION_NOT_FOUND otherwise.
 */
export function validateSession(token: string): string {
  const session = sessions.get(token);
  if (!session) {
    const err = new Error('Session not found. Please log in again.') as any;
    err.code = 'SESSION_NOT_FOUND';
    err.status = 401;
    throw err;
  }

  const now = Date.now();
  if (now - session.lastActivityAt > SESSION_TIMEOUT_MS) {
    sessions.delete(token);
    const err = new Error('Session expired due to inactivity. Please log in again.') as any;
    err.code = 'SESSION_EXPIRED';
    err.status = 401;
    throw err;
  }

  // Refresh last activity
  session.lastActivityAt = now;
  return session.userId;
}

/**
 * Invalidates a session (logout).
 */
export function invalidateSession(token: string): void {
  sessions.delete(token);
}

/**
 * Returns the number of active (non-expired) sessions.
 */
export function getActiveSessionCount(): number {
  const now = Date.now();
  let count = 0;
  for (const [, session] of sessions) {
    if (now - session.lastActivityAt <= SESSION_TIMEOUT_MS) count++;
  }
  return count;
}
