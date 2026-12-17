import {z} from "zod"

export const conversationSchema = z.object({
     title: z.string().optional(),
     userId : z.string().optional()
})

export const messageSchema = z.object({
     message: z.string().trim().min(1).max(8000),
     conversationId : z.string().min(1),
     userId : z.string().optional(),
     tools: z.object({
          webSearch: z.boolean().optional(),
     }).optional(),
     model: z.string().min(1).max(120).optional(),
})
export const getMessageSchema = z.object({
     userId : z.string().optional()
})