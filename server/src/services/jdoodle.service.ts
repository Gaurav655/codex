import axios from "axios";

export type ExecutionResult = {
  stdout: string;
  stderr: string;
  compileOutput: string;
  status: string;
  time: string | null;
  memory: number | null;
};

const LANGUAGE_MAP: Record<number, { name: string; index: string }> = {
  63: { name: "nodejs", index: "4" },
  71: { name: "python3", index: "4" },
  62: { name: "java", index: "4" },
  54: { name: "cpp17", index: "0" },
};

export async function runOnJDoodle(params: {
  code: string;
  languageId: number;
  stdin?: string;
}): Promise<ExecutionResult> {
  const lang = LANGUAGE_MAP[params.languageId];
  if (!lang) {
    throw new Error(`Unsupported language ID for JDoodle: ${params.languageId}`);
  }

  const clientId = process.env.JDOODLE_CLIENT_ID;
  const clientSecret = process.env.JDOODLE_CLIENT_SECRET;

  if (!clientId || !clientSecret) {
    throw new Error("JDoodle credentials (JDOODLE_CLIENT_ID, JDOODLE_CLIENT_SECRET) are missing in .env");
  }

  const response = await axios.post("https://api.jdoodle.com/v1/execute", {
    clientId,
    clientSecret,
    script: params.code,
    language: lang.name,
    versionIndex: lang.index,
    stdin: params.stdin || "",
  });

  const data = response.data;

  return {
    stdout: data.output || "",
    stderr: "", // JDoodle often combines stdout/stderr in 'output'
    compileOutput: "",
    status: data.statusCode === 200 ? "Accepted" : "Error",
    time: data.cpuTime || null,
    memory: data.memory || null,
  };
}
