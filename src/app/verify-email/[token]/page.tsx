import type { Metadata } from "next";
import { createHash } from "node:crypto";
import Link from "next/link";
import { and, eq, gt, isNull } from "drizzle-orm";
import { CheckCircle2, AlertCircle } from "lucide-react";
import { db, schema } from "@/server/db";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Verify Email",
  robots: { index: false, follow: false },
};

export default async function VerifyEmailPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const rawToken = decodeURIComponent(token || "").trim();
  const tokenHash = rawToken ? createHash("sha256").update(rawToken).digest("hex") : "";
  const now = new Date();

  let verified = false;
  if (tokenHash) {
    verified = await db.transaction(async (tx) => {
      const [row] = await tx
        .select()
        .from(schema.emailVerificationTokens)
        .where(
          and(
            eq(schema.emailVerificationTokens.tokenHash, tokenHash),
            isNull(schema.emailVerificationTokens.usedAt),
            gt(schema.emailVerificationTokens.expiresAt, now),
          ),
        )
        .limit(1);

      if (!row) return false;

      await tx
        .update(schema.emailVerificationTokens)
        .set({ usedAt: now })
        .where(eq(schema.emailVerificationTokens.id, row.id));

      await tx
        .update(schema.users)
        .set({ emailVerifiedAt: now })
        .where(eq(schema.users.id, row.userId));

      return true;
    });
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center py-12 sm:px-6 lg:px-8">
      <div className="sm:mx-auto sm:w-full sm:max-w-md text-center">
        <div className="w-12 h-12 rounded-2xl bg-brand-600 text-white flex items-center justify-center font-bold text-2xl mx-auto shadow-lg shadow-brand-500/30">
          M
        </div>
        <h1 className="mt-6 text-2xl font-bold text-slate-900">
          {verified ? "Email verified" : "Verification link invalid"}
        </h1>
      </div>

      <div className="mt-8 sm:mx-auto sm:w-full sm:max-w-md">
        <div className="bg-white py-8 px-6 shadow-sm sm:rounded-2xl border border-slate-200 text-center space-y-4">
          <div
            className={`mx-auto flex h-12 w-12 items-center justify-center rounded-full ${
              verified ? "bg-emerald-50 text-emerald-600" : "bg-rose-50 text-rose-600"
            }`}
          >
            {verified ? <CheckCircle2 className="h-6 w-6" /> : <AlertCircle className="h-6 w-6" />}
          </div>
          <p className="text-sm text-slate-600">
            {verified
              ? "Your email address has been confirmed on your MediFlow account."
              : "This verification link is invalid or has already expired. You can request a new verification link from Settings."}
          </p>
          <Link
            href="/dashboard"
            className="inline-flex w-full justify-center py-3 px-4 rounded-xl text-sm font-bold text-white bg-brand-600 hover:bg-brand-700 transition-colors"
          >
            Continue to MediFlow
          </Link>
        </div>
      </div>
    </div>
  );
}
