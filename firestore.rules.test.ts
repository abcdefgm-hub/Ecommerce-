// Payload verification matrix for DRAFT_firestore.rules and firestore.rules
export const DIRTY_DOZEN_CASES = [
  { id: 1, target: '/users/u1', op: 'get', auth: null, expected: 'PERMISSION_DENIED' },
  { id: 2, target: '/users/u1', op: 'create', auth: { uid: 'u1', email_verified: false }, expected: 'PERMISSION_DENIED' },
  { id: 3, target: '/users/u2', op: 'get', auth: { uid: 'u1', email_verified: true }, expected: 'PERMISSION_DENIED' },
  { id: 4, target: '/orders/ORD1', op: 'create', payload: { userId: 'u2' }, expected: 'PERMISSION_DENIED' },
  { id: 5, target: '/orders/ORD1', op: 'create', payload: { isAdminApproved: true }, expected: 'PERMISSION_DENIED' },
  { id: 6, target: '/orders/ORD1', op: 'create', payload: { total: -50 }, expected: 'PERMISSION_DENIED' },
  { id: 7, target: '/orders/ORD1', op: 'create', payload: { phoneE164: 'bad' }, expected: 'PERMISSION_DENIED' },
  { id: 8, target: '/orders', op: 'list', query: 'unscoped', expected: 'PERMISSION_DENIED' },
  { id: 9, target: '/orders/ORD1', op: 'update', existing: { status: 'delivered' }, expected: 'PERMISSION_DENIED' },
  { id: 10, target: '/orders/ORD1', op: 'update', payload: { userId: 'u2' }, expected: 'PERMISSION_DENIED' },
  { id: 11, target: '/orders/MISSING/messages/M1', op: 'create', expected: 'PERMISSION_DENIED' },
  { id: 12, target: '/orders/ORD1', op: 'create', payload: { createdAt: '2026-01-01' }, expected: 'PERMISSION_DENIED' },
];
