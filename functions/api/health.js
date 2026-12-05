// GET /api/health -> { ok, model }. ok is false when the Workers AI binding is missing.
import { modelFor } from '../_lib/config.js';
import { jsonResponse, methodNotAllowed } from '../_lib/handler.js';

export const onRequestGet = ({ env }) => jsonResponse(200, { ok: Boolean(env.AI), model: modelFor(env) });
export const onRequest = () => methodNotAllowed('GET');
