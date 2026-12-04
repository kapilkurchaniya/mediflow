interface Bucket {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, Bucket>();

export function checkMobileAuthRateLimit(
  key: string,
  maxRequests = 15,
  windowMs = 60_000,
): { allowed: boolean; retryAfterSeconds: number } {
  const now = Date.now();
  const existing = buckets.get(key);
  if (!existing || now >= existing.resetAt) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    if (buckets.size > 5000) {
      for (const [k, b] of buckets.entries()) {
        if (now >= b.resetAt) buckets.delete(k);
      }
    }
    return { allowed: true, retryAfterSeconds: 0 };
  }

  existing.count += 1;
  if (existing.count > maxRequests) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
    };
  }

  return { allowed: true, retryAfterSeconds: 0 };
}

/**
 * Multi-instance distributed rate limiter backed by Upstash Redis REST when
 * `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` are configured,
 * falling back seamlessly to in-memory buckets for local dev and tests.
 */
export async function checkDistributedRateLimit(
  key: string,
  maxRequests = 15,
  windowMs = 60_000,
): Promise<{ allowed: boolean; retryAfterSeconds: number }> {
  const redisUrl = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const redisToken = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();

  if (!redisUrl || !redisToken || process.env.NODE_ENV === "test") {
    return checkMobileAuthRateLimit(key, maxRequests, windowMs);
  }

  try {
    const redisKey = `rl:${key}`;
    const res = await fetch(`${redisUrl.replace(/\/+$/, "")}/pipeline`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${redisToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify([
        ["INCR", redisKey],
        ["PEXPIRE", redisKey, windowMs, "NX"],
        ["PTTL", redisKey],
      ]),
      signal: AbortSignal.timeout(1500),
    });

    if (!res.ok) {
      return checkMobileAuthRateLimit(key, maxRequests, windowMs);
    }

    const data = (await res.json()) as Array<{ result?: number }>;
    const count = Number(data?.[0]?.result ?? 1);
    const pttl = Number(data?.[2]?.result ?? windowMs);

    if (count > maxRequests) {
      return {
        allowed: false,
        retryAfterSeconds: Math.max(1, Math.ceil(Math.max(pttl, 1000) / 1000)),
      };
    }

    return { allowed: true, retryAfterSeconds: 0 };
  } catch {
    return checkMobileAuthRateLimit(key, maxRequests, windowMs);
  }
}

export function getClientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  return headers.get("x-real-ip")?.trim() || "unknown";
}
