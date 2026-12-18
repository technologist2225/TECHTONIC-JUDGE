# TECH TONIC Judge — Firestore Security Specification (Phase 0 TDD)

## 1. Core Data Invariants
1. **PII Isolation**: `users/{userId}` contains `email` and `role`. Only the account owner (`request.auth.uid == userId`), teachers (read-only for roster), or admins may read it; non-admins can NEVER self-assign or escalate `role` beyond `"member"`.
2. **Public Profile Separation**: `publicProfiles/{userId}` contains zero PII (no email/phone) and is readable for global rankings. Users may only update their own `displayName`, `handle`, and stats fields — never `role` or `uid`.
3. **Problem Governance**: Only verified `teacher` or `admin` roles may create, update, or delete `problems/{problemId}`. Unpublished problems (`isPublished == false`) are hidden from regular members.
4. **Contest Integrity**: Only verified `teacher` or `admin` roles may create, update, or delete `contests/{contestId}`. A participant record `/contests/{contestId}/participants/{participantId}` can only be created when `participantId == request.auth.uid` and the parent contest exists and is published.
5. **Submission & Source Code Privacy**: `submissions/{submissionId}` stores non-PII verdict metadata (visible for contest standings/history), while `/submissions/{submissionId}/source/code` is readable ONLY by the submission owner or `teacher`/`admin`. Submissions are immutable once finalized (except deletion/correction by `admin`).
6. **Temporal & ID Integrity**: All document IDs must satisfy `^[a-zA-Z0-9_\-]+$` (<= 128 chars). All `createdAt`/`updatedAt`/`joinedAt` timestamps must equal `request.time`.

## 2. The "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Privilege Escalation on Signup**: Member creates `/users/{uid}` with `role: "admin"`.
2. **Role Self-Promotion on Update**: Member updates `/users/{uid}` changing `role` from `"member"` to `"teacher"`.
3. **PII Scraping**: Member reads `/users/{otherUid}` belonging to another student.
4. **Shadow Field Injection**: Member updates `/publicProfiles/{uid}` with extra ghost field `isVerifiedAdmin: true`.
5. **Email Spoofing Without Verification**: Unverified token (`email_verified: false`) matching admin email attempts to create a problem.
6. **Unauthorized Problem Creation**: Regular `member` tries to write `/problems/hacked-prob`.
7. **Unpublished Problem Read**: Regular `member` tries to read a draft problem where `isPublished == false`.
8. **Source Code Theft**: Member A attempts to read `/submissions/{subOfB}/source/code`.
9. **Identity Spoofing on Submission**: Member A creates `/submissions/fake1` with `userId: memberB_uid`.
10. **Orphan Contest Registration**: Member creates `/contests/nonexistent-contest/participants/{uid}`.
11. **Backdated Timestamp Attack**: Member submits `/submissions/sub1` with client-forged `createdAt` instead of `request.time`.
12. **Resource Poisoning / Invalid ID**: Attacker writes `/submissions/../../evil` or injects a 100KB `displayName`.
