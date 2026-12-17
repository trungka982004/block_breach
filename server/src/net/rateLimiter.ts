export interface RateLimiterOptions {
  maxTokens: number;
  refillPerSec: number;
}

interface Bucket {
  tokens: number;
  lastRefillMs: number;
}

export class RateLimiter {
  public readonly maxTokens: number;
  public readonly refillPerSec: number;
  private readonly buckets = new Map<string, Bucket>();

  constructor(maxTokensOrOpts: number | RateLimiterOptions = 120, refillPerSec = 80) {
    if (typeof maxTokensOrOpts === 'object' && maxTokensOrOpts !== null) {
      this.maxTokens = Math.max(1, maxTokensOrOpts.maxTokens);
      this.refillPerSec = Math.max(0, maxTokensOrOpts.refillPerSec);
    } else {
      this.maxTokens = Math.max(1, maxTokensOrOpts);
      this.refillPerSec = Math.max(0, refillPerSec);
    }
  }

  public allow(key: string, cost = 1, nowMs = Date.now()): boolean {
    const safeCost = Math.max(0, cost);
    let bucket = this.buckets.get(key);

    if (!bucket) {
      bucket = {
        tokens: this.maxTokens,
        lastRefillMs: nowMs,
      };
      this.buckets.set(key, bucket);
    } else {
      this.refill(bucket, nowMs);
    }

    if (bucket.tokens >= safeCost) {
      bucket.tokens -= safeCost;
      return true;
    }

    return false;
  }

  public getTokens(key: string, nowMs = Date.now()): number {
    const bucket = this.buckets.get(key);
    if (!bucket) return this.maxTokens;
    this.refill(bucket, nowMs);
    return bucket.tokens;
  }

  public reset(key: string): void {
    this.buckets.delete(key);
  }

  public remove(key: string): void {
    this.buckets.delete(key);
  }

  public clear(): void {
    this.buckets.clear();
  }

  private refill(bucket: Bucket, nowMs: number): void {
    const elapsedMs = nowMs - bucket.lastRefillMs;
    if (elapsedMs <= 0) return;

    const added = (elapsedMs / 1000) * this.refillPerSec;
    bucket.tokens = Math.min(this.maxTokens, bucket.tokens + added);
    bucket.lastRefillMs = nowMs;
  }
}
