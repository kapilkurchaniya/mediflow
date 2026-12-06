"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { createHash, randomBytes } from "crypto";
import { db, schema } from "@/server/db";
import { and, eq, gt, isNull, sql } from "drizzle-orm";
import { seedSystemRoles } from "@/server/roles";
import { hashPassword, verifyPassword, createSession, setSessionCookie, deleteSessionCookie, invalidateSession, getCurrentSession, requireAuth } from "@/server/auth";
import { attemptLogin, changePassword } from "@/server/domain/login";
import { sanitizeNextPath } from "@/server/oauth/google";
import { writeAudit } from "@/server/audit";
import { getAppBaseUrl, sendEmail } from "@/server/email/mailer";
import { buildPasswordResetEmail, buildWelcomeEmail } from "@/server/email/templates";

export async function loginAction(prevState: { error?: string; success?: boolean } | null, formData: FormData) {
  const email = (formData.get("email") as string) ?? "";
  const password = (formData.get("password") as string) ?? "";
  const rawRedirect = (formData.get("redirect") as string) ?? "";

  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || null;

  const result = await attemptLogin(db, { email, password, ip }, verifyPassword);
  if (!result.ok) return { error: result.error };

  const token = (await import("@/server/auth")).generateSessionToken();
  await createSession(token, result.userId, result.tenantId, result.storeId);
  await setSessionCookie(token);

  redirect(sanitizeNextPath(rawRedirect, "/dashboard"));
}

/** Mandatory initial password setup for newly signed-in passwordless (Google OAuth) users. */
export async function setupInitialPasswordAction(
  _prevState: { error?: string } | null,
  formData: FormData,
): Promise<{ error?: string }> {
  const { session, user } = await requireAuth();
  const password = (formData.get("password") as string) ?? "";
  const confirm = (formData.get("confirm") as string) ?? "";
  const nextPath = sanitizeNextPath((formData.get("next") as string) ?? "", "/dashboard");

  if (user.passwordHash) {
    redirect(nextPath);
  }
  if (password.length < 8) {
    return { error: "Password must be at least 8 characters long." };
  }
  if (password !== confirm) {
    return { error: "Passwords do not match." };
  }

  const passwordHash = await hashPassword(password);
  await db
    .update(schema.users)
    .set({ passwordHash })
    .where(eq(schema.users.id, user.id));

  await writeAudit(
    db,
    { tenantId: session.tenantId, storeId: session.storeId, userId: user.id },
    { action: "update", entityType: "user", entityId: user.id, reason: "Initial password setup completed" },
  );

  revalidatePath("/dashboard/settings/profile");
  redirect(nextPath);
}

/** Change the signed-in user's own password and sign out every other device. */
export async function changePasswordAction(prevState: { error?: string; success?: string } | null, formData: FormData) {
  const { session, user } = await requireAuth();
  const result = await changePassword(
    db,
    {
      userId: user.id,
      keepSessionId: session.id,
      current: (formData.get("current") as string) ?? "",
      next: (formData.get("next") as string) ?? "",
      confirm: (formData.get("confirm") as string) ?? "",
    },
    verifyPassword,
    hashPassword,
    { tenantId: session.tenantId, storeId: session.storeId },
  );
  if (!result.ok) return { error: result.error };
  revalidatePath("/dashboard/settings");
  revalidatePath("/dashboard/settings/profile");
  return {
    success:
      result.signedOutElsewhere > 0
        ? `Password saved. ${result.signedOutElsewhere} other signed-in device${result.signedOutElsewhere === 1 ? " was" : "s were"} signed out.`
        : "Password saved.",
  };
}

export async function registerAction(prevState: { error?: string; success?: boolean } | null, formData: FormData) {
  const name = formData.get("name") as string;
  const email = formData.get("email") as string;
  const password = formData.get("password") as string;
  const pharmacyName = formData.get("pharmacyName") as string;

  if (!name || !email || !password || !pharmacyName) {
    return { error: "All fields are required" };
  }

  const emailLower = email.trim().toLowerCase();

  try {
    // Check if user already exists (case-insensitive)
    const existingUsers = await db
      .select({ id: schema.users.id })
      .from(schema.users)
      .where(sql`lower(${schema.users.email}) = ${emailLower}`);

    if (existingUsers.length > 0) {
      return { error: "Email already in use" };
    }
    if (password.length < 8) {
      return { error: "Password must be at least 8 characters long" };
    }

    const passwordHash = await hashPassword(password);

    // Use a transaction to create User, Tenant, and Store
    const result = await db.transaction(async (tx) => {
      // Create Tenant
      const [tenant] = await tx.insert(schema.tenants).values({
        name: pharmacyName.trim(),
      }).returning();

      // Create User
      const [user] = await tx.insert(schema.users).values({
        name: name.trim(),
        email: emailLower,
        passwordHash,
        isPlatformAdmin: false,
      }).returning();

      // Create Store
      const [store] = await tx.insert(schema.stores).values({
        tenantId: tenant.id,
        name: "Main Store",
        code: "MAIN",
        stateCode: "00", // Default or ask user later
      }).returning();

      // Create the system roles (owner, manager, pharmacist, ...) with their permissions, and make this user the Owner
      const roleIds = await seedSystemRoles(tx, tenant.id);
      await tx.insert(schema.memberships).values({
        tenantId: tenant.id,
        userId: user.id,
        roleId: roleIds.owner,
        allStores: true,
      });

      return { user, tenant, store };
    });

    // Create session
    const token = (await import("@/server/auth")).generateSessionToken();
    await createSession(token, result.user.id, result.tenant.id, result.store.id);
    await setSessionCookie(token);

    // Non-blocking branded welcome email for the newly registered pharmacy owner
    const welcome = buildWelcomeEmail({
      ownerName: result.user.name,
      pharmacyName: result.tenant.name,
      onboardingUrl: `${getAppBaseUrl()}/onboarding`,
    });
    void sendEmail({ to: emailLower, ...welcome }).catch(() => {});
  } catch (err) {
    console.error("[registerAction] Registration failed:", err);
    return { error: "Unable to create account right now. Please try again." };
  }

  // Redirect newly registered pharmacy to Onboarding Wizard
  redirect("/onboarding");
}

function hashResetToken(rawToken: string): string {
  return createHash("sha256").update(rawToken).digest("hex");
}

export async function requestPasswordResetAction(
  _prevState: { error?: string; success?: boolean; message?: string } | null,
  formData: FormData,
) {
  const rawEmail = ((formData.get("email") as string) ?? "").trim().toLowerCase();
  if (!rawEmail || !rawEmail.includes("@")) {
    return { error: "Please enter a valid email address." };
  }

  const genericMessage =
    "If an account exists for that email address, we have sent a password reset link.";

  try {
    const [user] = await db
      .select({ id: schema.users.id, name: schema.users.name, email: schema.users.email })
      .from(schema.users)
      .where(sql`lower(${schema.users.email}) = ${rawEmail}`)
      .limit(1);

    if (user) {
      const rawToken = randomBytes(32).toString("base64url");
      const tokenHash = hashResetToken(rawToken);
      const expiresAt = new Date(Date.now() + 30 * 60 * 1000);

      await db.transaction(async (tx) => {
        await tx
          .update(schema.passwordResetTokens)
          .set({ usedAt: new Date() })
          .where(and(eq(schema.passwordResetTokens.userId, user.id), isNull(schema.passwordResetTokens.usedAt)));

        await tx.insert(schema.passwordResetTokens).values({
          userId: user.id,
          tokenHash,
          expiresAt,
        });
      });

      const resetUrl = `${getAppBaseUrl()}/reset-password/${encodeURIComponent(rawToken)}`;
      const rendered = buildPasswordResetEmail({
        userName: user.name || "User",
        resetUrl,
        expiresMinutes: 30,
      });
      await sendEmail({ to: user.email, ...rendered });
    }

    return { success: true, message: genericMessage };
  } catch (err) {
    console.error("[requestPasswordResetAction] Failed:", err);
    return { success: true, message: genericMessage };
  }
}

export async function resetPasswordAction(
  _prevState: { error?: string; success?: boolean } | null,
  formData: FormData,
) {
  const rawToken = ((formData.get("token") as string) ?? "").trim();
  const password = (formData.get("password") as string) ?? "";
  const confirmPassword = (formData.get("confirmPassword") as string) ?? "";

  if (!rawToken) return { error: "Invalid or missing reset token." };
  if (password.length < 8) return { error: "Password must be at least 8 characters long." };
  if (password !== confirmPassword) return { error: "Passwords do not match." };

  const tokenHash = hashResetToken(rawToken);
  const now = new Date();

  const updated = await db.transaction(async (tx) => {
    const [row] = await tx
      .select()
      .from(schema.passwordResetTokens)
      .where(
        and(
          eq(schema.passwordResetTokens.tokenHash, tokenHash),
          isNull(schema.passwordResetTokens.usedAt),
          gt(schema.passwordResetTokens.expiresAt, now),
        ),
      )
      .limit(1);

    if (!row) return false;

    const newHash = await hashPassword(password);
    await tx
      .update(schema.passwordResetTokens)
      .set({ usedAt: now })
      .where(eq(schema.passwordResetTokens.id, row.id));

    await tx
      .update(schema.users)
      .set({ passwordHash: newHash })
      .where(eq(schema.users.id, row.userId));

    // Invalidate all active sessions for security
    await tx.delete(schema.sessions).where(eq(schema.sessions.userId, row.userId));
    return true;
  });

  if (!updated) {
    return { error: "This reset link has expired or has already been used." };
  }

  return { success: true };
}

export async function logoutAction() {
  const { session } = await getCurrentSession();
  if (session) {
    await invalidateSession(session.id);
  }
  await deleteSessionCookie();
  redirect("/login");
}
