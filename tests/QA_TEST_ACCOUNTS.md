# Sora & Loom QA fixtures

These are **synthetic test identities only**. They are not real Firebase Authentication accounts and cannot sign in to the live store. Never create these users in production Firebase Auth or grant production admin privileges to them.

Use them only with Firebase Local Emulator Suite / an isolated staging Firebase project.

| Fixture | UID | Email | Intended scenario |
|---|---|---|---|
| Customer A | qa-customer-001 | customer.one@example.test | Verified customer; normal checkout |
| Customer B | qa-customer-002 | customer.two@example.test | Cart, address and order ownership isolation |
| Customer C | qa-customer-003 | customer.three@example.test | Unverified user; should be blocked from protected order sync |
| Admin QA | qa-admin-001 | admin.qa@example.test | Admin UI role/authorization tests only; never grant this role in production |

## Required test cases

1. Customer A can create and read only their own orders.
2. Customer B cannot read or update Customer A's orders.
3. Customer C cannot sync protected Firestore order data until verified.
4. Admin QA can access admin-only views only when the emulator/staging auth claims and server-side allowlist explicitly permit it.
5. Card/online demo checkout remains `pending_demo`; no test fixture can mark a demo payment as paid.
6. COD checkout remains `pending_cod`.
7. WhatsApp test messages use a sandbox/mock provider; never send to real customer numbers.
8. Never use real card numbers, CVVs, passwords, customer data, or live payment credentials in these tests.

## Setup

Create these identities manually in Firebase Authentication Emulator or a separate staging project. Keep the emulator/staging data isolated from production. Do not commit passwords, tokens, service-account keys, or production credentials.
