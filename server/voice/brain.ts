import Anthropic from "@anthropic-ai/sdk";
import { config } from "../config";
import { PERSONA, TOOLS, type ToolName } from "./persona";

export interface Reply {
  tool: ToolName | null;
  refused: boolean;
}
export type Turn = { role: "user" | "assistant"; content: string };
export interface Brain {
  reply(o: { about: string; history: Turn[]; signal: AbortSignal; onText: (delta: string) => void }): Promise<Reply>;
}

/** Speed matters most on a call, so thinking stays short and Opus runs in fast mode. */
const tuning = (model: string) => ({
  output_config: { effort: "low" as const },
  ...(model.startsWith("claude-haiku") ? { thinking: { type: "disabled" as const } } : {}),
  ...(model === "claude-opus-5-5" ? { speed: "fast" as const } : {}),
});

export class ClaudeBrain implements Brain {
  private client = new Anthropic({
    apiKey: config.anthropicKey || undefined,
    maxRetries: 1,
    timeout: 20_000,
    defaultHeaders: config.anthropicWorkspace ? { "anthropic-workspace-id": config.anthropicWorkspace } : undefined,
  });

  async reply({ about, history, signal, onText }: Parameters<Brain["reply"]>[0]): Promise<Reply> {
    const stream = this.client.beta.messages.stream(
      {
        model: config.model,
        max_tokens: 1500,
        // The rules never change, so they are cached. What she knows comes after them.
        system: [
          { type: "text", text: PERSONA, cache_control: { type: "ephemeral" } },
          { type: "text", text: `<family_memories>\n${about}\n</family_memories>`, cache_control: { type: "ephemeral" } },
        ],
        tools: TOOLS,
        messages: history,
        ...(config.model.startsWith("claude-haiku") ? {} : { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const }),
        ...tuning(config.model),
      },
      { signal },
    );
    stream.on("text", (delta) => delta && onText(delta));
    const m = await stream.finalMessage();
    const use = m.stop_reason === "tool_use" ? m.content.find((b) => b.type === "tool_use") : undefined;
    return { tool: (use?.name as ToolName) ?? null, refused: m.stop_reason === "refusal" };
  }
}
