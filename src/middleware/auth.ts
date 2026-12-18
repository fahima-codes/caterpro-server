import { NextFunction, Request, Response } from "express";
import { createLocalJWKSet, createRemoteJWKSet, jwtVerify, JWK } from "jose";
import { ObjectId } from "mongodb";
import { collections } from "../config/db";
import { env } from "../config/env";
import { UserRole } from "../types";

export interface AuthenticatedUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  image?: string | null;
  isActive: boolean;
  businessName?: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
    }
  }
}

let remoteJWKS: ReturnType<typeof createRemoteJWKSet> | null = null;

function getRemoteJWKS() {
  if (!remoteJWKS) {
    remoteJWKS = createRemoteJWKSet(new URL(`${env.betterAuthUrl}/api/auth/jwks`));
  }
  return remoteJWKS;
}

/**
 * Verifies a BetterAuth-signed JWT token using public keys stored in MongoDB `jwks`
 * (fast, zero network hop) with automatic fallback to BetterAuth's remote JWKS endpoint.
 */
async function verifyBetterAuthJWT(token: string) {
  const jwksDocs = await collections().jwks.find({}).toArray();

  if (jwksDocs.length > 0) {
    const keys: JWK[] = [];
    for (const doc of jwksDocs) {
      if (typeof doc.publicKey === "string") {
        try {
          const parsed = JSON.parse(doc.publicKey) as JWK;
          keys.push({ ...parsed, kid: parsed.kid || String(doc.id || doc._id) });
        } catch {
          // Ignore malformed key entries and try remaining keys
        }
      }
    }

    if (keys.length > 0) {
      const localJWKS = createLocalJWKSet({ keys });
      try {
        const { payload } = await jwtVerify(token, localJWKS, {
          issuer: env.jwtIssuer,
          audience: env.jwtAudience,
        });
        return payload;
      } catch {
        // Fallback to remote JWKS in case issuer/audience or key rotation differs
      }
    }
  }

  const { payload } = await jwtVerify(token, getRemoteJWKS(), {
    issuer: env.jwtIssuer,
    audience: env.jwtAudience,
  });
  return payload;
}

async function resolveUserFromToken(token: string): Promise<AuthenticatedUser> {
  const payload = await verifyBetterAuthJWT(token);
  const sub = typeof payload.sub === "string" ? payload.sub : "";
  const email = typeof payload.email === "string" ? payload.email : "";

  if (!sub && !email) {
    throw new Error("Token missing subject claim");
  }

  const queryOr: Record<string, unknown>[] = [];
  if (sub) {
    queryOr.push({ id: sub });
    if (ObjectId.isValid(sub)) {
      queryOr.push({ _id: new ObjectId(sub) });
    }
  }
  if (email) {
    queryOr.push({ email });
  }

  const userDoc = await collections().users.findOne({ $or: queryOr });
  if (!userDoc) {
    throw new Error("Authenticated user record not found");
  }

  const userId = userDoc.id || userDoc._id.toString();
  const role: UserRole =
    userDoc.role === "admin" || userDoc.role === "manager" ? userDoc.role : "customer";

  return {
    id: userId,
    email: userDoc.email,
    name: userDoc.name,
    role,
    image: userDoc.image,
    isActive: userDoc.isActive !== false,
    businessName: userDoc.businessName,
  };
}

export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return res.status(401).json({
        success: false,
        message: "Authentication required. Missing Bearer token.",
      });
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      return res.status(401).json({
        success: false,
        message: "Authentication required. Empty token.",
      });
    }

    const user = await resolveUserFromToken(token);
    if (!user.isActive) {
      return res.status(403).json({
        success: false,
        message: "Your account has been deactivated. Contact platform support.",
      });
    }

    req.user = user;
    return next();
  } catch (err) {
    return res.status(401).json({
      success: false,
      message: "Invalid or expired authentication token.",
      details: err instanceof Error ? err.message : undefined,
    });
  }
}

export async function optionalAuth(req: Request, _res: Response, next: NextFunction) {
  try {
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith("Bearer ")) {
      const token = authHeader.slice(7).trim();
      if (token) {
        const user = await resolveUserFromToken(token);
        if (user.isActive) {
          req.user = user;
        }
      }
    }
  } catch {
    // Optional auth silently ignores invalid tokens
  }
  next();
}

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: "Authentication required.",
      });
    }
    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        message: `Access denied. Required role: ${allowedRoles.join(" or ")}.`,
      });
    }
    return next();
  };
}
