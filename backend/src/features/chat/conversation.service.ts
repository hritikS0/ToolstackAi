import { getPrismaClient } from "../../shared/db/prismaClient.js";
import { deleteMediaByConversation } from "../media/media.service.js";
import { deletePdfFromStorage } from "../pdf/pdf.service.js";

export async function conversationService(title: string, userId: string) {
  const prisma = getPrismaClient();

  const conversation = await prisma.conversation.create({
    data: {
      title: title || "New Chat",
      userId,
    },
  });
  return {
    conversation: {
      id: conversation.id,
      title: conversation.title,
      userId: conversation.userId,
      settings: conversation.settings,
    },
  };
}
export async function getConversations(userId: string, limit = 20, offset = 0) {
  const prisma = getPrismaClient();
  const [conversations, total] = await Promise.all([
    prisma.conversation.findMany({
      where: { userId },
      orderBy: { updatedAt: 'desc' },
      take: limit,
      skip: offset,
    }),
    prisma.conversation.count({ where: { userId } }),
  ]);
  return { conversations, total, hasMore: offset + limit < total };
}

export async function deleteConversation(conversationId: string, userId: string) {
  const prisma = getPrismaClient();
  const conv = await prisma.conversation.findUnique({ where: { id: conversationId } });
  if (!conv || conv.userId !== userId) {
    throw Object.assign(new Error("Conversation not found"), { statusCode: 404 });
  }
  await prisma.message.deleteMany({ where: { conversationId } });
  await prisma.conversation.delete({ where: { id: conversationId } });

  deleteMediaByConversation(conversationId).catch(() => { });
  deletePdfFromStorage(conversationId).catch(() => { });
}

export async function deleteAllConversations(userId: string) {
  const prisma = getPrismaClient();
  const conversations = await prisma.conversation.findMany({
    where: { userId },
    select: { id: true, type: true },
  });

  const conversationIds = conversations.map(c => c.id);
  if (conversationIds.length === 0) return 0;

  await prisma.message.deleteMany({ where: { conversationId: { in: conversationIds } } });
  const result = await prisma.conversation.deleteMany({ where: { userId } });

  for (const c of conversations) {
    deleteMediaByConversation(c.id).catch(() => { });
    deletePdfFromStorage(c.id).catch(() => { });
  }

  return result.count;
}

export async function updateConversation(conversationId: string, userId: string, data: { title?: string; settings?: any }) {
  const prisma = getPrismaClient();
  const conv = await prisma.conversation.findUnique({ where: { id: conversationId } });
  if (!conv || conv.userId !== userId) {
    throw Object.assign(new Error("Conversation not found"), { statusCode: 404 });
  }
  const mergedSettings =
    data.settings !== undefined
      ? {
          ...((conv.settings as Record<string, unknown> | null) || {}),
          ...(data.settings as Record<string, unknown>),
        }
      : undefined;

  return prisma.conversation.update({
    where: { id: conversationId },
    data: {
      title: data.title,
      settings: mergedSettings as any,
    },
  });
}
