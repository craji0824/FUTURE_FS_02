import type { NextFunction, Request, Response } from 'express';
import { verifyFirebaseIdToken } from '../config/firebase.ts';
import { firestoreGetDoc } from '../services/firestoreRest.ts';

export type UserRole = 'Admin' | 'Sales Manager' | 'Sales Representative';

export interface AuthenticatedUser {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  status: 'Active' | 'Inactive';
  idToken: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
    }
  }
}

const BOOTSTRAP_ADMIN_EMAIL = 'craji0824@gmail.com';

export async function authenticateFirebaseToken(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Missing or invalid Authorization header.' });
      return;
    }

    const idToken = authHeader.slice(7).trim();
    if (!idToken) {
      res.status(401).json({ error: 'Empty authentication token.' });
      return;
    }

    const decoded = await verifyFirebaseIdToken(idToken);
    if (!decoded.email_verified) {
      res.status(403).json({ error: 'Email verification is required to access LeadFlow CRM API.' });
      return;
    }

    let role: UserRole =
      decoded.email === BOOTSTRAP_ADMIN_EMAIL ? 'Admin' : 'Sales Representative';
    let status: 'Active' | 'Inactive' = 'Active';
    let displayName =
      typeof decoded.name === 'string' && decoded.name
        ? decoded.name
        : decoded.email ?? 'User';

    try {
      const profile = await firestoreGetDoc('users', decoded.uid, idToken);
      if (profile) {
        if (
          profile.role === 'Admin' ||
          profile.role === 'Sales Manager' ||
          profile.role === 'Sales Representative'
        ) {
          role = profile.role;
        }
        if (profile.status === 'Inactive') {
          status = 'Inactive';
        }
        if (typeof profile.displayName === 'string' && profile.displayName) {
          displayName = profile.displayName;
        }
      }
    } catch {
      // First-time user profile may not exist yet; bootstrap defaults apply
    }

    if (decoded.email === BOOTSTRAP_ADMIN_EMAIL) {
      role = 'Admin';
      status = 'Active';
    }

    if (status === 'Inactive') {
      res.status(403).json({
        error: 'Your CRM account has been deactivated. Contact an administrator.',
      });
      return;
    }

    req.user = {
      uid: decoded.uid,
      email: decoded.email ?? '',
      displayName,
      role,
      status,
      idToken,
    };

    next();
  } catch (err) {
    res.status(401).json({
      error: 'Authentication failed. Please sign in again.',
      details: err instanceof Error ? err.message : 'Invalid token',
    });
  }
}

export function requireRoles(allowedRoles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Unauthenticated request.' });
      return;
    }
    if (!allowedRoles.includes(req.user.role)) {
      res.status(403).json({
        error: `Access denied. Required role: ${allowedRoles.join(' or ')}.`,
      });
      return;
    }
    next();
  };
}
