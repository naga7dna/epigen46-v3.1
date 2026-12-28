/**
 * Authentication for epigen46 v3.
 *
 * - Username + password accounts stored in SQLite (Prisma)
 * - Passwords hashed with scrypt (node crypto, no external deps)
 * - DB-backed sessions delivered via an httpOnly cookie
 * - Auto-seed on first use:
 *     • admin account  nagaraj / nagaraj  (isAdmin)
 *     • the optional Groq key from GROQ_API_KEY
 *     • a default catalog of Groq models (auto-switch capable)
 */

import { randomBytes, scryptSync, timingSafeEqual, createHash } from "crypto";
import { cookies } from "next/headers";
import { NextRequest } from "next/server";
import { db } from "./db";

export const SESSION_COOKIE = "epigen_session";
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

/* optional Groq key for deployments that configure a shared default */
export const DEFAULT_GROQ_KEY = process.env.GROQ_API_KEY ?? "";

/* default Groq model catalog (admin can add/remove/toggle later) */
export const DEFAULT_GROQ_MODELS: { modelId: string; name: string }[] = [
  { modelId: "llama-3.3-70b-versatile", name: "Llama 3.3 70B Versatile" },
  { modelId: "openai/gpt-oss-120b", name: "GPT-OSS 120B" },
  { modelId: "llama-3.1-8b-instant", name: "Llama 3.1 8B Instant" },
  { modelId: "meta-llama/llama-4-scout-17b-16e-instruct", name: "Llama 4 Scout 17B" },
  { modelId: "qwen/qwen3-32b", name: "Qwen 3 32B" },
  { modelId: "gemma2-9b-it", name: "Gemma 2 9B" },
];

/* ------------------------------ password hash ----------------------------- */

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, hash] = stored.split(":");
  if (!salt || !hash) return false;
  const candidate = scryptSync(password, salt, 64);
  const expected = Buffer.from(hash, "hex");
  if (candidate.length !== expected.length) return false;
  return timingSafeEqual(candidate, expected);
}

/* --------------------------------- seeding -------------------------------- */

let seeded = false;

/** Idempotent seed of admin account, default key and default models. */
export async function ensureSeed(): Promise<void> {
  if (seeded) return;
  try {
    // 1. admin account nagaraj / nagaraj
    const existingAdmin = await db.user.findUnique({ where: { username: "nagaraj" } });
    if (!existingAdmin) {
      await db.user.create({
        data: {
          username: "nagaraj",
          passwordHash: hashPassword("nagaraj"),
          isAdmin: true,
        },
      });
    }

    // 2. default Groq key (only if no groq key exists at all)
    const keyCount = await db.aIKey.count({ where: { provider: "groq" } });
    if (keyCount === 0 && DEFAULT_GROQ_KEY) {
      await db.aIKey.create({
        data: {
          provider: "groq",
          keyValue: DEFAULT_GROQ_KEY,
          label: "Default free key",
          isActive: true,
        },
      });
    }

    // 3. default model catalog
    const modelCount = await db.modelConfig.count({ where: { provider: "groq" } });
    if (modelCount === 0) {
      await db.modelConfig.createMany({
        data: DEFAULT_GROQ_MODELS.map((m, i) => ({
          provider: "groq",
          modelId: m.modelId,
          name: m.name,
          enabled: true,
          sortOrder: i,
        })),
      });
    }

    // 4. per-user project for the admin (so old data stays reachable)
    const admin = await db.user.findUnique({ where: { username: "nagaraj" } });
    if (admin) {
      const adminProject = await db.project.findFirst({
        where: { ownerUserId: admin.id },
      });
      if (!adminProject) {
        // adopt the legacy shared project if one exists, else create one
        const legacy = await db.project.findFirst({ where: { ownerUserId: null } });
        if (legacy) {
          await db.project.update({
            where: { id: legacy.id },
            data: { ownerUserId: admin.id, name: "Nagaraj's project" },
          });
        } else {
          await db.project.create({
            data: { name: "Nagaraj's project", ownerUserId: admin.id },
          });
        }
      }
    }

    seeded = true;
  } catch {
    // Seeding is best-effort; routes still work if it fails.
  }
}

/* --------------------------------- sessions ------------------------------- */

export function newSessionToken(): string {
  return randomBytes(32).toString("hex");
}

export async function createSession(userId: string): Promise<string> {
  const token = newSessionToken();
  await db.session.create({
    data: {
      token,
      userId,
      expiresAt: new Date(Date.now() + SESSION_TTL_MS),
    },
  });
  return token;
}

export type SessionUser = {
  id: string;
  username: string;
  isAdmin: boolean;
  preferredModel: string | null;
};

export async function getSessionUser(req: NextRequest): Promise<SessionUser | null> {
  try {
    const token =
      req.cookies.get(SESSION_COOKIE)?.value ??
      (await cookies()).get(SESSION_COOKIE)?.value;
    if (!token) return null;
    const session = await db.session.findUnique({
      where: { token },
      include: { user: true },
    });
    if (!session) return null;
    if (session.expiresAt.getTime() < Date.now()) {
      await db.session.delete({ where: { id: session.id } }).catch(() => {});
      return null;
    }
    return {
      id: session.user.id,
      username: session.user.username,
      isAdmin: session.user.isAdmin,
      preferredModel: session.user.preferredModel,
    };
  } catch {
    return null;
  }
}

/** Session user or null — never throws. */
export async function maybeUser(req: NextRequest): Promise<SessionUser | null> {
  return getSessionUser(req);
}

export async function destroySession(req: NextRequest): Promise<void> {
  try {
    const token = req.cookies.get(SESSION_COOKIE)?.value;
    if (token) {
      await db.session.deleteMany({ where: { token } });
    }
  } catch {
    /* best effort */
  }
}

/* ------------------------------ activity log ------------------------------ */

export async function logActivity(opts: {
  userId: string;
  action: string;
  detail?: string;
  provider?: string;
  model?: string;
  autoSwitched?: boolean;
  tokensIn?: number;
  tokensOut?: number;
}): Promise<void> {
  try {
    await db.activityLog.create({
      data: {
        userId: opts.userId,
        action: opts.action,
        detail: opts.detail?.slice(0, 500) ?? null,
        provider: opts.provider ?? null,
        model: opts.model ?? null,
        autoSwitched: opts.autoSwitched ?? false,
        tokensIn: Math.round(opts.tokensIn ?? 0),
        tokensOut: Math.round(opts.tokensOut ?? 0),
      },
    });
    await db.user
      .update({ where: { id: opts.userId }, data: { lastActiveAt: new Date() } })
      .catch(() => {});
  } catch {
    /* best effort */
  }
}

/* ------------------------------ project scope ----------------------------- */

/**
 * The project a request operates on.
 *
 * Priority:
 *  1. the epigen_project cookie (set when the user creates / switches projects
 *     in the TopBar workspace dropdown) — only if it is owned by this user
 *  2. the user's most recently updated project (created on first use)
 *  3. the oldest shared project (anonymous requests)
 */
export async function getOrCreateUserProject(
  user: SessionUser | null
): Promise<{ id: string; name: string }> {
  if (user) {
    const cookieProjectId = (await cookies()).get("epigen_project")?.value ?? null;
    if (cookieProjectId) {
      const owned = await db.project.findFirst({
        where: { id: cookieProjectId, ownerUserId: user.id },
      });
      if (owned) return { id: owned.id, name: owned.name };
      /* stale cookie (deleted project / other user's) → fall through */
    }
    const project =
      (await db.project.findFirst({
        where: { ownerUserId: user.id },
        orderBy: { updatedAt: "desc" },
      })) ??
      (await db.project.create({
        data: { name: `${user.username}'s project`, ownerUserId: user.id },
      }));
    return { id: project.id, name: project.name };
  }
  let project = await db.project.findFirst({ orderBy: { createdAt: "asc" } });
  if (!project) project = await db.project.create({ data: { name: "Shared project" } });
  return { id: project.id, name: project.name };
}

/* ------------------------------ key masking ------------------------------- */

export function maskKey(key: string): string {
  if (key.length <= 12) return `${key.slice(0, 4)}…${key.slice(-4)}`;
  return `${key.slice(0, 7)}…${key.slice(-4)}`;
}

export function keyFingerprint(key: string): string {
  return createHash("sha256").update(key).digest("hex").slice(0, 10);
}
