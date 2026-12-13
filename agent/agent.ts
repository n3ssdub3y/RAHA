import { groq } from "@ai-sdk/groq";
import { defineAgent } from "eve";

/**
 * Model: Groq when GROQ_API_KEY is set (fast and has a free tier), otherwise Vercel AI Gateway.
 * Override the Groq model with GROQ_MODEL. Both run on the eve framework either way.
 *
 * defaultTools:false removes eve's generic shell / file tools: this agent talks to the public, so it
 * only gets the typed restaurant tools in agent/tools/.
 */
const useGroq = Boolean(process.env.GROQ_API_KEY);

export default defineAgent(
  useGroq
    ? {
        model: groq(process.env.GROQ_MODEL ?? "openai/gpt-oss-120b"),
        modelContextWindowTokens: 128_000,
        defaultTools: false,
        // low reasoning effort: noticeably faster and fewer tokens per call, plenty for order-taking
        modelOptions: { providerOptions: { groq: { reasoningEffort: "low" } } },
      }
    : {
        model: "openai/gpt-6-luna-fast",
        reasoning: "high",
        defaultTools: false,
      },
);
