/**
 * Workers AI text models answer either as `{ response }` or in the OpenAI chat
 * format, and a hosted model can move from one to the other.
 */
export const modelReply = (result: unknown): unknown => {
  const reply = result as { response?: unknown; choices?: { message?: { content?: unknown } }[] } | null | undefined
  return reply?.response ?? reply?.choices?.[0]?.message?.content
}
