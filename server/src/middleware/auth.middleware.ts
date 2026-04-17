import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { envelopeError } from "../utils/response";

export type JwtUser = {
  id: string;
  role: "candidate" | "interviewer";
  email: string;
  name: string;
};

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: JwtUser;
    }
  }
}

export function authMiddleware(req: Request, res: Response, next: NextFunction) {
  const header = req.header("Authorization");
  if (!header || !header.startsWith("Bearer ")) {
    console.log("AuthMiddleware: Missing or invalid Authorization header");
    return envelopeError(res, "Unauthorized", 401);
  }

  const token = header.slice("Bearer ".length).trim();
  if (!token) {
    console.log("AuthMiddleware: Missing token in header");
    return envelopeError(res, "Unauthorized", 401);
  }

  try {
    const secret = process.env.JWT_SECRET || "";
    if (!secret) {
      console.log("AuthMiddleware: JWT_SECRET is missing in environment");
      return envelopeError(res, "Unauthorized", 401);
    }
    const decoded = jwt.verify(token, secret) as JwtUser;
    req.user = decoded;
    return next();
  } catch (err: any) {
    console.log("AuthMiddleware: JWT verification failed", err.message);
    return envelopeError(res, "Unauthorized", 401);
  }
}

