import { UserStatus } from "@prisma/client";
import { buildWelcomeEmail } from "../../lib/email-templates.js";
import { sendMail } from "../../lib/mailer.js";
import { prisma } from "../../lib/prisma.js";
import { ApiError } from "../../utils/api-error.js";
import { comparePassword, hashPassword } from "../../utils/password.js";
import {
  SAFE_USER_SELECT,
  serializeUser,
  type SafeUser,
} from "../../utils/serialize-user.js";
import type { LoginInput, RegisterInput } from "./auth.schema.js";

const INVALID_CREDENTIALS_MESSAGE = "Invalid email or password";

export async function registerUser(input: RegisterInput): Promise<SafeUser> {
  const existing = await prisma.user.findUnique({
    where: { email: input.email },
    select: { id: true },
  });

  if (existing) {
    throw new ApiError(409, "An account with this email already exists");
  }

  const passwordHash = await hashPassword(input.password);

  const user = await prisma.user.create({
    data: {
      name: input.name,
      email: input.email,
      passwordHash,
      role: input.role,
    },
    select: SAFE_USER_SELECT,
  });

  const serialized = serializeUser(user);
  const welcomeEmail = buildWelcomeEmail({
    name: serialized.name,
    role: serialized.role,
  });
  void sendMail({ to: serialized.email, ...welcomeEmail });

  return serialized;
}

export async function loginUser(input: LoginInput): Promise<SafeUser> {
  const user = await prisma.user.findUnique({
    where: { email: input.email },
    select: {
      ...SAFE_USER_SELECT,
      passwordHash: true,
    },
  });

  if (!user || !user.passwordHash) {
    throw new ApiError(401, INVALID_CREDENTIALS_MESSAGE);
  }

  const isPasswordValid = await comparePassword(
    input.password,
    user.passwordHash,
  );
  if (!isPasswordValid) {
    throw new ApiError(401, INVALID_CREDENTIALS_MESSAGE);
  }

  if (user.status === UserStatus.BLOCKED) {
    throw new ApiError(
      403,
      "Your account is blocked. Please contact support.",
    );
  }

  const serialized = serializeUser(user);
  const welcomeEmail = buildWelcomeEmail({
    name: serialized.name,
    role: serialized.role,
  });
  void sendMail({ to: serialized.email, ...welcomeEmail });

  return serialized;
}

export async function getCurrentUser(userId: string): Promise<SafeUser> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: SAFE_USER_SELECT,
  });

  if (!user) {
    throw new ApiError(401, "Authentication required");
  }

  const serialized = serializeUser(user);
  const welcomeEmail = buildWelcomeEmail({
    name: serialized.name,
    role: serialized.role,
  });
  void sendMail({ to: serialized.email, ...welcomeEmail });

  return serialized;
}
