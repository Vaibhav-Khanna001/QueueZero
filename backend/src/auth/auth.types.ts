import { Role, User } from '@prisma/client';

/** Claims carried in every access token. */
export interface JwtPayload {
  sub: string;
  role: Role;
  name: string;
}

/** A user as the API returns it: never includes the password hash. */
export type PublicUser = Pick<
  User,
  'id' | 'name' | 'email' | 'role' | 'specialization'
>;

export interface AuthResponse {
  accessToken: string;
  user: PublicUser;
}

/** Prisma `select` that yields a PublicUser, so the hash never leaves the database layer. */
export const publicUserSelect = {
  id: true,
  name: true,
  email: true,
  role: true,
  specialization: true,
} as const;

export function toPublicUser(user: PublicUser): PublicUser {
  const { id, name, email, role, specialization } = user;
  return { id, name, email, role, specialization };
}

/** The caller, as attached to the request by JwtAuthGuard. */
export interface AuthUser {
  id: string;
  role: Role;
  name: string;
}
