import type { Request, Response } from "express";
import { z } from "zod";
import { envelopeError, envelopeOk } from "../utils/response";
import {
  analyzeCodeWithGemini,
  generateMockQuestionWithGemini,
  generateLiveInterviewStep,
  generateLiveInterviewReview,
} from "../services/gemini.service";
import { MockSession } from "../models/MockSession";

const analyzeSchema = z.object({
  problem: z.string().min(1),
  code: z.string().min(1),
  language: z.string().min(1),
});

const generateMockSchema = z.object({
  difficulty: z.enum(["easy", "medium", "hard"]),
});

const submitMockSchema = z.object({
  question: z.object({
    title: z.string().min(1),
    description: z.string().min(1),
    difficulty: z.string().min(1),
  }),
  code: z.string().min(1),
  language: z.string().min(1),
});

const liveNextSchema = z.object({
  role: z.string().min(1),
  history: z.array(z.object({
    role: z.enum(["user", "assistant"]),
    content: z.string(),
  })),
});

const liveFinalizeSchema = z.object({
  role: z.string().min(1),
  history: z.array(z.object({
    role: z.enum(["user", "assistant"]),
    content: z.string(),
  })),
});

export async function analyze(req: Request, res: Response) {
  const parsed = analyzeSchema.safeParse(req.body);
  if (!parsed.success) return envelopeError(res, parsed.error.message, 400);

  try {
    const feedback = await analyzeCodeWithGemini(parsed.data);
    return envelopeOk(res, feedback);
  } catch (err) {
    const message = err instanceof Error ? err.message : "AI analysis failed";
    return envelopeError(res, message, 500);
  }
}

export async function mockGenerate(req: Request, res: Response) {
  const parsed = generateMockSchema.safeParse(req.body);
  if (!parsed.success) return envelopeError(res, parsed.error.message, 400);

  try {
    const question = await generateMockQuestionWithGemini(parsed.data);
    return envelopeOk(res, question);
  } catch (err) {
    const message = err instanceof Error ? err.message : "AI generation failed";
    return envelopeError(res, message, 500);
  }
}

export async function mockSubmit(req: Request, res: Response) {
  const user = req.user;
  if (!user) return envelopeError(res, "Unauthorized", 401);

  const parsed = submitMockSchema.safeParse(req.body);
  if (!parsed.success) return envelopeError(res, parsed.error.message, 400);

  try {
    const problem = `${parsed.data.question.title}\n\n${parsed.data.question.description}`;
    const feedback = await analyzeCodeWithGemini({
      problem,
      code: parsed.data.code,
      language: parsed.data.language,
    });

    await MockSession.create({
      candidateId: user.id,
      question: parsed.data.question,
      submittedCode: parsed.data.code,
      language: parsed.data.language,
      aiFeedback: feedback,
    });

    return envelopeOk(res, feedback);
  } catch (err) {
    const message = err instanceof Error ? err.message : "AI submit failed";
    return envelopeError(res, message, 500);
  }
}

export async function liveInterviewNext(req: Request, res: Response) {
  const user = req.user;
  const parsed = liveNextSchema.safeParse(req.body);
  if (!parsed.success) return envelopeError(res, parsed.error.message, 400);

  try {
    let previousContext = "";
    if (user) {
      const prevSessions = await MockSession.find({ candidateId: user.id })
        .sort({ createdAt: -1 })
        .limit(3);
      
      if (prevSessions.length > 0) {
        previousContext = prevSessions.map(s => {
          const score = s.aiFeedback?.overallScore || "N/A";
          const roleStr = s.role || "Coding";
          return `Role: ${roleStr}, Score: ${score}, Feedback: ${s.aiFeedback?.approach?.substring(0, 100)}...`;
        }).join(" | ");
      }
    }

    const result = await generateLiveInterviewStep({
      ...parsed.data,
      previousContext,
    });
    return envelopeOk(res, result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "AI generation failed";
    return envelopeError(res, message, 500);
  }
}

export async function liveInterviewFinalize(req: Request, res: Response) {
  const user = req.user;
  if (!user) return envelopeError(res, "Unauthorized", 401);

  const parsed = liveFinalizeSchema.safeParse(req.body);
  if (!parsed.success) return envelopeError(res, parsed.error.message, 400);

  try {
    const feedback = await generateLiveInterviewReview(parsed.data);

    await MockSession.create({
      candidateId: user.id,
      type: "live",
      role: parsed.data.role,
      conversation: parsed.data.history,
      aiFeedback: feedback,
    });

    return envelopeOk(res, feedback);
  } catch (err) {
    const message = err instanceof Error ? err.message : "AI review failed";
    return envelopeError(res, message, 500);
  }
}

