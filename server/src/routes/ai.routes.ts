import { Router } from "express";
import { analyze, mockGenerate, mockSubmit, liveInterviewNext, liveInterviewFinalize } from "../controllers/ai.controller";
import { authMiddleware } from "../middleware/auth.middleware";

export const aiRoutes = Router();

aiRoutes.post("/analyze", analyze);
aiRoutes.post("/mock/generate", mockGenerate);
aiRoutes.post("/mock/submit", authMiddleware, mockSubmit);
aiRoutes.post("/live/next", liveInterviewNext);
aiRoutes.post("/live/finalize", authMiddleware, liveInterviewFinalize);

