# Health Update 2.0 — Security Specification

## 1. Data Invariants

1. **Strict Ownership Isolation**: Every personal health document lives under `/users/{userId}/...`. Only an authenticated, email-verified user whose `request.auth.uid == userId` AND whose document `userId == request.auth.uid` can read, list, create, update, or delete records in that subtree.
2. **Immutable Ownership & Timestamps**: `userId` and `createdAt` can never be mutated after creation. `createdAt` must equal `request.time` on creation and `updatedAt` must equal `request.time` on both creation and update.
3. **Strict Schema Enforcement**: Every `create` verifies both `hasAll([...])` and `hasOnly([...])` to block shadow/ghost fields. Every `update` validates the full document via `isValid[Entity](incoming())` and enforces `incoming().diff(existing()).affectedKeys().hasOnly([...])`.
4. **No Raw Medical Files in Firestore**: Raw PDFs/images uploaded to the AI Report Analyzer are processed transiently in memory by the server-side Gemini endpoint and never persisted to Firestore or disk. Only the compact extracted structured summary is optionally saved when the user chooses to save it.
5. **No Oversized Payloads**: Every string field enforces an explicit `.size() <= MAX` bound, and every list field enforces a strict `.size() <= MAX` bound.

## 2. The "Dirty Dozen" Attack Payloads (All Must Be Denied)

1. Unauthenticated read of `/users/alice/profile/main` -> `PERMISSION_DENIED`.
2. Signed-in user `bob` reading `/users/alice/medicalHistory/rec1` -> `PERMISSION_DENIED`.
3. Signed-in user `alice` with `email_verified: false` writing `/users/alice/profile/main` -> `PERMISSION_DENIED`.
4. User `alice` creating `/users/alice/medicalHistory/rec1` with spoofed `userId: "bob"` -> `PERMISSION_DENIED`.
5. User `alice` creating a profile with a shadow field `{ ..., role: "admin" }` -> `PERMISSION_DENIED`.
6. User `alice` injecting a 1.5KB junk document ID `/users/alice/appointments/<1500 chars>` -> `PERMISSION_DENIED`.
7. User `alice` updating `createdAt` or `userId` on an existing `SleepRecord` -> `PERMISSION_DENIED`.
8. User `alice` submitting a 10,000-char string into `notes` on a `MoodRecord` -> `PERMISSION_DENIED`.
9. User `alice` setting `stressLevel: 99` on a `MoodRecord` -> `PERMISSION_DENIED`.
10. User `alice` saving a `MedicalReportRecord` with 200 items in `results` (exceeds max 60) -> `PERMISSION_DENIED`.
11. User `alice` setting `status: "hacked"` on an `AppointmentRecord` -> `PERMISSION_DENIED`.
12. User `bob` listing `/users/alice/medications` -> `PERMISSION_DENIED`.
