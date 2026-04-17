import axios from "axios";

export type ExecutionResult = {
  stdout: string;
  stderr: string;
  compileOutput: string;
  status: string;
  time: string | null;
  memory: number | null;
};

const LANGUAGE_MAP: Record<number, string> = {
  63: "javascript",
  71: "python",
  62: "java",
  54: "cpp",
};

export async function runOnPiston(params: {
  code: string;
  languageId: number;
  stdin?: string;
}): Promise<ExecutionResult> {
  const lang = LANGUAGE_MAP[params.languageId];
  if (!lang) {
    throw new Error(`Unsupported language ID for Piston: ${params.languageId}`);
  }

  try {
    const response = await axios.post("https://emkc.org/api/v2/piston/execute", {
      language: lang,
      version: "*",
      files: [
        {
          content: params.code,
        },
      ],
      stdin: params.stdin || "",
    }, { timeout: 10000 });

    const { run, compile } = response.data;

    if (!run) {
      throw new Error(`Piston API returned an unexpected response: ${JSON.stringify(response.data)}`);
    }

    return {
      stdout: run.output || run.stdout || "",
      stderr: run.stderr || "",
      compileOutput: compile?.output || "",
      status: run.code === 0 ? "Accepted" : (run.stderr ? "Runtime Error" : "Error"),
      time: null,
      memory: null,
    };
  } catch (err: any) {
    console.error("Piston API Error:", err.response?.data || err.message);
    const detail = err.response?.data?.message || err.message;
    throw new Error(`Piston execution failed: ${detail}`);
  }
}
