// Session state: current role, tour mode and the audit log. Kept in sessionStorage so a refresh keeps the log.
const KEY = `vardith-demo-session-v2-${new URLSearchParams(window.location.search).get('industry') || 'law'}`;
const listeners = new Set();

function read() {
  try {
    return JSON.parse(sessionStorage.getItem(KEY)) || null;
  } catch (err) {
    return null; // storage blocked or corrupt: start a fresh session
  }
}

let state = read() || { role: null, tour: true, log: [], sessionId: null };

function commit(next) {
  state = next;
  try {
    sessionStorage.setItem(KEY, JSON.stringify(state));
  } catch (err) {
    /* storage blocked: the session still works in memory */
  }
  listeners.forEach((listener) => listener(state));
}

export const getState = () => state;
export function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function init(defaultRole, validRoles) {
  const role = validRoles.includes(state.role) ? state.role : defaultRole;
  const sessionId = state.sessionId || (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()));
  commit({ ...state, role, sessionId, log: Array.isArray(state.log) ? state.log : [] });
}

export const setRole = (role) => commit({ ...state, role });
export const setTour = (tour) => commit({ ...state, tour });

/**
 * Add an audit row. A tour question replayed for the same person refreshes its row instead of duplicating it.
 * entry: { role, text, qid, outcome: 'allowed'|'refused'|'no_answer'|'none'|'approved', docs: string[], blocked: number,
 *          source: 'tour'|'picked'|'typed'|'live'|'approval', note?: string }
 */
export function logQuestion(entry) {
  const row = { ...entry, at: new Date().toISOString(), id: `${Date.now()}-${state.log.length}` };
  const isRepeat = (old) => entry.source === 'tour' && old.source === 'tour' && old.qid === entry.qid && old.role === entry.role;
  commit({ ...state, log: [row, ...state.log.filter((old) => !isRepeat(old))] });
  return row;
}

export const clearLog = () => commit({ ...state, log: [] });
