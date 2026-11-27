import { getPrismaClient } from "../../shared/db/prismaClient.js";
import { getSignedUrl } from "../../services/storage.service.js";

export async function touchConversation(conversationId: string) {
  const prisma = getPrismaClient();
  await prisma.conversation.update({
    where: { id: conversationId },
    data: { updatedAt: new Date() },
  }).catch(() => {});
}

export async function createMessageService(
  message: string,
  conversationId: string,
  role: string = "user",
) {
  const prisma = getPrismaClient();
  if (!message || !conversationId) {
    throw Object.assign(new Error("Message and Conversation ID are required"), {
      statusCode: 400,
    });
  }
  const messages = await prisma.message.create({
    data: {
      content: message,
      conversationId: conversationId,
      role: role,
    },
  });
  touchConversation(messages.conversationId);
  return messages;
}
export async function assertConversationOwner(conversationId: string, userId: string) {
  const prisma = getPrismaClient();
  const conversation = await prisma.conversation.findUnique({
    where: { id: conversationId },
    select: { id: true, userId: true },
  });
  if (!conversation || conversation.userId !== userId) {
    throw Object.assign(new Error("Conversation not found"), { statusCode: 404 });
  }
  return conversation;
}

export async function getMessageService(conversationId: string, userId: string) {
    await assertConversationOwner(conversationId, userId);
    const prisma = getPrismaClient();
    const messages = await prisma.message.findMany({
      where: {
        conversationId
      },
      orderBy: {
        createdAt: "asc"
      },
      include: {
        chatMedia: true,
      },
    });

    return await Promise.all(
      messages.map(async (msg) => {
        if (msg.chatMedia?.filePath) {
          const bucket = msg.chatMedia.mediaType === "pdf" ? "pdfs" : "images";
          const url = await getSignedUrl(msg.chatMedia.filePath, bucket).catch(() => null);
          return {
            ...msg,
            chatMedia: { id: msg.chatMedia.id, fileName: msg.chatMedia.fileName, mimeType: msg.chatMedia.mimeType, filePath: msg.chatMedia.filePath, mediaType: msg.chatMedia.mediaType, url },
          };
        }
        return msg;
      }),
    );
}
