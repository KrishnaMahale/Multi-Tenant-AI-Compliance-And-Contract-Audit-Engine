import type { Tenant, UserRole } from '@prisma/client';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { env } from '../../config/env.js';
import { prisma } from '../../config/prisma.js';
import { AppError } from '../../shared/errors/AppError.js';
import type { LoginInput, RegisterTenantInput } from './auth.schema.js';

const BCRYPT_SALT_ROUNDS = 12;

export interface SafeUser {
  id: string;
  tenantId: string;
  email: string;
  fullName: string;
  role: UserRole;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface AuthResult {
  token: string;
  user: SafeUser;
  tenant: Tenant;
}

export interface MeResult {
  user: SafeUser;
  tenant: Tenant;
}

function signAuthToken(userId: string, tenantId: string, role: UserRole): string {
  return jwt.sign({ tenantId, role }, env.JWT_SECRET, {
    subject: userId,
    expiresIn: env.JWT_EXPIRES_IN as jwt.SignOptions['expiresIn'],
  });
}

/**
 * Registers a new tenant and its initial ADMIN user inside an atomic transaction.
 */
export async function registerTenant(
  input: RegisterTenantInput
): Promise<AuthResult> {
  const passwordHash = await bcrypt.hash(input.password, BCRYPT_SALT_ROUNDS);

  const { tenant, user } = await prisma.$transaction(async (tx) => {
    const createdTenant = await tx.tenant.create({
      data: {
        name: input.tenantName,
        slug: input.tenantSlug,
      },
    });

    const createdUser = await tx.user.create({
      data: {
        tenantId: createdTenant.id,
        email: input.email,
        passwordHash,
        fullName: input.fullName,
        role: 'ADMIN',
      },
      select: {
        id: true,
        tenantId: true,
        email: true,
        fullName: true,
        role: true,
        isActive: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    return { tenant: createdTenant, user: createdUser };
  });

  const token = signAuthToken(user.id, tenant.id, user.role);

  return { token, user, tenant };
}

/**
 * Authenticates an existing user within a tenant by slug, email, and password.
 */
export async function login(input: LoginInput): Promise<AuthResult> {
  const tenant = await prisma.tenant.findUnique({
    where: { slug: input.tenantSlug },
  });

  if (!tenant) {
    throw AppError.unauthorized('Invalid credentials');
  }

  const user = await prisma.user.findUnique({
    where: {
      tenantId_email: {
        tenantId: tenant.id,
        email: input.email,
      },
    },
  });

  if (!user || !user.isActive) {
    throw AppError.unauthorized('Invalid credentials');
  }

  const isPasswordValid = await bcrypt.compare(
    input.password,
    user.passwordHash
  );
  if (!isPasswordValid) {
    throw AppError.unauthorized('Invalid credentials');
  }

  const token = signAuthToken(user.id, tenant.id, user.role);

  const safeUser: SafeUser = {
    id: user.id,
    tenantId: user.tenantId,
    email: user.email,
    fullName: user.fullName,
    role: user.role,
    isActive: user.isActive,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };

  return { token, user: safeUser, tenant };
}

/**
 * Returns the authenticated user's profile and tenant details.
 */
export async function getMe(
  userId: string,
  tenantId: string
): Promise<MeResult> {
  const record = await prisma.user.findFirst({
    where: {
      id: userId,
      tenantId,
    },
    select: {
      id: true,
      tenantId: true,
      email: true,
      fullName: true,
      role: true,
      isActive: true,
      createdAt: true,
      updatedAt: true,
      tenant: true,
    },
  });

  if (!record) {
    throw AppError.notFound('User not found');
  }

  const { tenant, ...user } = record;
  return { user, tenant };
}
