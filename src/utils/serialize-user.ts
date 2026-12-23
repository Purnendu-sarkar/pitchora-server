import type { Role, UserStatus } from "@prisma/client";

export const SAFE_USER_SELECT = {
  id: true,
  name: true,
  email: true,
  avatarUrl: true,
  phone: true,
  role: true,
  status: true,
  createdAt: true,
} as const;

export interface SafeUser {
  id: string;
  name: string;
  email: string;
  avatarUrl: string | null;
  phone: string | null;
  role: Role;
  status: UserStatus;
  createdAt: Date;
}

export function serializeUser(user: SafeUser): SafeUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    avatarUrl: user.avatarUrl,
    phone: user.phone,
    role: user.role,
    status: user.status,
    createdAt: user.createdAt,
  };
}
