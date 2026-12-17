import { Request, Response } from "express";
import { z } from "zod";
import { nvidia } from "../../ai/providers/nvidia.js";
import { getUserKey } from "../api-keys/api-keys.service.js";
import { logger } from "../../shared/utils/logger.js";

export const enhancePromptSchema = z.object({
  prompt: z.string().trim().min(1).max(8000),
  mode: z
    .enum(["improve", "concise", "professional", "detailed"])
    .default("improve"),
});

type EnhanceMode = z.infer<typeof enhancePromptSchema>["mode"];

const SYSTEM_PROMPTS: Record<EnhanceMode, string> = {
  improve: [
    "You are an expert prompt engineer.",
    "Rewrite the user's draft message into a clearer and more effective prompt for an AI assistant.",
    "Preserve the original intent, language, tone, and any code or specific details.",
    "Add helpful context, constraints, or a desired output format only when they are clearly implied.",
    "Never answer the request yourself.",
    "Return only the rewritten prompt, with no preamble, label, explanation, or surrounding quotation marks.",
  ].join(" "),
  concise: [
    "You are an expert editor for AI prompts.",
    "Rewrite the user's draft message to be as short and direct as possible while keeping every requirement, constraint, and all code intact.",
    "Never answer the request yourself.",
    "Return only the rewritten message, with no preamble, label, explanation, or surrounding quotation marks.",
  ].join(" "),
  professional: [
    "You are an expert editor.",
    "Rewrite the user's draft message in a polished, professional, and courteous tone suitable for workplace communication.",
    "Preserve the original meaning, facts, and code. Do not add commitments or details the user did not imply.",
    "Never answer the request yourself.",
    "Return only the rewritten message, with no preamble, label, explanation, or surrounding quotation marks.",
  ].join(" "),
  detailed: [
    "You are an expert prompt engineer.",
    "Expand the user's draft message into a detailed, well-structured prompt for an AI assistant.",
    "Preserve the original intent and language, then add useful context, constraints, success criteria, and a clear desired output format.",
    "Do not invent facts that would change the request. Never answer the request yourself.",
    "Return only the rewritten prompt, with no preamble, label, explanation, or surrounding quotation marks.",
  ].join(" "),
};

function cleanModelOutput(text: string): string {
  let output = text.trim();

  // Drop a leading label the model may add despite instructions.
  output = output.replace(/^(enhanced|improved|rewritten)\s+prompt\s*:\s*/i, "");

  // Strip a single pair of wrapping quotes. Do not touch fenced code blocks.
  if (
    output.length > 1 &&
    !output.startsWith("```") &&
    ((output.startsWith('"') && output.endsWith('"')) ||
      (output.startsWith("'") && output.endsWith("'")))
  ) {
    output = output.slice(1, -1).trim();
  }

  return output;
}

export async function enhancePrompt(req: Request, res: Response) {
  try {
    const { prompt, mode } = enhancePromptSchema.parse(req.body);
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({ success: false, message: "Unauthorized" });
    }

    const userKey = await getUserKey(userId, "nvidia");

    const completion = await nvidia.chatCompletion(
      [
        { role: "system", content: SYSTEM_PROMPTS[mode] },
        { role: "user", content: prompt },
      ],
      {
        ...(userKey ? { apiKey: userKey } : {}),
        temperature: 0.35,
        maxTokens: 1600,
      },
    );

    const enhanced = cleanModelOutput(
      completion.choices?.[0]?.message?.content || "",
    );

    if (!enhanced) {
      return res.status(502).json({
        success: false,
        message: "The AI returned an empty prompt. Please try again.",
      });
    }

    return res.status(200).json({ success: true, data: { enhanced } });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({
        success: false,
        message: error.issues.map((issue) => issue.message).join(", "),
      });
    }

    const statusCode = (error as { statusCode?: number })?.statusCode;
    logger.error({ error, statusCode }, "Prompt enhancement failed");

    // Never forward a provider 401: the client interceptor treats it as an
    // expired session and signs the user out.
    if (statusCode === 401 || statusCode === 403) {
      return res.status(422).json({
        success: false,
        message:
          "The AI provider rejected the request. Check your API key in Settings → API Keys.",
      });
    }
    if (statusCode === 429) {
      return res.status(429).json({
        success: false,
        message: "The AI provider rate limit was reached. Try again shortly.",
      });
    }

    return res.status(502).json({
      success: false,
      message: "The AI could not enhance your prompt. Please try again.",
    });
  }
}
