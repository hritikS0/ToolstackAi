import fs from "node:fs/promises";
import { getPrismaClient } from "../../shared/db/prismaClient.js";
import { generateEmbedding, chunkText } from "../../ai/embeddings/embeddings.js";
import { nvidia } from "../../ai/providers/nvidia.js";
import { pdfRagPrompt } from "../../ai/prompts/prompts.js";
import { InMemoryVectorStore } from "../../ai/vector-store/in-memory.js";
import { logger } from "../../shared/utils/logger.js";
import { handleAIError } from "../../shared/utils/ai-error-handler.js";
import {
  uploadFileFromDisk,
  getSignedUrl,
  deleteFile,
} from "../../services/storage.service.js";
import { getUserKey } from "../api-keys/api-keys.service.js";
const documentStores = new Map<string, InMemoryVectorStore>();

async function extractPdfText(filePath: string): Promise<string> {
  const { PDFParse } = await import("pdf-parse");
  const fileBuffer = await fs.readFile(filePath);
  const pdf = new PDFParse({ data: new Uint8Array(fileBuffer) });
  const textResult = await pdf.getText();
  pdf.destroy().catch(() => {});
  return textResult.text || "";
}

export async function processPdfUpload(
  file: Express.Multer.File,
  userId: string,
  conversationId?: string,
  userMessage?: string,
): Promise<{ documentId: string; name: string; chunks: number; answer?: string; answerError?: string }> {
  const prisma = getPrismaClient();

  const extractedText = await extractPdfText(file.path);
  if (!extractedText.trim()) {
    throw Object.assign(
      new Error("No readable text was found in this PDF. Scanned/image-only PDFs are not supported yet."),
      { statusCode: 422 },
    );
  }

  let document: { id: string };

  if (conversationId) {
    const existing = await prisma.conversation.findUnique({
      where: { id: conversationId },
      select: { id: true, userId: true },
    });
    if (!existing || existing.userId !== userId) {
      throw Object.assign(new Error("Conversation not found"), { statusCode: 404 });
    }
    await prisma.pdfEmbedding.deleteMany({ where: { conversationId: existing.id } });
    document = existing;
  } else {
    document = await prisma.conversation.create({
      data: {
        title: file.originalname.replace(/\.pdf$/i, ""),
        type: "chat",
        userId,
      },
    });
  }

  const upload = await uploadFileFromDisk(file.path, file.originalname, "application/pdf", userId, "pdfs");

  await prisma.conversation.update({
    where: { id: document.id },
    data: {
      title: file.originalname.replace(/\.pdf$/i, ""),
      type: "chat",
      storagePath: upload.fullPath,
    },
  });

  await prisma.storedFile.create({
    data: {
      userId,
      name: file.originalname,
      type: "pdf",
      bucket: "pdfs",
      storagePath: upload.fullPath,
      size: file.size,
      mimeType: "application/pdf",
    },
  });

  const chatMedia = await prisma.chatMedia.create({
    data: {
      conversationId: document.id,
      userId,
      fileName: file.originalname,
      mimeType: "application/pdf",
      filePath: upload.fullPath,
      mediaType: "pdf",
    },
  });

  const promptText = userMessage?.trim() || `📄 ${file.originalname}`;

  await prisma.message.create({
    data: {
      conversationId: document.id,
      role: "user",
      content: promptText,
      chatMediaId: chatMedia.id,
    },
  });

  const chunks = await chunkText(extractedText);
  const store = new InMemoryVectorStore();

  const CONCURRENCY = 3;
  const results: { chunkId: string; vector: number[]; chunkIndex: number; text: string }[] = [];

  for (let i = 0; i < chunks.length; i += CONCURRENCY) {
    const batch = chunks.slice(i, i + CONCURRENCY);
    const batchResults = await Promise.allSettled(
      batch.map(async (text, j) => {
        const chunkIndex = i + j;
        const vector = await generateEmbedding(text, "passage", userId);
        return { chunkId: `${document.id}-chunk-${chunkIndex}`, vector, chunkIndex, text };
      }),
    );

    for (const result of batchResults) {
      if (result.status === "fulfilled") {
        results.push(result.value);
      } else {
        logger.error({ err: result.reason, chunkIndex: "unknown" }, "Failed to embed PDF chunk");
      }
    }
  }

  for (const { chunkId, vector, chunkIndex, text } of results) {
    await store.storeEmbedding(chunkId, vector, {
      documentId: document.id,
      chunkIndex,
      text,
    });
  }

  documentStores.set(document.id, store);

  await prisma.pdfEmbedding.createMany({
    data: results.map(({ chunkIndex, text, vector }) => ({
      conversationId: document.id,
      chunkIndex,
      text,
      vector,
    })),
  });

  const indexingError =
    chunks.length > 0 && results.length === 0
      ? "The PDF was uploaded, but its text could not be indexed. Check your embedding API key and try asking again."
      : undefined;

  let answer: string | undefined;
  let answerError: string | undefined = indexingError;
  if (userMessage?.trim()) {
    try {
      const answerResult = await answerPdfQuestion(userMessage.trim(), document.id, userId, false);
      answer = answerResult.answer;
      answerError = undefined;
    } catch (err) {
      logger.error({ err, documentId: document.id }, "Failed to answer question on PDF upload");
      answerError =
        err instanceof Error && err.message
          ? err.message
          : "The PDF was uploaded, but the AI could not answer your question. Please try again.";
    }
  }

  return {
    documentId: document.id,
    name: file.originalname,
    chunks: chunks.length,
    answer,
    answerError,
  };
}

export async function getPdfFilePath(documentId: string): Promise<string> {
  const prisma = getPrismaClient();
  const conv = await prisma.conversation.findUnique({
    where: { id: documentId },
    select: { storagePath: true },
  });
  if (!conv?.storagePath) throw Object.assign(new Error("PDF file not found in storage"), { statusCode: 404 });
  return getSignedUrl(conv.storagePath, "pdfs");
}

export async function deletePdfFromStorage(documentId: string): Promise<void> {
  const prisma = getPrismaClient();
  const conv = await prisma.conversation.findUnique({
    where: { id: documentId },
    select: { storagePath: true },
  });
  if (conv?.storagePath) {
    await deleteFile(conv.storagePath, "pdfs").catch(() => {});
    await prisma.conversation.update({
      where: { id: documentId },
      data: { storagePath: "" },
    });
    await prisma.storedFile.deleteMany({ where: { storagePath: conv.storagePath } }).catch(() => {});
  }
}

export async function answerPdfQuestion(
  question: string,
  documentId: string,
  userId: string,
  saveUserMessage: boolean = true,
): Promise<{ answer: string }> {
  const prisma = getPrismaClient();
  const conversation = await prisma.conversation.findUnique({
    where: { id: documentId },
    select: { id: true, userId: true, storagePath: true },
  });
  if (!conversation || conversation.userId !== userId) {
    throw Object.assign(new Error("Document not found"), { statusCode: 404 });
  }

  let store = documentStores.get(documentId);

  if (!store) {
    const embeddings = await prisma.pdfEmbedding.findMany({
      where: { conversationId: documentId },
      orderBy: { chunkIndex: "asc" },
    });

    if (embeddings.length > 0) {
      store = new InMemoryVectorStore();
      for (const e of embeddings) {
        await store.storeEmbedding(`${documentId}-chunk-${e.chunkIndex}`, e.vector, {
          documentId,
          chunkIndex: e.chunkIndex,
          text: e.text,
        });
      }
      documentStores.set(documentId, store);
      logger.info({ documentId, chunks: embeddings.length }, "Rehydrated PDF embeddings from database");
    }
  }

  if (!store) {
    if (!conversation.storagePath) {
      throw Object.assign(new Error("Document not found. Please upload the PDF again."), { statusCode: 404 });
    }

    const signedUrl = await getSignedUrl(conversation.storagePath, "pdfs");
    const response = await fetch(signedUrl);
    if (!response.ok) {
      throw Object.assign(new Error("Failed to retrieve document from storage"), { statusCode: 500 });
    }

    const pdfBuffer = Buffer.from(await response.arrayBuffer());
    const { PDFParse } = await import("pdf-parse");
    const pdf = new PDFParse({ data: new Uint8Array(pdfBuffer) });
    const textResult = await pdf.getText();
    pdf.destroy().catch(() => {});
    const extractedText = textResult.text || "";

    if (!extractedText.trim()) {
      throw Object.assign(new Error("Could not extract text from document"), { statusCode: 422 });
    }

    const chunks = await chunkText(extractedText);
    store = new InMemoryVectorStore();

    const CONCURRENCY = 3;
    const results: { chunkId: string; vector: number[]; chunkIndex: number; text: string }[] = [];

    for (let i = 0; i < chunks.length; i += CONCURRENCY) {
      const batch = chunks.slice(i, i + CONCURRENCY);
      const batchResults = await Promise.allSettled(
        batch.map(async (text, j) => {
          const chunkIndex = i + j;
          const vector = await generateEmbedding(text, "passage", userId);
          return { chunkId: `${documentId}-chunk-${chunkIndex}`, vector, chunkIndex, text };
        }),
      );

      for (const r of batchResults) {
        if (r.status === "fulfilled") results.push(r.value);
        else logger.error({ err: r.reason }, "Failed to embed PDF chunk during rehydration");
      }
    }

    for (const { chunkId, vector, chunkIndex, text } of results) {
      await store.storeEmbedding(chunkId, vector, { documentId, chunkIndex, text });
    }

    documentStores.set(documentId, store);

    await prisma.pdfEmbedding.createMany({
      data: results.map(({ chunkIndex, text, vector }) => ({
        conversationId: documentId,
        chunkIndex,
        text,
        vector,
      })),
    });

    logger.info({ documentId, chunks: results.length }, "Re-embedded PDF from Supabase and persisted");
  }

  const questionVector = await generateEmbedding(question, "query", userId);
  const results = await store.searchEmbeddings(questionVector, 5);
  const context = results
    .map((r) => (r.metadata as { text?: string }).text || "")
    .filter(Boolean)
    .join("\n\n---\n\n");

  if (!context) {
    return { answer: "No relevant content found in the document to answer your question." };
  }

  const MAX_CONTEXT_CHARS = 6000;
  const truncated = context.length > MAX_CONTEXT_CHARS ? context.slice(0, MAX_CONTEXT_CHARS) + "\n\n[...]" : context;

  const prompt = pdfRagPrompt(truncated, question);

  logger.info({ contextLength: truncated.length, documentId }, "answerPdfQuestion prompt");

  try {
    const userKey = await getUserKey(userId, "nvidia");
    const completion = await nvidia.chatCompletion([
      {
        role: "system",
        content:
          "You are a helpful document analysis assistant. Ground your response in the provided document context. You may summarize, analyze, evaluate, or give constructive feedback based on the document's contents, and only state something is missing if the required facts are not in the document.",
      },
      { role: "user", content: `Context:\n${truncated}\n\nQuestion: ${question}` },
    ], userKey ? { apiKey: userKey } : {});
    const answer = completion.choices[0]?.message?.content || "No response generated.";

    logger.info({ answerLength: answer.length }, "answerPdfQuestion response");

    const ops: any[] = [];
    if (saveUserMessage) {
      ops.push(
        prisma.message.create({
          data: { conversationId: documentId, role: "user", content: question },
        }),
      );
    }
    ops.push(
      prisma.message.create({
        data: { conversationId: documentId, role: "assistant", content: answer },
      }),
      prisma.toolExecution.create({
        data: {
          conversationId: documentId,
          toolName: "pdf-rag",
          status: "completed",
          input: { question } as never,
          output: { answerLength: answer.length } as never,
          startedAt: new Date(),
          completedAt: new Date(),
        },
      }),
      prisma.conversation.update({
        where: { id: documentId },
        data: { updatedAt: new Date() },
      }),
    );
    await prisma.$transaction(ops);

    return { answer };
  } catch (err) {
    logger.error({ err, documentId, question }, "answerPdfQuestion failed");
    throw Object.assign(new Error("Failed to get response from AI. Please try again."), { statusCode: 502 });
  }
}
