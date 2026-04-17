"use client";

import { useState, useEffect, useRef } from "react";
import dynamic from "next/dynamic";
import { api } from "@/lib/api";
import type { ApiEnvelope } from "@/types";
import type { MockQuestion, AiFeedback } from "@/types";
import { useCodeEditor, LANGUAGE_OPTIONS } from "@/hooks/useCodeEditor";
import { DifficultyBadge } from "@/components/shared/DifficultyBadge";
import { LoadingSpinner } from "@/components/shared/LoadingSpinner";
import ReactMarkdown from "react-markdown";
import { useVoiceAI } from "@/hooks/useVoiceAI";

const MonacoEditor = dynamic(() => import("@monaco-editor/react"), {
  ssr: false,
  loading: () => <div className="h-64 bg-panel flex items-center justify-center text-muted">Loading editor...</div>,
});

type Step = "select" | "code" | "feedback" | "live-role" | "live-interview" | "live-review";

type ConversationMessage = {
  role: "user" | "assistant";
  content: string;
};

const DIFFICULTIES = ["easy", "medium", "hard"] as const;

export default function MockInterviewPage() {
  const [step, setStep] = useState<Step>("select");
  const [difficulty, setDifficulty] = useState<"easy" | "medium" | "hard">("medium");
  const [question, setQuestion] = useState<MockQuestion | null>(null);
  const [loadingQuestion, setLoadingQuestion] = useState(false);
  const [feedback, setFeedback] = useState<AiFeedback | null>(null);
  const [loadingFeedback, setLoadingFeedback] = useState(false);
  const [error, setError] = useState("");
  const [voiceMode, setVoiceMode] = useState(false);

  // Live Interview State
  const [role, setRole] = useState("");
  const [conversation, setConversation] = useState<ConversationMessage[]>([]);
  const [isLiveLoading, setIsLiveLoading] = useState(false);
  const [isLiveEnded, setIsLiveEnded] = useState(false);
  const lastSpokenRef = useRef("");

  const { isListening, transcript, startListening, stopListening, speak, setTranscript, isSupported } = useVoiceAI();

  const {
    code,
    language,
    setLanguage,
    handleEditorChange,
    languageOptions,
  } = useCodeEditor("python");

  const generateQuestion = async () => {
    setLoadingQuestion(true);
    setError("");
    try {
      const { data } = await api.post<ApiEnvelope<MockQuestion>>("/ai/mock/generate", {
        difficulty,
      });
      if (data.success && data.data) {
        setQuestion(data.data);
        setStep("code");
        if (voiceMode) {
          speak(`I've generated a ${difficulty} difficulty question for you. It's titled: ${data.data.title}. I'll wait for you to explain your approach or start coding.`, () => {
            startListening();
          });
        }
      } else {
        setError(data.error ?? "Failed to generate question");
      }
    } catch (err: any) {
      setError(err.response?.data?.error ?? "Failed to generate question");
    } finally {
      setLoadingQuestion(false);
    }
  };

  const submitForReview = async () => {
    if (!question) return;
    if (voiceMode) stopListening();
    setLoadingFeedback(true);
    setError("");
    try {
      const { data } = await api.post<ApiEnvelope<AiFeedback>>("/ai/mock/submit", {
        question: {
          title: question.title,
          description: question.description,
          difficulty,
        },
        code,
        language,
      });
      if (data.success && data.data) {
        setFeedback(data.data);
        setStep("feedback");
        if (voiceMode) {
          speak(`Success! I've analyzed your solution. Your overall score is ${data.data.overallScore} out of 10. You can see the detailed feedback on your screen.`);
        }
      } else {
        setError(data.error ?? "Failed to submit for review");
      }
    } catch (err: any) {
      setError(err.response?.data?.error ?? "Failed to submit for review");
    } finally {
      setLoadingFeedback(false);
    }
  };

  const startLiveInterview = async () => {
    if (!role.trim()) {
      setError("Please enter a role.");
      return;
    }
    setError("");
    setIsLiveLoading(true);
    setStep("live-interview");
    try {
      const { data } = await api.post<ApiEnvelope<{ nextQuestion: string; isEnded: boolean }>>("/ai/live/next", {
        role,
        history: [],
      });
      if (data.success && data.data) {
        const nextMsg: ConversationMessage = { role: "assistant", content: data.data.nextQuestion };
        setConversation([nextMsg]);
        speak(data.data.nextQuestion, () => startListening());
      }
    } catch (err: any) {
      setError(err.response?.data?.error ?? "Failed to start interview");
    } finally {
      setIsLiveLoading(false);
    }
  };

  const submitLiveAnswer = async () => {
    const answer = transcript.trim();
    if (!answer) return;

    stopListening();
    setTranscript("");
    const userMsg: ConversationMessage = { role: "user", content: answer };
    const newHistory = [...conversation, userMsg];
    setConversation(newHistory);
    setIsLiveLoading(true);

    try {
      const { data } = await api.post<ApiEnvelope<{ nextQuestion: string; isEnded: boolean }>>("/ai/live/next", {
        role,
        history: newHistory,
      });

      if (data.success && data.data) {
        if (data.data.isEnded) {
          // Fallback if AI decides to end, but we prioritize the manual button now
          setIsLiveEnded(true);
          finalizeLiveInterview(newHistory);
        } else {
          const assistantMsg: ConversationMessage = { role: "assistant", content: data.data.nextQuestion };
          setConversation((prev) => [...prev, assistantMsg]);
          speak(data.data.nextQuestion, () => startListening());
        }
      }
    } catch (err: any) {
      setError(err.response?.data?.error ?? "Failed to get next question");
    } finally {
      setIsLiveLoading(false);
    }
  };

  const handleManualEnd = () => {
    stopListening();
    finalizeLiveInterview(conversation);
  };

  const finalizeLiveInterview = async (history: ConversationMessage[]) => {
    setIsLiveLoading(true);
    try {
      const { data } = await api.post<ApiEnvelope<AiFeedback>>("/ai/live/finalize", {
        role,
        history,
      });
      if (data.success && data.data) {
        setFeedback(data.data);
        setStep("live-review");
        speak("Interview complete. I've prepared a performance review for you.");
      }
    } catch (err: any) {
      setError(err.response?.data?.error ?? "Failed to finalize interview");
    } finally {
      setIsLiveLoading(false);
    }
  };

  return (
    <div className="p-6 max-w-4xl mx-auto">
      <h1 className="text-2xl font-bold text-text mb-6">AI Mock Interview</h1>

      {step === "select" && (
        <div className="space-y-8">
          <div className="rounded-xl border border-border bg-card p-6 space-y-4">
            <h2 className="text-lg font-semibold text-text">Coding Challenge</h2>
            <p className="text-muted">Generate a data structures or algorithms question and solve it with AI feedback.</p>
            <div className="flex flex-col gap-4">
              <div className="flex gap-2">
                {DIFFICULTIES.map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setDifficulty(d)}
                    className="px-4 py-2 rounded-md border border-border font-medium capitalize hover:bg-card data-[active]:bg-accent data-[active]:text-white data-[active]:border-accent"
                    data-active={difficulty === d}
                  >
                    {d}
                  </button>
                ))}
              </div>
              {isSupported && (
                <label className="flex items-center gap-2 cursor-pointer group">
                  <div className="relative inline-flex h-6 w-11 items-center rounded-full bg-neutral-800 transition-colors group-hover:bg-neutral-700">
                    <input
                      type="checkbox"
                      className="sr-only"
                      checked={voiceMode}
                      onChange={(e) => setVoiceMode(e.target.checked)}
                    />
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                        voiceMode ? "translate-x-6" : "translate-x-1"
                      }`}
                    />
                  </div>
                  <span className="text-sm font-medium text-text">Enable Voice Mode (AI will speak)</span>
                </label>
              )}
            </div>
            <button
              type="button"
              onClick={generateQuestion}
              disabled={loadingQuestion}
              className="inline-flex items-center gap-2 rounded-lg bg-accent px-4 py-2 text-white font-medium hover:bg-accent-hover disabled:opacity-50"
            >
              {loadingQuestion && <LoadingSpinner size="sm" />}
              Generate Question
            </button>
          </div>

          <div className="rounded-xl border border-border bg-card p-6 space-y-4 relative overflow-hidden">
            <div className="absolute top-0 right-0 p-3">
              <span className="bg-success/10 text-success text-[10px] font-bold uppercase tracking-wider px-2 py-1 rounded">New</span>
            </div>
            <h2 className="text-lg font-semibold text-text">Live AI Interview</h2>
            <p className="text-muted">A conversational, voice-enabled interview tailored to a specific role. Just like a real interview.</p>
            <button
              type="button"
              onClick={() => setStep("live-role")}
              className="inline-flex items-center gap-2 rounded-lg border border-accent text-accent px-4 py-2 font-medium hover:bg-accent hover:text-white transition-colors"
            >
              Start Live Interview
            </button>
          </div>
        </div>
      )}

      {step === "live-role" && (
        <div className="space-y-6">
          <div className="rounded-xl border border-border bg-card p-6 space-y-4">
            <h2 className="text-lg font-semibold text-text">What role are you interviewing for?</h2>
            <p className="text-sm text-muted">Example: Senior Frontend Developer, Product Manager, Backend Engineer...</p>
            <input
              type="text"
              value={role}
              onChange={(e) => setRole(e.target.value)}
              placeholder="Enter specific role..."
              className="w-full bg-background border border-border rounded-lg px-4 py-3 text-text focus:outline-none focus:ring-2 focus:ring-accent"
              onKeyDown={(e) => e.key === "Enter" && startLiveInterview()}
            />
            {error && <p className="text-sm text-danger">{error}</p>}
            <div className="flex gap-2 pt-2">
              <button
                onClick={() => setStep("select")}
                className="px-4 py-2 rounded-md border border-border text-muted hover:text-text"
              >
                Back
              </button>
              <button
                onClick={startLiveInterview}
                disabled={isLiveLoading}
                className="inline-flex items-center gap-2 rounded-lg bg-accent px-4 py-2 text-white font-medium hover:bg-accent-hover disabled:opacity-50"
              >
                {isLiveLoading && <LoadingSpinner size="sm" />}
                Begin Interview
              </button>
            </div>
          </div>
        </div>
      )}

      {step === "live-interview" && (
        <div className="space-y-6 flex flex-col items-center">
          <div className="w-full h-96 rounded-2xl border border-border bg-card shadow-2xl overflow-hidden flex flex-col relative">
            <div className="bg-panel border-b border-border px-4 py-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-2 h-2 rounded-full bg-success animate-pulse" />
                <span className="text-xs font-medium text-text uppercase tracking-widest">{role} Interview</span>
              </div>
              <div className="text-[10px] text-muted">LIVE SESSION</div>
            </div>

            <div className="flex-1 p-6 overflow-y-auto space-y-4">
              {conversation.map((msg, i) => (
                <div
                  key={i}
                  className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}
                >
                  <div
                    className={`max-w-[80%] rounded-2xl px-4 py-2 text-sm ${
                      msg.role === "user"
                        ? "bg-accent text-white rounded-tr-none"
                        : "bg-panel text-text border border-border rounded-tl-none"
                    }`}
                  >
                    {msg.content}
                  </div>
                </div>
              ))}
              {isLiveLoading && (
                <div className="flex justify-start">
                  <div className="bg-panel border border-border rounded-2xl rounded-tl-none px-4 py-3">
                    <LoadingSpinner size="sm" />
                  </div>
                </div>
              )}
            </div>

            <div className="p-4 bg-panel border-t border-border mt-auto">
              <div className="flex flex-col items-center gap-4">
                {isListening ? (
                  <div className="flex flex-col items-center animate-bounce">
                    <div className="w-12 h-12 rounded-full bg-danger flex items-center justify-center text-white shadow-lg cursor-pointer" onClick={stopListening}>
                      <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="6" y="6" width="12" height="12"></rect></svg>
                    </div>
                    <span className="text-[10px] font-bold text-danger mt-1 uppercase tracking-tighter">Listening</span>
                  </div>
                ) : (
                  <div className="w-12 h-12 rounded-full bg-accent flex items-center justify-center text-white shadow-lg cursor-pointer hover:scale-105 transition-transform" onClick={startListening}>
                    <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"></path><path d="M19 10v2a7 7 0 0 1-14 0v-2"></path><line x1="12" y1="19" x2="12" y2="23"></line><line x1="8" y1="23" x2="16" y2="23"></line></svg>
                  </div>
                )}

                <div className="w-full flex gap-2">
                  <input
                    type="text"
                    value={transcript}
                    onChange={(e) => setTranscript(e.target.value)}
                    placeholder="Type your answer or speak..."
                    className="flex-1 bg-background border border-border rounded-lg px-4 py-2 text-sm text-text focus:outline-none"
                    onKeyDown={(e) => e.key === "Enter" && submitLiveAnswer()}
                  />
                  <button
                    onClick={submitLiveAnswer}
                    disabled={isLiveLoading || !transcript.trim()}
                    className="bg-accent text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-accent-hover disabled:opacity-50"
                  >
                    Send
                  </button>
                </div>
              </div>
            </div>

            <div className="px-6 py-4 bg-panel/50 border-t border-border flex justify-between items-center">
              <button
                onClick={() => setStep("select")}
                className="text-xs text-muted hover:text-accent flex items-center gap-1 transition-colors"
                title="Exit without review"
              >
                <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m15 18-6-6 6-6"/></svg>
                Cancel Session
              </button>

              <button
                onClick={handleManualEnd}
                disabled={isLiveLoading || conversation.length < 2}
                className="bg-accent text-white px-4 py-2 rounded-lg text-sm font-bold hover:bg-accent-hover disabled:opacity-50 transition-all shadow-md active:scale-95"
              >
                End Interview & Get Review
              </button>
            </div>
          </div>
        </div>
      )}

      {(step === "feedback" || step === "live-review") && feedback && (
        <div className="rounded-xl border border-border bg-card overflow-hidden">
          <div className="bg-accent px-6 py-4 flex items-center justify-between">
            <h2 className="text-lg font-bold text-white">Interview Performance Review ({step === "live-review" ? role : "Coding"})</h2>
            <div className="flex items-center gap-2">
              <span className="text-white/80 text-sm font-medium">Overall Score</span>
              <span className="bg-white text-accent px-3 py-1 rounded-full font-bold text-xl">{feedback.overallScore}/10</span>
            </div>
          </div>
          
          <div className="p-6 space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1">
                <span className="text-xs font-bold text-muted uppercase tracking-widest">Approach</span>
                <p className="text-text leading-relaxed">{feedback.approach}</p>
              </div>
              <div className="space-y-1">
                <span className="text-xs font-bold text-muted uppercase tracking-widest">Code Quality / Communication</span>
                <p className="text-text leading-relaxed">{feedback.codeQuality}</p>
              </div>
            </div>

            <div className="border-t border-border pt-6">
              <span className="text-xs font-bold text-muted uppercase tracking-widest mb-4 block">Actionable Feedback</span>
              <ul className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {feedback.optimizationSuggestions?.map((s, i) => (
                  <li key={i} className="flex gap-3 items-start bg-panel p-3 rounded-lg border border-border/50">
                    <div className="w-5 h-5 rounded-full bg-accent/20 flex items-center justify-center text-accent mt-0.5 shrink-0">
                      <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5"/></svg>
                    </div>
                    <span className="text-sm text-text/90 italic">{s}</span>
                  </li>
                ))}
              </ul>
            </div>

            <button
              type="button"
              onClick={() => {
                setStep("select");
                setQuestion(null);
                setFeedback(null);
                setRole("");
                setConversation([]);
                setIsLiveEnded(false);
              }}
              className="w-full mt-4 rounded-lg bg-accent px-4 py-3 text-white font-bold hover:bg-accent-hover transition-colors shadow-lg shadow-accent/20"
            >
              Start New Mock Session
            </button>
          </div>
        </div>
      )}

      {step === "code" && question && (
        <div className="space-y-6">
          <div className="rounded-lg border border-border bg-card p-4">
            <h2 className="text-lg font-semibold text-text mb-2">{question.title}</h2>
            <DifficultyBadge difficulty={difficulty} className="mb-2" />
            <div className="prose prose-invert prose-sm max-w-none text-muted">
              <ReactMarkdown>{question.description}</ReactMarkdown>
            </div>
            {question.examples?.length > 0 && (
              <div className="mt-4">
                <h3 className="text-sm font-medium text-text mb-2">Examples</h3>
                {question.examples.map((ex, i) => (
                  <div key={i} className="rounded border border-border bg-background p-2 font-mono text-sm mb-2">
                    <p>Input: {ex.input}</p>
                    <p>Output: {ex.output}</p>
                    {ex.explanation && <p className="text-muted">{ex.explanation}</p>}
                  </div>
                ))}
              </div>
            )}
            {question.constraints?.length > 0 && (
              <ul className="list-disc list-inside text-sm text-muted mt-2">
                {question.constraints.map((c, i) => (
                  <li key={i}>{c}</li>
                ))}
              </ul>
            )}
          </div>
          <div>
            <label className="block text-sm font-medium text-muted mb-1">Language</label>
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value as "python" | "javascript" | "java" | "c++")}
              className="rounded-md border border-border bg-background px-3 py-2 text-text mb-2"
            >
              {languageOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </select>
            <div className="rounded-lg border border-border overflow-hidden">
              <MonacoEditor
                height="320px"
                language={language === "c++" ? "cpp" : language}
                value={code}
                onChange={handleEditorChange}
                theme="vs-dark"
                options={{ fontSize: 14, minimap: { enabled: false } }}
              />
            </div>
          </div>

          {voiceMode && (
            <div className="rounded-lg border border-border bg-panel p-4">
              <div className="flex items-center justify-between mb-2">
                <h2 className="text-sm font-medium text-text flex items-center gap-2">
                  <span className={`w-2 h-2 rounded-full ${isListening ? "bg-success animate-pulse" : "bg-neutral-600"}`} />
                  {isListening ? "Listening..." : "Microphone Off"}
                </h2>
                <button
                  type="button"
                  onClick={isListening ? stopListening : startListening}
                  className="text-xs text-accent hover:underline"
                >
                  {isListening ? "Stop" : "Start"} Listening
                </button>
              </div>
              <p className="text-sm text-muted italic min-h-[1.5rem]">
                {transcript || "Speak to explain your approach..."}
              </p>
            </div>
          )}

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setStep("select")}
              className="px-4 py-2 rounded-md border border-border text-muted hover:text-text"
            >
              Back
            </button>
            <button
              type="button"
              onClick={submitForReview}
              disabled={loadingFeedback}
              className="inline-flex items-center gap-2 rounded-lg bg-accent px-4 py-2 text-white font-medium hover:bg-accent-hover disabled:opacity-50"
            >
              {loadingFeedback && <LoadingSpinner size="sm" />}
              Submit for AI Review
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
