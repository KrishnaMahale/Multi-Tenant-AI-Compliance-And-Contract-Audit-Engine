import type { UserRole } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { prisma } from '../../config/prisma.js';
import { AppError } from '../../shared/errors/AppError.js';
import type {
  InviteUserInput,
  UpdateUserRoleInput,
} from './tenants.schema.js';

const BCRYPT_SALT_ROUNDS = 12;

export interface TenantUserSummary {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  isActive: boolean;
  createdAt: Date;
}

/**
 * Creates a new AUDITOR or VIEWER user strictly scoped to `tenantId`.
 */
export async function inviteUser(
  tenantId: string,
  input: InviteUserInput
): Promise<TenantUserSummary> {
  const passwordHash = await bcrypt.hash(
    input.temporaryPassword,
    BCRYPT_SALT_ROUNDS
  );

  return prisma.user.create({
    data: {
      tenantId,
      email: input.email,
      passwordHash,
      fullName: input.fullName,
      role: input.role,
    },
    select: {
      id: true,
      email: true,
      fullName: true,
      role: true,
      isActive: true,
      createdAt: true,
    },
  });
}

/**
 * Lists all users belonging to `tenantId` without exposing password hashes.
 */
export async function listUsers(
  tenantId: string
): Promise<Array<TenantUserSummary>> {
  return prisma.user.findMany({
    where: { tenantId },
    select: {
      id: true,
      email: true,
      fullName: true,
      role: true,
      isActive: true,
      createdAt: true,
    },
    orderBy: { createdAt: 'asc' },
  });
}

/**
 * Updates a user's role or active status, enforcing tenant isolation via
 * a compound `{ id, tenantId }` filter.
 */
export async function updateUserRole(
  tenantId: string,
  targetUserId: string,
  input: UpdateUserRoleInput
): Promise<TenantUserSummary> {
  const updateData: { role?: UserRole; isActive?: boolean } = {};
  if (input.role !== undefined) {
    updateData.role = input.role;
  }
  if (input.isActive !== undefined) {
    updateData.isActive = input.isActive;
  }

  const updated = await prisma.user.updateMany({
    where: {
      id: targetUserId,
      tenantId,
    },
    data: updateData,
  });

  if (updated.count === 0) {
    throw AppError.notFound('User not found in this tenant');
  }

  const user = await prisma.user.findFirst({
    where: {
      id: targetUserId,
      tenantId,
    },
    select: {
      id: true,
      email: true,
      fullName: true,
      role: true,
      isActive: true,
      createdAt: true,
    },
  });

  if (!user) {
    throw AppError.notFound('User not found in this tenant');
  }

  return user;
}
