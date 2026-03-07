declare global {
  namespace Express {
    interface AuthUser {
      id: string;
      email: string;
      role?: string | null;
      roles?: string[] | null;
      is_banned?: boolean | null;
      [key: string]: unknown;
    }
  }

  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export {};
