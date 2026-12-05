// Access rule from SPEC.md. Must stay identical to stack/acl.py.
export function allowed(user, doc) {
  if (!user || !doc) return false;
  const inScope =
    doc.group === 'firm' ||
    (user.groups || []).includes(doc.group) ||
    (Boolean(doc.matter) && (user.matters || []).includes(doc.matter));
  if (doc.class === 'billing' && !user.billing) return false;
  return inScope;
}

export function countAllowed(user, docs) {
  return docs.filter((doc) => allowed(user, doc)).length;
}
