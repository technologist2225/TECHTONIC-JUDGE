import fs from 'node:fs/promises';
import path from 'node:path';
import { SEED_PROBLEMS } from '../src/data/seedProblems.ts';
import type { TestCase } from '../src/types/judge.ts';

const VAULT_DIR = path.resolve(process.cwd(), '.judge-data');
const VAULT_FILE = path.join(VAULT_DIR, 'testcases.json');
const SAFE_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;

let cache: Record<string, TestCase[]> | null = null;

async function ensureVault(): Promise<Record<string, TestCase[]>> {
  if (cache) return cache;
  await fs.mkdir(VAULT_DIR, { recursive: true });
  let loaded: Record<string, TestCase[]> = {};
  let dirty = false;
  try {
    const raw = await fs.readFile(VAULT_FILE, 'utf8');
    loaded = JSON.parse(raw) as Record<string, TestCase[]>;
  } catch {
    dirty = true;
  }
  for (const bundle of SEED_PROBLEMS) {
    if (!(bundle.problem.id in loaded)) {
      loaded[bundle.problem.id] = bundle.testCases;
      dirty = true;
    }
  }
  cache = loaded;
  if (dirty) {
    await fs.writeFile(VAULT_FILE, JSON.stringify(loaded, null, 2), 'utf8');
  }
  return cache;
}

export function assertValidProblemId(problemId: string): void {
  if (!SAFE_ID_REGEX.test(problemId)) {
    throw new Error('Mã bài tập không hợp lệ.');
  }
}

export async function getTestCasesForProblem(problemId: string): Promise<TestCase[]> {
  assertValidProblemId(problemId);
  const vault = await ensureVault();
  return vault[problemId] || [];
}

export async function saveTestCasesForProblem(problemId: string, testCases: TestCase[]): Promise<TestCase[]> {
  assertValidProblemId(problemId);
  if (!Array.isArray(testCases) || testCases.length > 50) {
    throw new Error('Số lượng test case phải nằm trong khoảng 0 đến 50.');
  }
  const normalized: TestCase[] = testCases.map((tc, index) => ({
    ordinal: index + 1,
    input: String(tc.input ?? '').slice(0, 128 * 1024),
    expectedOutput: String(tc.expectedOutput ?? '').slice(0, 128 * 1024),
    weight: Math.max(1, Math.min(1000, Number(tc.weight) || 10)),
    isSample: Boolean(tc.isSample),
  }));

  const vault = await ensureVault();
  vault[problemId] = normalized;
  await fs.writeFile(VAULT_FILE, JSON.stringify(vault, null, 2), 'utf8');
  return normalized;
}

export async function deleteTestCasesForProblem(problemId: string): Promise<void> {
  assertValidProblemId(problemId);
  const vault = await ensureVault();
  delete vault[problemId];
  await fs.writeFile(VAULT_FILE, JSON.stringify(vault, null, 2), 'utf8');
}
