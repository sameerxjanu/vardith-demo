// Server-sent event framing, and a reader for the Workers AI token stream.

export const SSE_HEADERS = {
  'content-type': 'text/event-stream; charset=utf-8',
  'cache-control': 'no-store, no-transform',
  'x-content-type-options': 'nosniff',
};

export function sseFrame(event, data) {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

function deltaOf(chunk) {
  if (!chunk || typeof chunk !== 'object') return '';
  if (typeof chunk.response === 'string') return chunk.response; // Workers AI native shape
  const choice = Array.isArray(chunk.choices) ? chunk.choices[0] : undefined; // OpenAI-style shape
  const content = choice && (choice.delta ? choice.delta.content : choice.message && choice.message.content);
  return typeof content === 'string' ? content : '';
}

/** Yield text pieces from env.AI.run(..., { stream: true }). Also accepts a non-streamed result. */
export async function* modelDeltas(result) {
  if (!result) throw new Error('empty model result');
  if (typeof result.getReader !== 'function') {
    const text = deltaOf(result);
    if (text) yield text;
    return;
  }
  const reader = result.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  for (;;) {
    const { value, done } = await reader.read();
    buffer += done ? decoder.decode() : decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = done ? '' : lines.pop();
    for (const line of lines) {
      if (!line.startsWith('data:')) continue;
      const payload = line.slice(5).trim();
      if (payload === '[DONE]') return;
      let chunk;
      try {
        chunk = JSON.parse(payload);
      } catch {
        continue; // keep-alive or a partial line; the model stream has no other non-JSON data
      }
      const text = deltaOf(chunk);
      if (text) yield text;
    }
    if (done) return;
  }
}
