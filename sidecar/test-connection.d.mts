export function redact(text: unknown, secrets: readonly unknown[]): string;
export function trimBase(url: unknown): string;
export interface TestResult { ok: boolean; status: number; modelFound: boolean; message: string }
export function probeConnection(args: {
  baseUrl: unknown; apiKey?: unknown; model?: unknown;
  fetchImpl?: (url: string, init?: { headers?: Record<string, string>; signal?: unknown }) => Promise<any>;
  timeoutMs?: number;
}): Promise<TestResult>;
