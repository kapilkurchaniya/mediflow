import { randomUUID } from "node:crypto";
import { createSafeActionClient } from "next-safe-action";
import type { Permission } from "@/lib/permissions";
import { requirePermission } from "./rbac";
import { DomainError } from "./errors";
import { captureException } from "./observability/error-reporter";

/**
 * Formats an unexpected action error safely: DomainError surfaces its own message,
 * while unexpected errors are logged via ErrorReporter with a short correlation ID.
 */
export function handleActionError(
  e: unknown,
  fallbackMessage = "Something went wrong. Please try again.",
  context?: { action?: string; tenantId?: string },
): string {
  if (e instanceof DomainError) return e.message;
  const ref = randomUUID().slice(0, 8);
  captureException(e, {
    tenantId: context?.tenantId,
    metadata: { action: context?.action ?? "server_action", status: ref },
  });
  return `${fallbackMessage} (Ref: ${ref})`;
}

/**
 * Base client for every Server Action. Errors thrown inside an action become `serverError` on the result:
 * a DomainError (incl. ForbiddenError) shows its own message, anything else a generic one and is logged.
 */
export const actionClient = createSafeActionClient({
  handleServerError(e) {
    return handleActionError(e, "Something went wrong. Please try again.", {
      action: "safe_action_client",
    });
  },
});

/**
 * An action that needs a signed-in user holding `permission`. `ctx` carries tenantId, storeId, userId and
 * the permission set, so actions never trust ids from the client:
 *
 *   export const createRack = protectedAction("medicine.manage")
 *     .inputSchema(z.object({ code: z.string().min(1) }))
 *     .action(async ({ parsedInput, ctx }) => { ...use ctx.tenantId, ctx.storeId... });
 */
export const protectedAction = (permission: Permission) =>
  actionClient.use(async ({ next }) => next({ ctx: await requirePermission(permission) }));
