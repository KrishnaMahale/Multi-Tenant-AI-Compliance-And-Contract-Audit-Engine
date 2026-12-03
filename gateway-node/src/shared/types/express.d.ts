export type AuthenticatedUserRole = 'ADMIN' | 'AUDITOR' | 'VIEWER';

export interface AuthenticatedUser {
  userId: string;
  tenantId: string;
  role: AuthenticatedUserRole;
}

declare global {
  namespace Express {
    interface Request {
      requestId: string;
      user?: AuthenticatedUser;
    }
  }
}

export {};
