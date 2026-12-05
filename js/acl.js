// Access rule from SPEC.md v2. Must stay identical to stack/acl.py.
// A user may open a document when the group or matter rule passes and, for a classed document
// (billing, board, clinical, security, hr ...), the class is among the user's classes.
export function userClasses(user) {
  if (Array.isArray(user?.classes)) return user.classes;
  return user?.billing ? ['billing'] : []; // v1 firm.json
}

export function allowed(user, doc) {
  if (!user || !doc) return false;
  const inScope =
    doc.group === 'firm' ||
    (user.groups || []).includes(doc.group) ||
    (Boolean(doc.matter) && (user.matters || []).includes(doc.matter));
  if (doc.class && !userClasses(user).includes(doc.class)) return false;
  return inScope;
}

export function countAllowed(user, docs) {
  return docs.filter((doc) => allowed(user, doc)).length;
}
