import {
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Prisma, Role } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  AuthResponse,
  JwtPayload,
  PublicUser,
  publicUserSelect,
  toPublicUser,
} from './auth.types.js';
import { LoginDto } from './dto/login.dto.js';
import { RegisterDto } from './dto/register.dto.js';

const BCRYPT_COST = 10;
const INVALID_CREDENTIALS = 'Invalid email or password';

@Injectable()
export class AuthService {
  /** Compared against when the email is unknown, so both failure paths take the same time. */
  private readonly dummyHash = bcrypt.hashSync('timing-equalizer', BCRYPT_COST);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
  ) {}

  async register(dto: RegisterDto): Promise<AuthResponse> {
    const passwordHash = await bcrypt.hash(dto.password, BCRYPT_COST);
    try {
      const user = await this.prisma.user.create({
        data: {
          name: dto.name,
          email: dto.email,
          passwordHash,
          role: dto.role,
          // Only doctors have a specialization.
          specialization:
            dto.role === Role.DOCTOR ? (dto.specialization ?? null) : null,
        },
        select: publicUserSelect,
      });
      return this.issueToken(user);
    } catch (e) {
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === 'P2002'
      ) {
        throw new ConflictException('Email is already registered');
      }
      throw e;
    }
  }

  async login({ email, password }: LoginDto): Promise<AuthResponse> {
    const user = await this.prisma.user.findUnique({ where: { email } });
    const valid = await bcrypt.compare(
      password,
      user?.passwordHash ?? this.dummyHash,
    );
    if (!user || !valid) {
      throw new UnauthorizedException(INVALID_CREDENTIALS);
    }
    return this.issueToken(toPublicUser(user));
  }

  /** The caller's current profile; 401 if the account no longer exists. */
  async me(userId: string): Promise<PublicUser> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: publicUserSelect,
    });
    if (!user) throw new UnauthorizedException('Invalid or expired token');
    return user;
  }

  private async issueToken(user: PublicUser): Promise<AuthResponse> {
    const payload: JwtPayload = {
      sub: user.id,
      role: user.role,
      name: user.name,
    };
    return { accessToken: await this.jwt.signAsync(payload), user };
  }
}
