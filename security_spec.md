# Security Specification — Shareable Photo & Video Booklets

## 1. Data Invariants
- Every booklet document in `/booklets/{bookletId}` has a valid alphanumeric/hyphen/underscore `bookletId` (6–128 chars).
- Only verified signed-in users (`request.auth != null && request.auth.token.email_verified == true`) can create, update, delete, or list their own booklets.
- `ownerId` must match `request.auth.uid` on creation and is immutable on update.
- `createdAt` is immutable and must equal `request.time` on creation; `updatedAt` must equal `request.time` on both creation and update.
- `pages` is bounded between 2 and 24 items, each validated as a strict map (`id`, `layout` in `['image', 'video']`, `title`, optional `imageUrl` / `videoUrl` `<= 1000` chars, rejecting `data:` base64 blobs).
- Single-document `get` by exact `bookletId` is allowed for share-link recipients; `list` queries are strictly locked to `resource.data.ownerId == request.auth.uid`.

## 2. Dirty Dozen Adversarial Payloads
1. Unauthenticated `create` attempt -> `PERMISSION_DENIED`
2. Unverified email (`email_verified: false`) `create` attempt -> `PERMISSION_DENIED`
3. Spoofed `ownerId` (`ownerId != request.auth.uid`) -> `PERMISSION_DENIED`
4. Ghost shadow field (`isFeatured: true`) in `create` or `update` -> `PERMISSION_DENIED`
5. Oversized `bookletId` (200+ chars or invalid characters) -> `PERMISSION_DENIED`
6. Base64 data URL injected into `imageUrl` or `videoUrl` (`data:image/png;base64,...`) -> `PERMISSION_DENIED`
7. Oversized `pages` array (> 24 items) or `< 2` items -> `PERMISSION_DENIED`
8. Mutating immutable `ownerId` or `createdAt` during `update` -> `PERMISSION_DENIED`
9. Client-forged `createdAt` or `updatedAt` timestamp != `request.time` -> `PERMISSION_DENIED`
10. Cross-user `update` or `delete` (`existing().ownerId != request.auth.uid`) -> `PERMISSION_DENIED`
11. Unbounded `list` query without `ownerId == request.auth.uid` filter -> `PERMISSION_DENIED`
12. Invalid `layout` enum value (`'script'`) inside `pages[0]` -> `PERMISSION_DENIED`
