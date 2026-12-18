# Security Specification (Sora & Loom Storefront)

## 1. Data Invariants
1. A `UserProfile` document at `/users/{userId}` can only be read, created, or updated by the verified owner (`request.auth.uid == userId`), never listed globally, and must contain a valid E.164 `phoneE164`.
2. An `Order` document at `/orders/{orderId}` cannot exist without `userId == request.auth.uid`, valid `paymentMethod` (`card | online | cod`), valid `paymentStatus` (`paid | pending_cod | pending_demo`), non-negative totals (`total > 0`), and valid `status`. Demo card/online orders must remain `pending_demo` and must never be represented as paid.
3. Once an `Order` reaches `status == 'delivered'`, no client updates are permitted (terminal state lock).
4. A `WhatsAppMessage` document at `/orders/{orderId}/messages/{messageId}` cannot exist unless its parent `/orders/{orderId}` exists and is owned by `request.auth.uid`.
5. All timestamps (`createdAt`, `updatedAt`) must equal `request.time`.

## 2. The Dirty Dozen Payloads (Adversarial Cases)
1. Unauthenticated read on `/users/u1` -> PERMISSION_DENIED.
2. Unverified email user creating `/users/u1` -> PERMISSION_DENIED.
3. Authenticated user A reading user B's `/users/u2` PII -> PERMISSION_DENIED.
4. User A creating `/orders/ORD1` with `userId: 'userB'` (identity spoofing) -> PERMISSION_DENIED.
5. User A creating `/orders/ORD1` with shadow field `isAdminApproved: true` -> PERMISSION_DENIED.
6. User A creating `/orders/ORD1` with `total: -50` -> PERMISSION_DENIED.
7. User A creating `/orders/ORD1` with invalid `phoneE164: 'not-a-phone'` -> PERMISSION_DENIED.
8. User A listing `/orders` without `where('userId', '==', uid)` -> PERMISSION_DENIED.
9. User A updating `/orders/ORD1` after `status == 'delivered'` (terminal lock) -> PERMISSION_DENIED.
10. User A updating immutable `orderId`, `userId`, or `createdAt` on `/orders/ORD1` -> PERMISSION_DENIED.
11. User A creating `/orders/MISSING/messages/M1` for a non-existent order -> PERMISSION_DENIED.
12. User A writing `createdAt` as a client string instead of `request.time` -> PERMISSION_DENIED.
