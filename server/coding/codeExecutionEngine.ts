import { execFileSync, spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type {
  CodingLanguage,
  CodingSubmissionStatus,
  CodingTestCase,
  ExecutionProviderStatus,
  TestCaseExecutionResult,
} from '../../src/schemas/codingSchema.ts';
import { evaluateSqlChallenge } from './sqlExecutionEngine.ts';

const MAX_STDOUT_BYTES = 64 * 1024;
const MAX_STDERR_BYTES = 32 * 1024;
const COMPILE_TIMEOUT_MS = 10_000;

interface RuntimeBinaries {
  python3: string | null;
  node: string | null;
  gcc: string | null;
  gpp: string | null;
  javac: string | null;
  java: string | null;
  unshareNet: boolean;
  setprivUnpriv: boolean;
  prlimit: boolean;
  trueBin: string;
}

let cachedBinaries: RuntimeBinaries | null = null;

function resolveExecutable(names: string[]): string | null {
  for (const name of names) {
    try {
      const out = execFileSync('which', [name], {
        encoding: 'utf8',
        timeout: 2000,
        stdio: ['ignore', 'pipe', 'ignore'],
      }).trim();
      if (out) return out.split('\n')[0].trim();
    } catch {
      // Binary not available
    }
  }
  return null;
}

function probeCommandSuccess(cmd: string, args: string[]): boolean {
  try {
    execFileSync(cmd, args, {
      timeout: 2000,
      stdio: 'ignore',
    });
    return true;
  } catch {
    return false;
  }
}

export function detectRuntimeBinaries(forceRefresh = false): RuntimeBinaries {
  if (cachedBinaries && !forceRefresh) return cachedBinaries;

  const python3 = resolveExecutable(['python3']);
  const node = resolveExecutable(['node']);
  const gcc = resolveExecutable(['gcc']);
  const gpp = resolveExecutable(['g++']);
  const javac = resolveExecutable(['javac']);
  const java = resolveExecutable(['java']);
  const trueBin = resolveExecutable(['true']) ?? '/bin/true';
  const unshareBin = resolveExecutable(['unshare']);
  const setprivBin = resolveExecutable(['setpriv']);
  const prlimitBin = resolveExecutable(['prlimit']);

  const unshareNet =
    Boolean(unshareBin) && probeCommandSuccess('unshare', ['-n', trueBin]);
  const setprivUnpriv =
    Boolean(setprivBin) &&
    probeCommandSuccess('setpriv', [
      '--reuid=65534',
      '--regid=65534',
      '--clear-groups',
      trueBin,
    ]);
  const prlimit =
    Boolean(prlimitBin) &&
    probeCommandSuccess('prlimit', ['--cpu=2', trueBin]);

  cachedBinaries = {
    python3,
    node,
    gcc,
    gpp,
    javac,
    java,
    unshareNet,
    setprivUnpriv,
    prlimit,
    trueBin,
  };
  return cachedBinaries;
}

function getConfiguredExternalProvider(): {
  provider: 'remote_judge0' | 'remote_piston' | 'local_isolated_sandbox';
  url: string;
  apiKey: string;
} {
  const requested = (process.env.CODE_EXECUTION_PROVIDER ?? '').trim().toLowerCase();
  const judge0Url = (process.env.JUDGE0_API_URL ?? '').trim();
  const judge0Key = (process.env.JUDGE0_API_KEY ?? '').trim();
  const pistonUrl = (process.env.PISTON_API_URL ?? '').trim();

  if ((requested === 'remote_judge0' || (!requested && judge0Url)) && judge0Url) {
    return { provider: 'remote_judge0', url: judge0Url.replace(/\/+$/, ''), apiKey: judge0Key };
  }
  if ((requested === 'remote_piston' || (!requested && pistonUrl)) && pistonUrl) {
    return { provider: 'remote_piston', url: pistonUrl.replace(/\/+$/, ''), apiKey: '' };
  }
  return { provider: 'local_isolated_sandbox', url: '', apiKey: '' };
}

export function isValidSandboxProviderUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export async function getExecutionServiceStatus(): Promise<ExecutionProviderStatus> {
  const bins = detectRuntimeBinaries();
  const ext = getConfiguredExternalProvider();

  if (ext.provider === 'remote_judge0' || ext.provider === 'remote_piston') {
    const urlValid = isValidSandboxProviderUrl(ext.url);
    return {
      provider: ext.provider,
      healthy: urlValid,
      checkedAtMs: Date.now(),
      languages: {
        python: { available: urlValid, runtimeLabel: 'Python 3 (Remote Sandbox)' },
        javascript: { available: urlValid, runtimeLabel: 'Node.js (Remote Sandbox)' },
        c: { available: urlValid, runtimeLabel: 'C GCC (Remote Sandbox)' },
        cpp: { available: urlValid, runtimeLabel: 'C++ G++ (Remote Sandbox)' },
        java: { available: urlValid, runtimeLabel: 'Java 17 (Remote Sandbox)' },
        sql: { available: true, runtimeLabel: 'SQLite WASM (In-Memory Sandbox)' },
      },
      isolationCapabilities: {
        networkNamespaceUnshare: true,
        unprivilegedUid: true,
        resourceLimits: true,
        inMemorySqlWasm: true,
      },
    };
  }

  return {
    provider: 'local_isolated_sandbox',
    healthy: Boolean(bins.python3 || bins.node || bins.gcc || bins.gpp),
    checkedAtMs: Date.now(),
    languages: {
      python: bins.python3
        ? { available: true, runtimeLabel: 'Python 3.11 (Isolated Sandbox)' }
        : {
            available: false,
            runtimeLabel: 'Python 3 (Unavailable)',
            reason: 'python3 binary was not found in the execution environment.',
          },
      javascript: bins.node
        ? { available: true, runtimeLabel: 'Node.js 22 (Isolated Sandbox)' }
        : {
            available: false,
            runtimeLabel: 'Node.js (Unavailable)',
            reason: 'node binary was not found in the execution environment.',
          },
      c: bins.gcc
        ? { available: true, runtimeLabel: 'C / GCC (Isolated Sandbox)' }
        : {
            available: false,
            runtimeLabel: 'C / GCC (Unavailable)',
            reason: 'gcc compiler was not found in the execution environment.',
          },
      cpp: bins.gpp
        ? { available: true, runtimeLabel: 'C++ 17 / G++ (Isolated Sandbox)' }
        : {
            available: false,
            runtimeLabel: 'C++ 17 / G++ (Unavailable)',
            reason: 'g++ compiler was not found in the execution environment.',
          },
      java:
        bins.javac && bins.java
          ? { available: true, runtimeLabel: 'Java JDK (Isolated Sandbox)' }
          : {
              available: false,
              runtimeLabel: 'Java 17 (Unavailable)',
              reason:
                'JDK (javac/java) is not installed locally and no external Judge0/Piston sandbox provider is configured.',
            },
      sql: {
        available: true,
        runtimeLabel: 'SQLite WASM (In-Memory Ephemeral Sandbox)',
      },
    },
    isolationCapabilities: {
      networkNamespaceUnshare: bins.unshareNet,
      unprivilegedUid: bins.setprivUnpriv,
      resourceLimits: bins.prlimit,
      inMemorySqlWasm: true,
    },
  };
}

export function normalizeProgramOutput(raw: string): string {
  return raw
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t]+$/g, ''))
    .join('\n')
    .replace(/\n+$/g, '');
}

function sanitizeCompilerOrRuntimeError(raw: string, workDir: string): string {
  return raw
    .replaceAll(workDir + path.sep, '')
    .replaceAll(workDir, 'workspace')
    .trim()
    .slice(0, 3500);
}

interface SubprocessRunResult {
  stdout: string;
  stderr: string;
  exitCode: number | null;
  signal: NodeJS.Signals | null;
  timedOut: boolean;
  outputLimitExceeded: boolean;
  elapsedMs: number;
}

function runBoundedSubprocess(params: {
  command: string;
  args: string[];
  cwd: string;
  stdinData: string;
  timeoutMs: number;
  env: Record<string, string>;
}): Promise<SubprocessRunResult> {
  return new Promise((resolve) => {
    const startedNs = process.hrtime.bigint();
    const child = spawn(params.command, params.args, {
      cwd: params.cwd,
      env: params.env,
      detached: true,
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    const stdoutChunks: Buffer[] = [];
    const stderrChunks: Buffer[] = [];
    let stdoutLen = 0;
    let stderrLen = 0;
    let timedOut = false;
    let outputLimitExceeded = false;
    let settled = false;

    const killGroup = () => {
      if (child.pid) {
        try {
          process.kill(-child.pid, 'SIGKILL');
        } catch {
          try {
            child.kill('SIGKILL');
          } catch {
            // already dead
          }
        }
      }
    };

    const timer = setTimeout(() => {
      timedOut = true;
      killGroup();
    }, params.timeoutMs);

    child.stdout?.on('data', (chunk: Buffer) => {
      if (stdoutLen < MAX_STDOUT_BYTES) {
        const remaining = MAX_STDOUT_BYTES - stdoutLen;
        const slice = chunk.subarray(0, remaining);
        stdoutChunks.push(slice);
        stdoutLen += slice.length;
      }
      if (stdoutLen >= MAX_STDOUT_BYTES) {
        outputLimitExceeded = true;
        killGroup();
      }
    });

    child.stderr?.on('data', (chunk: Buffer) => {
      if (stderrLen < MAX_STDERR_BYTES) {
        const remaining = MAX_STDERR_BYTES - stderrLen;
        const slice = chunk.subarray(0, remaining);
        stderrChunks.push(slice);
        stderrLen += slice.length;
      }
    });

    child.on('error', (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      const elapsedMs = Math.max(
        1,
        Math.round(Number(process.hrtime.bigint() - startedNs) / 1_000_000),
      );
      resolve({
        stdout: Buffer.concat(stdoutChunks).toString('utf8'),
        stderr: err.message,
        exitCode: 1,
        signal: null,
        timedOut,
        outputLimitExceeded,
        elapsedMs,
      });
    });

    child.on('close', (code, signal) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      const elapsedMs = Math.max(
        1,
        Math.round(Number(process.hrtime.bigint() - startedNs) / 1_000_000),
      );
      resolve({
        stdout: Buffer.concat(stdoutChunks).toString('utf8'),
        stderr: Buffer.concat(stderrChunks).toString('utf8'),
        exitCode: code,
        signal,
        timedOut,
        outputLimitExceeded,
        elapsedMs,
      });
    });

    try {
      child.stdin?.on('error', () => {
        // Process exited early before consuming all stdin
      });
      if (params.stdinData) {
        child.stdin?.write(params.stdinData);
      }
      child.stdin?.end();
    } catch {
      // ignore EPIPE
    }
  });
}

function buildSandboxedInvocation(params: {
  bins: RuntimeBinaries;
  innerCommand: string;
  innerArgs: string[];
  timeLimitMs: number;
  memoryLimitMb: number;
  applyAddressSpaceLimit: boolean;
}): { command: string; args: string[] } {
  const cpuSeconds = Math.max(1, Math.ceil(params.timeLimitMs / 1000) + 1);
  const memBytes = Math.max(64, params.memoryLimitMb) * 1024 * 1024;

  let cmd = params.innerCommand;
  let args = [...params.innerArgs];

  if (params.bins.prlimit) {
    const prArgs = [
      `--cpu=${cpuSeconds}`,
      '--fsize=1048576',
      '--nofile=48',
    ];
    if (params.applyAddressSpaceLimit) {
      prArgs.push(`--as=${memBytes}`);
    }
    args = [...prArgs, '--', cmd, ...args];
    cmd = 'prlimit';
  }

  if (params.bins.setprivUnpriv) {
    args = [
      '--reuid=65534',
      '--regid=65534',
      '--clear-groups',
      cmd,
      ...args,
    ];
    cmd = 'setpriv';
  }

  if (params.bins.unshareNet) {
    args = ['-n', cmd, ...args];
    cmd = 'unshare';
  }

  return { command: cmd, args };
}

function classifyFailureStatus(res: SubprocessRunResult): CodingSubmissionStatus {
  const stderrLower = res.stderr.toLowerCase();
  if (res.timedOut || res.signal === 'SIGXCPU' || res.exitCode === 152) {
    return 'Time Limit Exceeded';
  }
  if (
    stderrLower.includes('memoryerror') ||
    stderrLower.includes('std::bad_alloc') ||
    stderrLower.includes('cannot allocate memory') ||
    stderrLower.includes('heap out of memory') ||
    res.signal === 'SIGSEGV'
  ) {
    if (
      stderrLower.includes('memoryerror') ||
      stderrLower.includes('std::bad_alloc') ||
      stderrLower.includes('cannot allocate memory') ||
      stderrLower.includes('heap out of memory')
    ) {
      return 'Memory Limit Exceeded';
    }
  }
  return 'Runtime Error';
}

const JUDGE0_LANGUAGE_IDS: Partial<Record<CodingLanguage, number>> = {
  c: 50,
  cpp: 54,
  java: 62,
  javascript: 63,
  python: 71,
};

async function executeViaJudge0(params: {
  url: string;
  apiKey: string;
  language: CodingLanguage;
  code: string;
  testCases: CodingTestCase[];
  timeLimitMs: number;
  memoryLimitMb: number;
  hideHiddenDetails: boolean;
}): Promise<{
  overallStatus: CodingSubmissionStatus;
  passedCount: number;
  totalCount: number;
  executionTimeMs: number;
  memoryKb: number | null;
  compileError: string;
  runtimeError: string;
  results: TestCaseExecutionResult[];
}> {
  const languageId = JUDGE0_LANGUAGE_IDS[params.language];
  if (!languageId) {
    throw new Error(`Unsupported Judge0 language: ${params.language}`);
  }

  const results: TestCaseExecutionResult[] = [];
  let maxTimeMs = 0;
  let maxMemKb: number | null = null;
  let compileError = '';
  let runtimeError = '';

  for (const tc of params.testCases) {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (params.apiKey) headers['X-Auth-Token'] = params.apiKey;

    const resp = await fetch(`${params.url}/submissions?base64_encoded=false&wait=true`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        language_id: languageId,
        source_code: params.code,
        stdin: tc.input,
        cpu_time_limit: Math.max(1, params.timeLimitMs / 1000),
        memory_limit: params.memoryLimitMb * 1024,
      }),
      signal: AbortSignal.timeout(Math.max(12_000, params.timeLimitMs + 8_000)),
    });

    if (!resp.ok) {
      throw new Error(`Judge0 provider returned HTTP ${resp.status}`);
    }

    const data = (await resp.json()) as {
      stdout?: string | null;
      stderr?: string | null;
      compile_output?: string | null;
      message?: string | null;
      time?: string | null;
      memory?: number | null;
      status?: { id?: number; description?: string };
    };

    const statusId = data.status?.id ?? 0;
    const elapsedMs = Math.max(1, Math.round(Number(data.time ?? '0') * 1000));
    const memKb = typeof data.memory === 'number' ? Math.round(data.memory) : null;
    maxTimeMs = Math.max(maxTimeMs, elapsedMs);
    if (memKb !== null) maxMemKb = Math.max(maxMemKb ?? 0, memKb);

    const isMasked = tc.isHidden && params.hideHiddenDetails;

    if (statusId === 6) {
      compileError = (data.compile_output ?? data.stderr ?? 'Compilation failed.').slice(0, 3500);
      results.push({
        testCaseId: tc.testCaseId,
        label: tc.label,
        isHidden: Boolean(tc.isHidden),
        passed: false,
        status: 'Compilation Error',
        inputPreview: isMasked ? '[Hidden]' : tc.input.slice(0, 580),
        expectedOutputPreview: isMasked ? '[Hidden]' : tc.expectedOutput.slice(0, 580),
        actualOutputPreview: '',
        errorOutput: compileError.slice(0, 1800),
        executionTimeMs: elapsedMs,
        memoryKb: memKb,
      });
      break;
    }

    const actualNorm = normalizeProgramOutput(data.stdout ?? '');
    const expectedNorm = normalizeProgramOutput(tc.expectedOutput);
    let tcStatus: CodingSubmissionStatus;
    let passed = false;

    if (statusId === 5) {
      tcStatus = 'Time Limit Exceeded';
    } else if (statusId >= 7 && statusId <= 12) {
      tcStatus = 'Runtime Error';
      runtimeError = runtimeError || (data.stderr ?? data.message ?? 'Runtime failure').slice(0, 3500);
    } else if (statusId === 3) {
      passed = actualNorm === expectedNorm;
      tcStatus = passed ? 'Accepted' : 'Wrong Answer';
    } else {
      tcStatus = 'Runtime Error';
    }

    results.push({
      testCaseId: tc.testCaseId,
      label: tc.label,
      isHidden: Boolean(tc.isHidden),
      passed,
      status: tcStatus,
      inputPreview: isMasked ? '[Hidden]' : tc.input.slice(0, 580),
      expectedOutputPreview: isMasked ? '[Hidden]' : tc.expectedOutput.slice(0, 580),
      actualOutputPreview: isMasked ? (passed ? '[Matched]' : '[Mismatch]') : actualNorm.slice(0, 1180),
      errorOutput: (data.stderr ?? data.message ?? '').slice(0, 1800),
      executionTimeMs: elapsedMs,
      memoryKb: memKb,
    });
  }

  const passedCount = results.filter((r) => r.passed).length;
  const firstFail = results.find((r) => !r.passed);
  const overallStatus: CodingSubmissionStatus = compileError
    ? 'Compilation Error'
    : firstFail
      ? firstFail.status
      : 'Accepted';

  return {
    overallStatus,
    passedCount,
    totalCount: params.testCases.length,
    executionTimeMs: maxTimeMs,
    memoryKb: maxMemKb,
    compileError,
    runtimeError,
    results,
  };
}

const PISTON_LANGUAGE_CONFIG: Partial<
  Record<CodingLanguage, { language: string; version: string; fileName: string }>
> = {
  python: { language: 'python', version: '*', fileName: 'main.py' },
  javascript: { language: 'javascript', version: '*', fileName: 'main.js' },
  c: { language: 'c', version: '*', fileName: 'main.c' },
  cpp: { language: 'c++', version: '*', fileName: 'main.cpp' },
  java: { language: 'java', version: '*', fileName: 'Main.java' },
};

async function executeViaPiston(params: {
  url: string;
  language: CodingLanguage;
  code: string;
  testCases: CodingTestCase[];
  timeLimitMs: number;
  memoryLimitMb: number;
  hideHiddenDetails: boolean;
}): Promise<{
  overallStatus: CodingSubmissionStatus;
  passedCount: number;
  totalCount: number;
  executionTimeMs: number;
  memoryKb: number | null;
  compileError: string;
  runtimeError: string;
  results: TestCaseExecutionResult[];
}> {
  const cfg = PISTON_LANGUAGE_CONFIG[params.language];
  if (!cfg) {
    throw new Error(`Unsupported Piston language: ${params.language}`);
  }

  const results: TestCaseExecutionResult[] = [];
  let maxTimeMs = 0;
  let compileError = '';
  let runtimeError = '';

  for (const tc of params.testCases) {
    const startNs = process.hrtime.bigint();
    const resp = await fetch(`${params.url}/api/v2/execute`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        language: cfg.language,
        version: cfg.version,
        files: [{ name: cfg.fileName, content: params.code }],
        stdin: tc.input,
        run_timeout: params.timeLimitMs,
        compile_timeout: COMPILE_TIMEOUT_MS,
        run_memory_limit: params.memoryLimitMb * 1024 * 1024,
      }),
      signal: AbortSignal.timeout(Math.max(12_000, params.timeLimitMs + 8_000)),
    });

    if (!resp.ok) {
      throw new Error(`Piston provider returned HTTP ${resp.status}`);
    }

    const elapsedMs = Math.max(
      1,
      Math.round(Number(process.hrtime.bigint() - startNs) / 1_000_000),
    );
    maxTimeMs = Math.max(maxTimeMs, elapsedMs);

    const data = (await resp.json()) as {
      compile?: { code?: number | null; stderr?: string; output?: string };
      run?: {
        code?: number | null;
        signal?: string | null;
        stdout?: string;
        stderr?: string;
        output?: string;
      };
    };

    const isMasked = Boolean(tc.isHidden) && params.hideHiddenDetails;

    if (data.compile && data.compile.code && data.compile.code !== 0) {
      compileError = (data.compile.stderr ?? data.compile.output ?? 'Compilation failed.').slice(
        0,
        3500,
      );
      results.push({
        testCaseId: tc.testCaseId,
        label: tc.label,
        isHidden: Boolean(tc.isHidden),
        passed: false,
        status: 'Compilation Error',
        inputPreview: isMasked ? '[Hidden]' : tc.input.slice(0, 580),
        expectedOutputPreview: isMasked ? '[Hidden]' : tc.expectedOutput.slice(0, 580),
        actualOutputPreview: '',
        errorOutput: compileError.slice(0, 1800),
        executionTimeMs: elapsedMs,
        memoryKb: null,
      });
      break;
    }

    const run = data.run ?? {};
    const actualNorm = normalizeProgramOutput(run.stdout ?? '');
    const expectedNorm = normalizeProgramOutput(tc.expectedOutput);
    let tcStatus: CodingSubmissionStatus;
    let passed = false;

    if (run.signal === 'SIGKILL' && elapsedMs >= params.timeLimitMs) {
      tcStatus = 'Time Limit Exceeded';
    } else if ((run.code ?? 0) !== 0 || run.signal) {
      tcStatus = 'Runtime Error';
      runtimeError = runtimeError || (run.stderr ?? 'Runtime failure').slice(0, 3500);
    } else if (tc.testCaseId === 'custom') {
      passed = true;
      tcStatus = 'Accepted';
    } else {
      passed = actualNorm === expectedNorm;
      tcStatus = passed ? 'Accepted' : 'Wrong Answer';
    }

    results.push({
      testCaseId: tc.testCaseId,
      label: tc.label,
      isHidden: Boolean(tc.isHidden),
      passed,
      status: tcStatus,
      inputPreview: isMasked ? '[Hidden]' : tc.input.slice(0, 580),
      expectedOutputPreview: isMasked ? '[Hidden]' : tc.expectedOutput.slice(0, 580),
      actualOutputPreview: isMasked
        ? passed
          ? '[Matched]'
          : '[Output differed]'
        : actualNorm.slice(0, 1180),
      errorOutput: (run.stderr ?? '').slice(0, 1800),
      executionTimeMs: elapsedMs,
      memoryKb: null,
    });
  }

  const passedCount = results.filter((r) => r.passed).length;
  const firstFail = results.find((r) => !r.passed);
  return {
    overallStatus: compileError
      ? 'Compilation Error'
      : firstFail
        ? firstFail.status
        : 'Accepted',
    passedCount,
    totalCount: params.testCases.length,
    executionTimeMs: maxTimeMs,
    memoryKb: null,
    compileError,
    runtimeError,
    results,
  };
}

export async function executeCodeSubmission(params: {
  language: CodingLanguage;
  code: string;
  testCases: CodingTestCase[];
  timeLimitMs?: number;
  memoryLimitMb?: number;
  hideHiddenDetails?: boolean;
  sqlConfig?: {
    seedSql: string;
    referenceQuery: string;
    orderMatters: boolean;
  };
}): Promise<{
  overallStatus: CodingSubmissionStatus;
  passedCount: number;
  totalCount: number;
  executionTimeMs: number;
  memoryKb: number | null;
  compileError: string;
  runtimeError: string;
  results: TestCaseExecutionResult[];
  sqlResultColumns?: string[];
  sqlResultRows?: string[][];
  provider: string;
  unavailableReason?: string;
}> {
  const timeLimitMs = Math.max(500, Math.min(10_000, params.timeLimitMs ?? 2000));
  const memoryLimitMb = Math.max(64, Math.min(512, params.memoryLimitMb ?? 256));
  const hideHiddenDetails = params.hideHiddenDetails ?? true;

  if (params.language === 'sql') {
    if (!params.sqlConfig?.seedSql || !params.sqlConfig?.referenceQuery) {
      return {
        overallStatus: 'Execution Service Unavailable',
        passedCount: 0,
        totalCount: params.testCases.length || 1,
        executionTimeMs: 0,
        memoryKb: null,
        compileError: '',
        runtimeError: '',
        results: [],
        provider: 'sqljs_in_memory_sandbox',
        unavailableReason: 'SQL educational dataset definition is missing for this problem.',
      };
    }

    const sqlRes = await evaluateSqlChallenge({
      seedSql: params.sqlConfig.seedSql,
      referenceQuery: params.sqlConfig.referenceQuery,
      studentQuery: params.code,
      orderMatters: params.sqlConfig.orderMatters,
      isHiddenMode: hideHiddenDetails,
    });

    const passedCount = sqlRes.caseResults.filter((r) => r.passed).length;
    return {
      overallStatus: sqlRes.status,
      passedCount,
      totalCount: sqlRes.caseResults.length,
      executionTimeMs: sqlRes.executionTimeMs,
      memoryKb: null,
      compileError: sqlRes.status === 'Compilation Error' ? sqlRes.errorOutput : '',
      runtimeError: sqlRes.status === 'Runtime Error' ? sqlRes.errorOutput : '',
      results: sqlRes.caseResults,
      sqlResultColumns: sqlRes.actualTable.columns,
      sqlResultRows: sqlRes.actualTable.rows,
      provider: 'sqljs_in_memory_sandbox',
    };
  }

  const serviceStatus = await getExecutionServiceStatus();
  const langStatus = serviceStatus.languages[params.language];
  if (!langStatus?.available) {
    return {
      overallStatus: 'Execution Service Unavailable',
      passedCount: 0,
      totalCount: params.testCases.length,
      executionTimeMs: 0,
      memoryKb: null,
      compileError: '',
      runtimeError: '',
      results: [],
      provider: serviceStatus.provider,
      unavailableReason:
        langStatus?.reason ??
        `${params.language} execution service is unavailable in the current environment.`,
    };
  }

  const ext = getConfiguredExternalProvider();
  if (ext.provider === 'remote_judge0') {
    try {
      const judgeRes = await executeViaJudge0({
        url: ext.url,
        apiKey: ext.apiKey,
        language: params.language,
        code: params.code,
        testCases: params.testCases,
        timeLimitMs,
        memoryLimitMb,
        hideHiddenDetails,
      });
      return {
        ...judgeRes,
        provider: 'remote_judge0',
      };
    } catch (err) {
      return {
        overallStatus: 'Execution Service Unavailable',
        passedCount: 0,
        totalCount: params.testCases.length,
        executionTimeMs: 0,
        memoryKb: null,
        compileError: '',
        runtimeError: '',
        results: [],
        provider: 'remote_judge0',
        unavailableReason:
          err instanceof Error
            ? `Remote Judge0 sandbox error: ${err.message}`
            : 'Remote Judge0 sandbox unavailable.',
      };
    }
  }

  if (ext.provider === 'remote_piston') {
    try {
      const pistonRes = await executeViaPiston({
        url: ext.url,
        language: params.language,
        code: params.code,
        testCases: params.testCases,
        timeLimitMs,
        memoryLimitMb,
        hideHiddenDetails,
      });
      return {
        ...pistonRes,
        provider: 'remote_piston',
      };
    } catch (err) {
      return {
        overallStatus: 'Execution Service Unavailable',
        passedCount: 0,
        totalCount: params.testCases.length,
        executionTimeMs: 0,
        memoryKb: null,
        compileError: '',
        runtimeError: '',
        results: [],
        provider: 'remote_piston',
        unavailableReason:
          err instanceof Error
            ? `Remote Piston sandbox error: ${err.message}`
            : 'Remote Piston sandbox unavailable.',
      };
    }
  }

  const bins = detectRuntimeBinaries();
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tiq-run-'));
  fs.chmodSync(workDir, 0o755);

  const sanitizedEnv: Record<string, string> = {
    PATH: '/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin',
    HOME: workDir,
    TMPDIR: workDir,
    LANG: 'C.UTF-8',
  };

  try {
    let execCommand = '';
    let execArgs: string[] = [];
    let applyAsLimit = true;

    if (params.language === 'python') {
      const filePath = path.join(workDir, 'main.py');
      fs.writeFileSync(filePath, params.code, { encoding: 'utf8', mode: 0o644 });
      const syntaxInv = buildSandboxedInvocation({
        bins,
        innerCommand: bins.python3!,
        innerArgs: ['-B', '-c', 'import ast, sys; ast.parse(open(sys.argv[1], encoding="utf-8").read())', filePath],
        timeLimitMs: 4000,
        memoryLimitMb: 256,
        applyAddressSpaceLimit: true,
      });
      const syntaxCheck = await runBoundedSubprocess({
        command: syntaxInv.command,
        args: syntaxInv.args,
        cwd: workDir,
        stdinData: '',
        timeoutMs: 5000,
        env: sanitizedEnv,
      });
      if (syntaxCheck.exitCode !== 0) {
        const cleanErr = sanitizeCompilerOrRuntimeError(
          syntaxCheck.stderr || 'Python syntax check failed.',
          workDir,
        );
        return {
          overallStatus: 'Compilation Error',
          passedCount: 0,
          totalCount: params.testCases.length,
          executionTimeMs: syntaxCheck.elapsedMs,
          memoryKb: null,
          compileError: cleanErr,
          runtimeError: '',
          results: params.testCases.slice(0, 1).map((tc) => ({
            testCaseId: tc.testCaseId,
            label: tc.label,
            isHidden: Boolean(tc.isHidden),
            passed: false,
            status: 'Compilation Error',
            inputPreview: tc.isHidden && hideHiddenDetails ? '[Hidden]' : tc.input.slice(0, 580),
            expectedOutputPreview:
              tc.isHidden && hideHiddenDetails ? '[Hidden]' : tc.expectedOutput.slice(0, 580),
            actualOutputPreview: '',
            errorOutput: cleanErr.slice(0, 1800),
            executionTimeMs: syntaxCheck.elapsedMs,
            memoryKb: null,
          })),
          provider: 'local_isolated_sandbox',
        };
      }
      execCommand = bins.python3!;
      execArgs = ['-B', filePath];
      applyAsLimit = true;
    } else if (params.language === 'javascript') {
      const filePath = path.join(workDir, 'main.js');
      fs.writeFileSync(filePath, params.code, { encoding: 'utf8', mode: 0o644 });
      const syntaxCheck = await runBoundedSubprocess({
        command: bins.node!,
        args: ['--check', filePath],
        cwd: workDir,
        stdinData: '',
        timeoutMs: 5000,
        env: sanitizedEnv,
      });
      if (syntaxCheck.exitCode !== 0) {
        const cleanErr = sanitizeCompilerOrRuntimeError(
          syntaxCheck.stderr || 'JavaScript syntax check failed.',
          workDir,
        );
        return {
          overallStatus: 'Compilation Error',
          passedCount: 0,
          totalCount: params.testCases.length,
          executionTimeMs: syntaxCheck.elapsedMs,
          memoryKb: null,
          compileError: cleanErr,
          runtimeError: '',
          results: params.testCases.slice(0, 1).map((tc) => ({
            testCaseId: tc.testCaseId,
            label: tc.label,
            isHidden: Boolean(tc.isHidden),
            passed: false,
            status: 'Compilation Error',
            inputPreview: tc.isHidden && hideHiddenDetails ? '[Hidden]' : tc.input.slice(0, 580),
            expectedOutputPreview:
              tc.isHidden && hideHiddenDetails ? '[Hidden]' : tc.expectedOutput.slice(0, 580),
            actualOutputPreview: '',
            errorOutput: cleanErr.slice(0, 1800),
            executionTimeMs: syntaxCheck.elapsedMs,
            memoryKb: null,
          })),
          provider: 'local_isolated_sandbox',
        };
      }
      execCommand = bins.node!;
      execArgs = [`--max-old-space-size=${Math.min(256, memoryLimitMb)}`, filePath];
      // V8 reserves large virtual address maps; enforce heap cap via --max-old-space-size + CPU/fsize prlimit
      applyAsLimit = false;
    } else if (params.language === 'c' || params.language === 'cpp') {
      const isCpp = params.language === 'cpp';
      const srcPath = path.join(workDir, isCpp ? 'main.cpp' : 'main.c');
      const binPath = path.join(workDir, 'main.out');
      fs.writeFileSync(srcPath, params.code, { encoding: 'utf8', mode: 0o644 });

      const compiler = isCpp ? bins.gpp! : bins.gcc!;
      const compileArgs = isCpp
        ? ['-std=c++17', '-O2', '-pipe', srcPath, '-o', binPath]
        : ['-std=c11', '-O2', '-pipe', srcPath, '-o', binPath, '-lm'];

      const compileRes = await runBoundedSubprocess({
        command: compiler,
        args: compileArgs,
        cwd: workDir,
        stdinData: '',
        timeoutMs: COMPILE_TIMEOUT_MS,
        env: sanitizedEnv,
      });

      if (compileRes.exitCode !== 0 || !fs.existsSync(binPath)) {
        const cleanErr = sanitizeCompilerOrRuntimeError(
          compileRes.stderr || 'Compilation failed.',
          workDir,
        );
        return {
          overallStatus: 'Compilation Error',
          passedCount: 0,
          totalCount: params.testCases.length,
          executionTimeMs: compileRes.elapsedMs,
          memoryKb: null,
          compileError: cleanErr,
          runtimeError: '',
          results: params.testCases.slice(0, 1).map((tc) => ({
            testCaseId: tc.testCaseId,
            label: tc.label,
            isHidden: Boolean(tc.isHidden),
            passed: false,
            status: 'Compilation Error',
            inputPreview: tc.isHidden && hideHiddenDetails ? '[Hidden]' : tc.input.slice(0, 580),
            expectedOutputPreview:
              tc.isHidden && hideHiddenDetails ? '[Hidden]' : tc.expectedOutput.slice(0, 580),
            actualOutputPreview: '',
            errorOutput: cleanErr.slice(0, 1800),
            executionTimeMs: compileRes.elapsedMs,
            memoryKb: null,
          })),
          provider: 'local_isolated_sandbox',
        };
      }
      fs.chmodSync(binPath, 0o755);
      execCommand = binPath;
      execArgs = [];
      applyAsLimit = true;
    } else if (params.language === 'java') {
      const srcPath = path.join(workDir, 'Main.java');
      fs.writeFileSync(srcPath, params.code, { encoding: 'utf8', mode: 0o644 });
      const compileRes = await runBoundedSubprocess({
        command: bins.javac!,
        args: [srcPath],
        cwd: workDir,
        stdinData: '',
        timeoutMs: COMPILE_TIMEOUT_MS,
        env: sanitizedEnv,
      });
      if (compileRes.exitCode !== 0) {
        const cleanErr = sanitizeCompilerOrRuntimeError(
          compileRes.stderr || 'Java compilation failed.',
          workDir,
        );
        return {
          overallStatus: 'Compilation Error',
          passedCount: 0,
          totalCount: params.testCases.length,
          executionTimeMs: compileRes.elapsedMs,
          memoryKb: null,
          compileError: cleanErr,
          runtimeError: '',
          results: [],
          provider: 'local_isolated_sandbox',
        };
      }
      execCommand = bins.java!;
      execArgs = [`-Xmx${Math.min(256, memoryLimitMb)}m`, '-cp', workDir, 'Main'];
      applyAsLimit = false;
    }

    const results: TestCaseExecutionResult[] = [];
    let maxTimeMs = 0;
    let firstRuntimeError = '';

    for (const tc of params.testCases) {
      const inv = buildSandboxedInvocation({
        bins,
        innerCommand: execCommand,
        innerArgs: execArgs,
        timeLimitMs,
        memoryLimitMb,
        applyAddressSpaceLimit: applyAsLimit,
      });

      const runRes = await runBoundedSubprocess({
        command: inv.command,
        args: inv.args,
        cwd: workDir,
        stdinData: tc.input,
        timeoutMs: timeLimitMs + 350,
        env: sanitizedEnv,
      });

      maxTimeMs = Math.max(maxTimeMs, runRes.elapsedMs);
      const isMasked = Boolean(tc.isHidden) && hideHiddenDetails;
      const cleanErr = sanitizeCompilerOrRuntimeError(runRes.stderr, workDir);

      let tcStatus: CodingSubmissionStatus;
      let passed = false;
      const actualNorm = normalizeProgramOutput(runRes.stdout);
      const expectedNorm = normalizeProgramOutput(tc.expectedOutput);

      if (runRes.timedOut || runRes.signal === 'SIGXCPU' || runRes.exitCode === 152) {
        tcStatus = 'Time Limit Exceeded';
      } else if (runRes.outputLimitExceeded) {
        tcStatus = 'Runtime Error';
        firstRuntimeError =
          firstRuntimeError || 'Output limit exceeded (64 KiB cap).';
      } else if (runRes.exitCode !== 0 || runRes.signal !== null) {
        tcStatus = classifyFailureStatus(runRes);
        if (!firstRuntimeError && cleanErr) {
          firstRuntimeError = cleanErr;
        }
      } else if (tc.testCaseId === 'custom') {
        tcStatus = 'Accepted';
        passed = true;
      } else {
        passed = actualNorm === expectedNorm;
        tcStatus = passed ? 'Accepted' : 'Wrong Answer';
      }

      results.push({
        testCaseId: tc.testCaseId,
        label: tc.label,
        isHidden: Boolean(tc.isHidden),
        passed,
        status: tcStatus,
        inputPreview: isMasked ? '[Hidden]' : tc.input.slice(0, 580),
        expectedOutputPreview: isMasked
          ? '[Hidden]'
          : tc.testCaseId === 'custom'
            ? '(custom input run)'
            : tc.expectedOutput.slice(0, 580),
        actualOutputPreview: isMasked
          ? passed
            ? '[Matched]'
            : '[Output differed]'
          : actualNorm.slice(0, 1180),
        errorOutput: (
          runRes.outputLimitExceeded
            ? 'Output exceeded 64 KiB limit and process was terminated.'
            : tcStatus === 'Time Limit Exceeded'
              ? `Execution terminated after exceeding ${timeLimitMs} ms limit.`
              : cleanErr
        ).slice(0, 1800),
        executionTimeMs: runRes.elapsedMs,
        memoryKb: null,
      });
    }

    const passedCount = results.filter((r) => r.passed).length;
    const firstFailure = results.find((r) => !r.passed);
    const overallStatus: CodingSubmissionStatus = firstFailure
      ? firstFailure.status
      : 'Accepted';

    return {
      overallStatus,
      passedCount,
      totalCount: params.testCases.length,
      executionTimeMs: maxTimeMs,
      memoryKb: null,
      compileError: '',
      runtimeError: firstRuntimeError,
      results,
      provider: 'local_isolated_sandbox',
    };
  } finally {
    try {
      fs.rmSync(workDir, { recursive: true, force: true });
    } catch {
      // ignore cleanup failures
    }
  }
}

export function createDeterministicRunId(prefix: string): string {
  return `${prefix}-${crypto.randomBytes(8).toString('hex')}`;
}
