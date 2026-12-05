// POST /api/ask { question, role, session } -> server-sent events (token, citations, audit, done, error).
import { handleAsk, methodNotAllowed } from '../_lib/handler.js';

export const onRequestPost = (context) => handleAsk(context);
export const onRequest = () => methodNotAllowed('POST');
