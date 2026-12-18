import { EventEmitter } from 'node:events';
import type { JudgeProgressEvent, ScoringMode, TestCase } from '../src/types/judge.ts';
import { judgeSubmission, type JudgeSubmissionOutput } from './sandbox/pythonRunner.ts';

interface JudgeJob {
  jobId: string;
  submissionId: string;
  userId: string;
  code: string;
  testCases: TestCase[];
  timeLimitMs: number;
  memoryLimitMb: number;
  scoringMode: ScoringMode;
  maxScore: number;
  resolve: (result: JudgeSubmissionOutput) => void;
  reject: (err: Error) => void;
}

const MAX_CONCURRENT_WORKERS = 2;

export class JudgeQueue extends EventEmitter {
  private queue: JudgeJob[] = [];
  private activeWorkers = 0;

  enqueue(params: Omit<JudgeJob, 'resolve' | 'reject'>): Promise<JudgeSubmissionOutput> {
    return new Promise((resolve, reject) => {
      const job: JudgeJob = { ...params, resolve, reject };
      this.queue.push(job);
      this.emitProgress({
        type: 'submission:queued',
        jobId: job.jobId,
        submissionId: job.submissionId,
        status: 'QUEUED',
        totalTests: job.testCases.length,
      });
      this.processNext();
    });
  }

  private emitProgress(event: JudgeProgressEvent) {
    this.emit('progress', event);
  }

  private processNext() {
    if (this.activeWorkers >= MAX_CONCURRENT_WORKERS || this.queue.length === 0) {
      return;
    }

    const job = this.queue.shift();
    if (!job) return;
    this.activeWorkers++;

    this.emitProgress({
      type: 'submission:progress',
      jobId: job.jobId,
      submissionId: job.submissionId,
      status: 'RUNNING',
      currentTest: 0,
      totalTests: job.testCases.length,
    });

    judgeSubmission({
      code: job.code,
      testCases: job.testCases,
      timeLimitMs: job.timeLimitMs,
      memoryLimitMb: job.memoryLimitMb,
      scoringMode: job.scoringMode,
      maxScore: job.maxScore,
      onTestProgress: (currentTest, totalTests, testResult) => {
        this.emitProgress({
          type: 'submission:progress',
          jobId: job.jobId,
          submissionId: job.submissionId,
          status: 'RUNNING',
          currentTest,
          totalTests,
          testResult,
        });
      },
    })
      .then((result) => {
        this.emitProgress({
          type: 'submission:complete',
          jobId: job.jobId,
          submissionId: job.submissionId,
          status: result.status,
          totalTests: result.totalTests,
          result,
        });
        job.resolve(result);
      })
      .catch((err) => {
        job.reject(err instanceof Error ? err : new Error(String(err)));
      })
      .finally(() => {
        this.activeWorkers--;
        this.processNext();
      });
  }
}

/**
 * Simple in-memory sliding-window rate limiter per key (uid or IP).
 */
export class RateLimiter {
  private buckets = new Map<string, number[]>();

  check(key: string, maxRequests: number, windowMs: number): { allowed: boolean; retryAfterSec: number } {
    const now = Date.now();
    const cutoff = now - windowMs;
    const timestamps = (this.buckets.get(key) || []).filter((ts) => ts > cutoff);

    if (timestamps.length >= maxRequests) {
      const oldest = timestamps[0];
      const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
      this.buckets.set(key, timestamps);
      return { allowed: false, retryAfterSec };
    }

    timestamps.push(now);
    this.buckets.set(key, timestamps);
    return { allowed: true, retryAfterSec: 0 };
  }
}

export const judgeQueue = new JudgeQueue();
export const rateLimiter = new RateLimiter();
