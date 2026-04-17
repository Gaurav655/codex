import { GoogleGenerativeAI } from "@google/generative-ai";

function stripJsonFences(text: string) {
  return text.replace(/```(?:json)?/gi, "").replace(/```/g, "").trim();
}

async function generateJson<T>(system: string, user: string): Promise<T> {
  const isMock = process.env.MOCK_GEMINI === "true";
  
  if (isMock) {
    if (system.includes("conduct a live") || system.includes("live interview")) {
      // Return a sequence of questions, but never end automatically in mock mode
      const match = user.match(/History:\n([\s\S]*)\n\n/);
      const historyStr = match ? match[1] : "";
      const messageCount = historyStr.split("\n").filter(line => line.trim()).length;
      
      const mockQuestions = [
        "Hello! Thank you for joining. Can you tell me about your experience with relevant technologies for this role?",
        "That's interesting. Can you go deeper into how you use the MERN stack for state management?",
        "How do you handle performance optimization in large scale React applications?",
        "Tell me about a time you had to debug a complex backend issue.",
        "What are your thoughts on microservices vs monoliths for this specific role?",
      ];
      
      const questionIndex = Math.floor(messageCount / 2) % mockQuestions.length;
      return {
        nextQuestion: mockQuestions[questionIndex],
        isEnded: false,
      } as any as T;
    }
    if (system.includes("technical interviewer")) {
      return {
        title: "Mock: Two Sum",
        description: "Given an array of integers `nums` and an integer `target`, return indices of the two numbers such that they add up to `target`.",
        examples: [{ input: "nums = [2,7,11,15], target = 9", output: "[0,1]", explanation: "2+7=9" }],
        constraints: ["2 <= nums.length <= 10^4"],
      } as any as T;
    }
    if (system.includes("senior hiring manager")) {
      return {
        approach: "The candidate communicated clearly and showed strong technical intuition. (MOCK_GEMINI)",
        timeComplexity: "N/A",
        spaceComplexity: "N/A",
        codeQuality: "Excellent communication.",
        optimizationSuggestions: ["Try to give more specific examples from past projects."],
        overallScore: 9,
      } as any as T;
    }
    return {
      approach: "Your approach seems solid! (MOCK_GEMINI is enabled)",
      timeComplexity: "O(n)",
      spaceComplexity: "O(1)",
      codeQuality: "Good",
      optimizationSuggestions: ["Consider using a hash map for faster lookups."],
      overallScore: 8,
    } as any as T;
  }

  const apiKey = process.env.GEMINI_API_KEY || "";
  if (!apiKey) throw new Error("GEMINI_API_KEY is missing");

  const genAI = new GoogleGenerativeAI(apiKey);
  const model = genAI.getGenerativeModel({
    model: "gemini-1.5-flash",
    systemInstruction: system,
    generationConfig: {
      responseMimeType: "application/json",
      temperature: 0.4,
    },
  });

  try {
    const result = await model.generateContent(user);
    const text = result.response.text();
    const cleaned = stripJsonFences(text);
    try {
      return JSON.parse(cleaned) as T;
    } catch {
      throw new Error("AI response was not valid JSON");
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Gemini request failed";
    throw new Error(msg);
  }
}

export type GeminiAnalysis = {
  approach: string;
  timeComplexity: string;
  spaceComplexity: string;
  codeQuality: string;
  optimizationSuggestions: string[];
  overallScore: number;
};

export type GeminiMockQuestion = {
  title: string;
  description: string;
  examples: Array<{ input: string; output: string; explanation: string }>;
  constraints: string[];
};

export async function analyzeCodeWithGemini(params: {
  problem: string;
  code: string;
  language: string;
}): Promise<GeminiAnalysis> {
  const system =
    "You are a senior software engineer reviewing interview code. Respond ONLY with valid JSON. No markdown fences. No extra text.";
  const user = `Problem: ${params.problem}\nLanguage: ${params.language}\nCode: ${params.code}\n\nReturn this exact JSON structure:\n{\n  \"approach\": \"string\",\n  \"timeComplexity\": \"string\",\n  \"spaceComplexity\": \"string\",\n  \"codeQuality\": \"string\",\n  \"optimizationSuggestions\": [\"string\"],\n  \"overallScore\": number between 1 and 10\n}`;

  return generateJson<GeminiAnalysis>(system, user);
}

export async function generateMockQuestionWithGemini(params: {
  difficulty: "easy" | "medium" | "hard";
}): Promise<GeminiMockQuestion> {
  const system =
    "You are a technical interviewer creating coding problems. Respond ONLY with valid JSON. No markdown fences. No extra text.";
  const user = `Generate a ${params.difficulty} level coding interview question. Return this exact JSON structure:\n{\n  \"title\": \"string\",\n  \"description\": \"string in markdown format\",\n  \"examples\": [\n    {\n      \"input\": \"string\",\n      \"output\": \"string\",\n      \"explanation\": \"string\"\n    }\n  ],\n  \"constraints\": [\"string\"]\n}`;

  return generateJson<GeminiMockQuestion>(system, user);
}

export async function generateLiveInterviewStep(params: {
  role: string;
  history: Array<{ role: "user" | "assistant"; content: string }>;
  previousContext?: string;
}): Promise<{ nextQuestion: string; isEnded: boolean }> {
  const system = `You are an expert technical interviewer for a ${params.role} position.
Your goal is to conduct a highly personalized, deep-dive technical live interview.
- PREVIOUS CONTEXT: ${params.previousContext || "None"} (Use this to avoid repeating questions and to follow up on known strengths/weaknesses).
- CORE INSTRUCTIONS:
    1. Ask specific, challenging questions about the technologies the candidate mentions (e.g., if they mention MERN, ask about React hooks, Node.js event loop, etc.).
    2. Use the conversation history to ask follow-up questions that probe deeper into their technical understanding.
    3. Keep responses concise (1-2 sentences) as they will be spoken aloud.
    4. DO NOT end the interview yourself unless the user specifically asks to end or stop.
    5. Respond ONLY with valid JSON. No markdown fences.`;

  const user = `History:\n${params.history.map((m) => `${m.role}: ${m.content}`).join("\n")}\n\nReturn this exact JSON structure:\n{\n  \"nextQuestion\": \"string\",\n  \"isEnded\": false\n}`;

  return generateJson<{ nextQuestion: string; isEnded: boolean }>(system, user);
}

export async function generateLiveInterviewReview(params: {
  role: string;
  history: Array<{ role: "user" | "assistant"; content: string }>;
}): Promise<GeminiAnalysis> {
  const system = `You are a senior hiring manager. Review the following ${params.role} interview and provide detailed feedback. Respond ONLY with valid JSON. No markdown fences.`;
  const user = `History:\n${params.history.map((m) => `${m.role}: ${m.content}`).join("\n")}\n\nReturn this exact JSON structure:\n{\n  \"approach\": \"string\",\n  \"timeComplexity\": \"string (N/A if not technical)\",\n  \"spaceComplexity\": \"string (N/A if not technical)\",\n  \"codeQuality\": \"string (N/A if no code)\",\n  \"optimizationSuggestions\": [\"string\"],\n  \"overallScore\": number between 1 and 10\n}`;

  return generateJson<GeminiAnalysis>(system, user);
}

