declare global {
  namespace Express {
    interface AuthUser {
      id: string;
      email?: string | null;
      name?: string | null;
      roles?: string[];
      deliveryAddress?: string | null;
      is_banned?: boolean;
      isBanned?: boolean;
      suspended_until?: string | Date | null;
      suspendedUntil?: string | Date | null;
      notification_prefs?: Record<string, unknown>;
      [key: string]: unknown;
    }

    interface Request {
      rawBody?: string;
      user?: AuthUser;
    }
  }
}

export {};
