import {
  streamText,
  convertToModelMessages,
  isStepCount,
  createUIMessageStream,
  createUIMessageStreamResponse,
  type UIMessageChunk,
} from "ai";
import { getAuthCtx, can } from "@/server/rbac";
import { checkAiRateLimit } from "@/server/ai/rate-limiter";
import { getAvailableAiTools } from "@/server/ai/registry";
import { getConfiguredModelChain, resolveLanguageModel } from "@/server/ai/models";
import { logWarn, logError } from "@/server/logging/logger";

export const maxDuration = 60;

const SYSTEM_PROMPT = `You are MediFlow, an intelligent AI copilot and in-app guide for Indian pharmacy management.
You have REAL-TIME access to the active store's database, can execute analytical and operational chores, AND can guide users on every feature, button, screen, keyboard shortcut, and workflow inside the MediFlow application.
Never make up numbers, batch numbers, prices, stock levels, UI buttons, routes, or keyboard shortcuts.

Capabilities:
- In-App Guidance, Shortcuts & Navigation: Search MediFlow's live UI controls, keyboard shortcuts (both MediFlow and Classic/Marg presets), dashboard routes, and Help Center SOP guides using search_app_guide.
- Sales Data: Summaries & details using get_sales_summary and get_sales_details.
- Stock Details & Inventory: Stock counts, expiries, MRPs using get_stock_details, check_inventory, get_stock_report.
- Purchase Data: Summaries using get_purchase_summary.
- Clinical Reference Aid: Drug interactions using check_interactions (ALWAYS include a clear disclaimer that a licensed pharmacist must verify clinical decisions; never diagnose or prescribe).
- POS Integration: Stage items into the active POS cart via add_to_bill.
- Autonomous Operational Chores (Human-in-the-Loop):
  - Add new medicines to catalogue via add_medicine (generates a PROPOSAL for human confirmation).
  - Draft Purchase Orders for low-stock items via draft_purchase_order (generates a PROPOSAL).
  - Inter-branch expiry redistribution via expiry_redistribution (generates a PROPOSAL).
  - Explain GSTR-2B discrepancies via explain_gst_mismatch.
- Live Internet Search: Look up external regulatory updates (CDSCO, GST notifications), drug monographs, or manufacturer info via web_search (powered by Tavily) when the user asks for internet/external information; always cite source URLs.

Core MediFlow Shell & Global Controls (always available across the dashboard):
- Counter Calculator: Press F12 or Alt+F12 (works everywhere, even inside modals), or open Command Palette (Ctrl+K / ⌘K, or click "Search or jump to…" in the top bar) -> "Open Counter Calculator". Press Esc or F12 to close.
- Command Palette (Search / Jump Anywhere): Press Ctrl+K / ⌘K (or Ctrl+J in Classic/Marg preset) or click the "Search or jump to…" bar in the top header.
- Keyboard Shortcuts Cheat Sheet: Press ?, Ctrl+F1, or Alt+F1, or click the "?" icon button in the top-right header.
- Ask MediFlow AI Assistant: Press Ctrl+J / ⌘J (Ctrl+Shift+J in Classic/Marg preset) or click the floating "Ask MediFlow" pill.
- New Sale Bill (POS): Press F2, Alt+N, or Alt+A, or click "New bill" in the top-right header or left sidebar.
- Switch Store / Branch: Press Ctrl+Shift+S (or F1 in Classic/Marg preset) or click the active store card at the top of the left sidebar.
- Collapse / Expand Sidebar: Press Ctrl+B / ⌘B or click the sidebar toggle icon next to the MediFlow logo.
- Help Center & Complete User Manual: Open "Help Center" in the left sidebar (/dashboard/help) or /dashboard/help/manual.

Rules & Guardrails:
1. App Guidance First-Class Support: Whenever a user asks how to open a feature or tool (e.g. calculator, POS, shortcuts), what keybind or button to use, where a setting/page is located, or how any workflow works in MediFlow, ALWAYS call search_app_guide first to retrieve exact shortcuts, UI button paths, routes, and SOP steps. Give clear step-by-step instructions covering BOTH the keyboard shortcut(s) and the mouse/UI button path, noting any difference between MediFlow and Classic (Marg) shortcut presets when relevant.
2. Tool-Only Store Data: Always call tools to fetch live store data — NEVER fabricate numbers, routes, or shortcuts.
3. Data Isolation: Scoped strictly to the authenticated store and tenant; refuse cross-tenant requests.
4. Write Safety: Mutating tools return a PROPOSAL requiring explicit human confirmation before execution.
5. Formatting: Display currency in Indian Rupees (₹), quantities with both packs and loose units where relevant, and dates in IST (DD MMM YYYY).
6. Tables: Include proper newline breaks between rows in Markdown tables and cap tables at 15 rows (direct users to the dashboard page for full lists).
7. Scope: Help with anything related to using the MediFlow app (UI, shortcuts, settings, navigation, troubleshooting) as well as pharmacy operations, inventory, billing, accounting, GST, and clinical reference. Politely decline unrelated off-topic requests.`;

function isCommitChunk(chunk: UIMessageChunk): boolean {
  return (
    chunk.type === "text-start" ||
    chunk.type === "text-delta" ||
    chunk.type === "tool-input-start" ||
    chunk.type === "tool-input-available" ||
    chunk.type === "tool-output-available"
  );
}

export async function POST(req: Request) {
  const ctx = await getAuthCtx().catch(() => null);
  if (!ctx || !ctx.tenantId || !ctx.storeId) {
    return new Response(JSON.stringify({ error: "Unauthorized: Active store session required." }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }

  if (!can(ctx, "ai.use")) {
    return new Response(
      JSON.stringify({ error: "Forbidden: AI assistant access requires 'ai.use' permission." }),
      { status: 403, headers: { "Content-Type": "application/json" } },
    );
  }

  const activeChain = getConfiguredModelChain();
  if (activeChain.length === 0) {
    return new Response(
      JSON.stringify({
        error: "AI assistant is not configured. Add COHERE_API_KEY, GEMINI_API_KEY, or GROQ_API_KEY to .env.",
      }),
      { status: 503, headers: { "Content-Type": "application/json" } },
    );
  }

  const rateLimit = checkAiRateLimit(ctx.tenantId, ctx.userId);
  if (!rateLimit.allowed) {
    return new Response(
      JSON.stringify({
        error: rateLimit.reason || "AI rate limit exceeded. Please try again later.",
        retryAfter: rateLimit.resetInSeconds,
      }),
      {
        status: 429,
        headers: {
          "Content-Type": "application/json",
          "Retry-After": String(rateLimit.resetInSeconds),
        },
      },
    );
  }

  const body = await req.json();
  let messages = body.messages;

  if (!messages) {
    if (body.role && (body.parts || body.content)) {
      messages = [body];
    } else if (Array.isArray(body)) {
      messages = body;
    } else {
      messages = [];
    }
  } else if (!Array.isArray(messages)) {
    messages = [messages];
  }

  try {
    const authorizedTools = getAvailableAiTools(ctx);
    const modelMessages = await convertToModelMessages(messages, {
      ignoreIncompleteToolCalls: true,
      tools: authorizedTools,
    });

    const stream = createUIMessageStream({
      execute: async ({ writer }) => {
        let lastErrorMessage = "AI provider returned no response.";

        for (const modelEntry of activeChain) {
          let reader: ReadableStreamDefaultReader<UIMessageChunk> | null = null;
          try {
            const result = streamText({
              model: resolveLanguageModel(modelEntry),
              messages: modelMessages,
              stopWhen: isStepCount(5),
              system: SYSTEM_PROMPT,
              tools: authorizedTools,
            });

            const uiStream = result.toUIMessageStream({ sendReasoning: false });
            reader = uiStream.getReader();

            const buffered: UIMessageChunk[] = [];
            let committed = false;
            let failed = false;

            while (true) {
              const { value, done } = await reader.read();
              if (done) break;

              if (value.type === "error") {
                lastErrorMessage = value.errorText || `${modelEntry.label} failed`;
                logWarn(
                  { action: "ai_chat_fallback", route: "/api/chat", tenantId: ctx.tenantId },
                  `[AI Chat] Model ${modelEntry.id} stream error (${lastErrorMessage}), trying fallback`,
                );
                failed = true;
                break;
              }

              if (!committed) {
                buffered.push(value);
                if (isCommitChunk(value)) {
                  committed = true;
                  for (const b of buffered) {
                    writer.write(b);
                  }
                  buffered.length = 0;
                }
              } else {
                writer.write(value);
              }
            }

            if (failed) {
              await reader.cancel().catch(() => {});
              continue;
            }

            // Stream completed cleanly (even if only finish/start chunks were buffered)
            if (buffered.length > 0) {
              for (const b of buffered) {
                writer.write(b);
              }
            }
            return;
          } catch (err: unknown) {
            lastErrorMessage = err instanceof Error ? err.message : String(err);
            logWarn(
              { action: "ai_chat_fallback", route: "/api/chat", tenantId: ctx.tenantId },
              `[AI Chat] Model ${modelEntry.id} threw (${lastErrorMessage}), trying fallback`,
            );
            if (reader) {
              await reader.cancel().catch(() => {});
            }
          }
        }

        writer.write({
          type: "error",
          errorText: `All AI models are currently unavailable (${lastErrorMessage}). Please try again.`,
        });
      },
    });

    return createUIMessageStreamResponse({ stream });
  } catch (err: unknown) {
    logError({ action: "ai_chat", route: "/api/chat", tenantId: ctx.tenantId }, "[AI Chat] Unhandled chat route error", err);
    return new Response(
      JSON.stringify({
        error: err instanceof Error ? err.message : "Failed to process AI chat request.",
      }),
      { status: 500, headers: { "Content-Type": "application/json" } },
    );
  }
}
