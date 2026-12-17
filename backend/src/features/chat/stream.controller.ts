import { Request, Response, NextFunction } from "express";
import { messageSchema } from "./conversation.validator.js";
import { streamAiResponse } from "./chat-completion.service.js";
import { assertConversationOwner } from "./message.service.js";
import { logger } from "../../shared/utils/logger.js";

export async function streamChatHandler(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  const userId = req.user?.id;
  if (!userId) {
    res.status(401).json({ success: false, message: "Unauthorized" });
    return;
  }

  const parsed = messageSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ success: false, message: "Invalid request", errors: parsed.error.issues });
    return;
  }

  const { message, conversationId, tools, model } = parsed.data;

  // Verify ownership before opening the stream so a bad id never starts
  // an AI request against another user's conversation.
  try {
    await assertConversationOwner(conversationId, userId);
  } catch (err) {
    const statusCode = (err as { statusCode?: number }).statusCode || 404;
    res.status(statusCode).json({ success: false, message: "Conversation not found" });
    return;
  }

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders();

  try {
    const stream = streamAiResponse(message, conversationId, userId, tools, model);

    for await (const chunk of stream) {
      if (res.destroyed) break;

      // capture and write source
      if (chunk.startsWith("__sources__:")) {
        try {
          const sources = JSON.parse(chunk.slice(12));
          res.write(`data: ${JSON.stringify({ type: "sources", sources })}\n\n`);
        } catch (err) {
          logger.warn({ err }, "Failed to serialize stream sources");
        }
        continue;
      }
      if (chunk.startsWith("__brain__:")) {
        const saved = parseInt(chunk.slice(10), 10);
        if (saved > 0) {
          res.write(`data: ${JSON.stringify({ type: "brain", saved })}\n\n`);
        }
        continue;
      }
      if (chunk.startsWith("__error__:")) {
        const error = chunk.slice(10).trim() || "The AI provider could not complete this request.";
        res.write(`data: ${JSON.stringify({ type: "error", error })}\n\n`);
        continue;
      }
      res.write(`data: ${JSON.stringify({ content: chunk })}\n\n`);
    }

    if (!res.destroyed && !res.writableEnded) {
      res.write("data: [DONE]\n\n");
    }
  } catch (err) {
    logger.error({ err, conversationId }, "Stream error");
    if (!res.destroyed && !res.writableEnded) {
      const message =
        err instanceof Error && err.message
          ? err.message
          : "The response stream failed. Please try again.";
      res.write(`data: ${JSON.stringify({ type: "error", error: message })}\n\n`);
      res.write("data: [DONE]\n\n");
    }
  } finally {
    if (!res.destroyed && !res.writableEnded) {
      res.end();
    }
  }
}
