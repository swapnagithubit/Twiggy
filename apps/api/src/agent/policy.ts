/**
 * Code-level policy for Genie. The prompt asks the model to behave; this file makes sure it does:
 *  - when to ask a clarifying question instead of acting (deterministic slot check)
 *  - when place_order may be called (explicit yes, after a preview the user has SEEN)
 * The MCP server enforces the same guarantees independently, so a different client or a jailbroken model cannot bypass them.
 */

const NEGATION = /\b(no|nope|not|don'?t|dont|wait|but|change|instead|cancel|stop|nahi|nahin|mat|hold)\b/i;
const AFFIRM = /^(y|yes|yep|yeah|yup|ya|sure|ok|okay|k|confirm|confirmed|go ahead|go for it|place it|place the order|place order|do it|order it|order now|haan|haa|ha|han|kar do|karo|theek hai|thik hai|done|proceed|please do|absolutely|sounds good|looks good|perfect|that'?s? (fine|good|right|correct)|i confirm)\b/i;

export function isAffirmative(text: string): boolean {
  const t = text.trim().toLowerCase().replace(/^[\s"'“”]+/, "");
  if (!t || t.length > 80) return false;
  if (NEGATION.test(t)) return false;
  return AFFIRM.test(t);
}

export interface GuardState {
  turn: number;
  pending_confirmation_id: string | null;
  preview_turn: number | null;
  high_value_prompt_turn: number | null;
  budget_prompt_turn: number | null;
}
export const freshState = (): GuardState => ({
  turn: 0, pending_confirmation_id: null, preview_turn: null, high_value_prompt_turn: null, budget_prompt_turn: null,
});

export const CART_MUTATORS = new Set(["add_to_cart", "update_quantity", "remove_from_cart", "clear_cart"]);

export type Gate = { allow: true; args: Record<string, unknown> } | { allow: false; error: { error: string; message: string } };

/** Decides whether a place_order call from the model is allowed to reach the server. */
export function gatePlaceOrder(state: GuardState, userText: string, args: Record<string, unknown>): Gate {
  const deny = (message: string): Gate => ({ allow: false, error: { error: "USER_CONFIRMATION_REQUIRED", message } });
  const id = typeof args.confirmation_id === "string" ? args.confirmation_id : "";
  if (!state.pending_confirmation_id || id !== state.pending_confirmation_id)
    return deny("No pending preview for this cart. Call preview_order, show the summary to the user, and wait for their reply.");
  if (state.preview_turn === null || state.preview_turn >= state.turn)
    return deny("The user has not seen this preview yet. Show the summary and ask for confirmation; do not call place_order in the same turn.");
  if (!isAffirmative(userText))
    return deny("The user's latest message is not an explicit yes. Ask again or follow their new instruction.");
  const out: Record<string, unknown> = { confirmation_id: id };
  // Extra acknowledgements are only forwarded if the user was ASKED about them in an earlier turn and has now agreed again.
  if (args.acknowledge_high_value === true && state.high_value_prompt_turn !== null && state.high_value_prompt_turn < state.turn) out.acknowledge_high_value = true;
  if (args.acknowledge_over_budget === true && state.budget_prompt_turn !== null && state.budget_prompt_turn < state.turn) out.acknowledge_over_budget = true;
  return { allow: true, args: out };
}

/** After a place_order that failed for lack of an acknowledgement, remember we must ask the user explicitly. */
export function afterPlaceOrderError(state: GuardState, code: string) {
  if (code === "HIGH_VALUE_ACK_REQUIRED") state.high_value_prompt_turn = state.turn;
  if (code === "BUDGET_ACK_REQUIRED") state.budget_prompt_turn = state.turn;
}

// ---------- ask vs act ----------
const REFERENTIAL = /^\s*(make (it|that|them)|add (another|one more|more)|one more|another (one|round)|same again|the same|swap|replace|remove (it|that)|double (it|that)|change (it|that)|less spicy|more spicy|without (it|that)|and (a|one) more)\b/i;
const STOP = new Set("a an the me my i we us please pls can could would you get give want need like some something anything order bring send for with to of and or in on at from it is am are be do just quick now today tonight".split(" "));
const STATIC_VOCAB = new Set(("veg vegetarian nonveg non jain egg eggetarian spicy spice mild hot sweet dessert desserts lunch dinner breakfast snack snacks meal biryani curry rice noodles light healthy cheap budget fast quick under below within minutes mins min rupees rs inr gluten dairy soy peanut peanuts nut nuts shellfish lactose usual again repeat favourite favorite last same").split(" "));

export type Clarify = { reason: "referent_missing" | "too_vague"; hint: string } | null;

export function clarificationNeeded(
  text: string,
  ctx: { cartEmpty: boolean; pendingPreview: boolean; hasHistory: boolean; vocab: Set<string> },
): Clarify {
  const t = text.trim();
  if (!t || isAffirmative(t) || /^(no|nope|thanks|thank you|ok thanks|cancel)\b/i.test(t)) return null;
  if (ctx.pendingPreview) return null;
  if (REFERENTIAL.test(t) && ctx.cartEmpty && !ctx.hasHistory)
    return { reason: "referent_missing", hint: "The user refers to something ('it', 'another', 'two') but the cart is empty and there is no earlier order in this chat. Ask exactly ONE question: what dish (and how many) they mean." };
  if (!ctx.cartEmpty) return null;
  if (/\d/.test(t)) return null; // a price, quantity or time budget is a concrete slot
  const tokens = t.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 1 && !STOP.has(w));
  const concrete = tokens.some((w) => STATIC_VOCAB.has(w) || ctx.vocab.has(w));
  if (!concrete)
    return { reason: "too_vague", hint: "The request is too vague to search (no cuisine, dish, diet, spice or budget). Ask exactly ONE short question that narrows it most, e.g. what cuisine or dish they feel like. Do not call tools." };
  return null;
}

/** Keeps at most one question: cut after the first '?'. */
export function onlyOneQuestion(text: string): string {
  const i = text.indexOf("?");
  return i < 0 ? text.trim() : text.slice(0, i + 1).trim();
}
