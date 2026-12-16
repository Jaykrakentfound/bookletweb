/**
 * Payload-First Security Rule Verification Spec for `/booklets/{bookletId}`.
 * Covers the Dirty Dozen adversarial payloads from security_spec.md.
 */

export const DIRTY_DOZEN_CASES = [
  { name: 'Unauthenticated create', expected: 'PERMISSION_DENIED' },
  { name: 'Unverified email create', expected: 'PERMISSION_DENIED' },
  { name: 'Spoofed ownerId on create', expected: 'PERMISSION_DENIED' },
  { name: 'Ghost field injection on create/update', expected: 'PERMISSION_DENIED' },
  { name: 'Invalid/oversized bookletId', expected: 'PERMISSION_DENIED' },
  { name: 'Base64 data URL in page media', expected: 'PERMISSION_DENIED' },
  { name: 'Pages count out of bounds (<2 or >24)', expected: 'PERMISSION_DENIED' },
  { name: 'Mutating immutable ownerId/createdAt', expected: 'PERMISSION_DENIED' },
  { name: 'Forged client timestamp != request.time', expected: 'PERMISSION_DENIED' },
  { name: 'Cross-user update or delete', expected: 'PERMISSION_DENIED' },
  { name: 'Unscoped list query scraping', expected: 'PERMISSION_DENIED' },
  { name: 'Invalid layout, hex color, fontSizePx, customFontUrl, or oversized textBody', expected: 'PERMISSION_DENIED' },
] as const;
