# Security Specification — THE BAKE BOX Firestore Rules

## 1. Data Invariants
1. **Public Read, Verified Baker Admin Write**: Anyone may browse `products`, `settings/store`, and `settings/customStudio`. Only an authenticated non-anonymous user whose verified email (`email_verified == true`) matches `thebakebox08@gmail.com` may create, update, or delete menu products or update store/studio configuration.
2. **Strict Schema Enforcement**: Every document must match the exact field names, types, array bounds, and string `maxLength` / regex patterns declared in `firebase-blueprint.json`.
3. **Immutable Creation Timestamp & Server Time Integrity**: `createdAt` on products must equal `request.time` at creation and never mutate on update; `updatedAt` must always equal `request.time`.
4. **No Order PII Collection**: No `orders` collection exists; default-deny catch-all blocks any undeclared path.

## 2. Adversarial "Dirty Dozen" Payloads (All Must Fail with PERMISSION_DENIED)
1. **Unauthenticated Product Create**: Anonymous or unauthenticated caller attempts `create` on `/products/p1`.
2. **Anonymous Auth Escalation**: Caller signs in anonymously (`sign_in_provider == 'anonymous'`) and attempts `update` on `/settings/store`.
3. **Email Spoofing (`email_verified: false`)**: Caller has `email == 'thebakebox08@gmail.com'` with `email_verified == false` attempting `create` on `/products/p1`.
4. **Non-Admin Verified User**: Verified user `attacker@example.com` attempting `delete` on `/products/p1`.
5. **Shadow / Ghost Field Injection**: Admin sends valid product payload plus extra field `isAdminBypass: true` on `create` or `update`.
6. **Value Poisoning (`basePrice: "free"`)**: Admin updates `basePrice` with a string instead of a non-negative number.
7. **ID Poisoning**: Admin targets `/products/a... (200 chars)` or `/products/bad$id` violating `^[a-zA-Z0-9_-]+$`.
8. **Temporal Forgery**: Admin submits client timestamp `createdAt: 1999-01-01` instead of `serverTimestamp()`.
9. **Immutable Timestamp Mutation**: Admin alters `createdAt` during `update` on `/products/p1`.
10. **Denial-of-Wallet Oversized String**: Admin sends `description` > 2000 chars or `image` > 900000 chars.
11. **Non-Numeric WhatsApp Injection**: Admin updates `settings/store.whatsappNumber` to `"+91-abc"`.
12. **Unlisted Collection Write**: Caller attempts write to `/orders/order1` or `/admins/fake` (caught by default-deny).
