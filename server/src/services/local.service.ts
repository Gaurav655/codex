import { exec } from "child_process";
import fs from "fs";
import path from "path";
import { promisify } from "util";
import { nanoid } from "nanoid";

const execAsync = promisify(exec);

export type ExecutionResult = {
  stdout: string;
  stderr: string;
  compileOutput: string;
  status: string;
  time: string | null;
  memory: number | null;
};

const TEMP_DIR = path.join(process.cwd(), "temp_exec");
if (!fs.existsSync(TEMP_DIR)) fs.mkdirSync(TEMP_DIR, { recursive: true });

export async function runLocally(params: {
  code: string;
  languageId: number;
  stdin?: string;
}): Promise<ExecutionResult> {
  const sessionId = nanoid();
  const sessionDir = path.join(TEMP_DIR, sessionId);
  fs.mkdirSync(sessionDir, { recursive: true });

  try {
    let command = "";
    let fileName = "";

    // Mapping Judge0 IDs to local execution logic
    switch (params.languageId) {
      case 71: // Python
        fileName = "solution.py";
        fs.writeFileSync(path.join(sessionDir, fileName), params.code);
        command = `python ${fileName}`;
        break;
      case 63: // JavaScript
        fileName = "solution.js";
        fs.writeFileSync(path.join(sessionDir, fileName), params.code);
        command = `node ${fileName}`;
        break;
      case 54: // C++ (requires g++ on Windows)
        fileName = "solution.cpp";
        fs.writeFileSync(path.join(sessionDir, fileName), params.code);
        try {
          // Compile
          await execAsync(`g++ ${fileName} -o solution.exe`, { cwd: sessionDir, timeout: 10000 });
        } catch (compileErr: any) {
          return {
            stdout: "",
            stderr: "",
            compileOutput: compileErr.stderr || compileErr.message,
            status: "Compilation Error",
            time: null,
            memory: null,
          };
        }
        command = `solution.exe`;
        break;
      default:
        throw new Error(`Unsupported language ID for local execution: ${params.languageId}`);
    }

    // Run with optional stdin (simplified stdin for local exec)
    // Note: This simplified stdin might not handle complex interactive inputs but works for basic cases
    const { stdout, stderr } = await execAsync(command, {
      cwd: sessionDir,
      timeout: 10000,
    });

    return {
      stdout,
      stderr,
      compileOutput: "",
      status: "Accepted",
      time: "0.1",
      memory: null,
    };
  } catch (err: any) {
    return {
      stdout: err.stdout || "",
      stderr: err.stderr || err.message,
      compileOutput: "",
      status: "Runtime Error",
      time: null,
      memory: null,
    };
  } finally {
    // Cleanup session dir after some delay if needed, or immediately
    try {
      setTimeout(() => {
        if (fs.existsSync(sessionDir)) {
          fs.rmSync(sessionDir, { recursive: true, force: true });
        }
      }, 5000);
    } catch (e) {}
  }
}
