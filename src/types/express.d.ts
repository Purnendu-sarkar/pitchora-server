import type { Role, UserStatus } from "@prisma/client";

export interface AuthenticatedUser {
  id: string;
  role: Role;
  status: UserStatus;
}

declare module "express-serve-static-core" {
  interface Request {
    user?: AuthenticatedUser;
    validatedQuery?: unknown;
    validatedParams?: unknown;
  }
}
