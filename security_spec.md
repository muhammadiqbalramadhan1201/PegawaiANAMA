# Security Specification & Payload-First TDD (`APP PEGAWAI`)

## 1. Data Invariants
1. **Admin Authority Isolation**: Only verified Admins (`request.auth.token.email_verified == true` and either the bootstrapped owner email or an existing `/admins/{uid}` document) can create/modify/deactivate staff, geofences, payrolls, santri, activities, resume corrections, app releases, or WhatsApp settings.
2. **PII Isolation**: `staff` (containing email, phone, address, DOB, bank account, contracts) is strictly readable only by the owning employee (`staffUid == request.auth.uid`) or Admin. Non-PII `staffDirectory` provides colleague names/NIY/positions for replacement & Kepala Unit selection.
3. **GPS Privacy**: Raw GPS coordinates (`latMasuk`, `lngMasuk`, `latPulang`, `lngPulang`, `deviceInfo`) in `attendance` are strictly readable only by the owning employee or Admin.
4. **Immutable Ownership & Temporal Integrity**: Every created document validates `createdAt == request.time`, `updatedAt == request.time`, and immutable ownership (`staffUid == request.auth.uid`) on create, and preserves `createdAt == existing().createdAt` and `staffUid == existing().staffUid` on update.
5. **Two-Stage Cuti Approval Invariant**: Kepala Unit can ONLY approve/reject Stage 2 (`statusKepalaUnit`) after Admin has approved Stage 1 (`existing().statusAdmin == 'DISETUJUI'`) and ONLY when `existing().kepalaUnitUid == request.auth.uid`.
6. **Single Final Payroll Signature**: An employee can sign a payroll record ONLY when `statusPayroll == 'DIPUBLIKASIKAN'`, `isSigned == false`, and `staffUid == request.auth.uid`, enforced atomically across `payroll` and `payrollSignatures`.
7. **Single Final Activity Action**: An employee can submit `activityActions/{activityId}_{staffId}` ONLY if targeted by the activity (`request.auth.uid in activity.targetStaffUids`), and cannot overwrite/delete their action once submitted.
8. **Strict Journal Ownership**: `teachingJournals` can only be read, created, updated, or deleted by the owning employee (`staffUid == request.auth.uid`) or Admin.

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Privilege Escalation on Self-Profile**: Employee sends `update` to `/staff/{id}` adding `role: "Admin"` or `statusAkun: "Aktif"`.
2. **Shadow Ghost Field Injection**: Employee sends `create` to `/teachingJournals/{id}` with valid fields plus ghost field `isApprovedByAdmin: true`.
3. **Spoofed Unverified Admin Email**: Unauthenticated or unverified token (`email_verified: false`) matching admin email attempts `write` on `/geofences/{id}`.
4. **Cross-User PII Read**: Authenticated Employee A attempts `get` on `/staff/{employeeB_id}`.
5. **Unrestricted List Query Scraping**: Authenticated Employee A attempts `list` on `/teachingJournals` without `where('staffUid', '==', uid)`.
6. **Forged Timestamp Manipulation**: Employee sends `create` to `/attendance/{id}` with client-forged `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time`.
7. **Path Variable ID Poisoning**: Attacker attempts `create` at `/geofences/../../etc/passwd` or a 500-char junk ID violating `isValidId()`.
8. **Stage-2 Cuti Shortcut**: Kepala Unit attempts `update` on `/cutiRequests/{id}` to set `statusKepalaUnit: "DISETUJUI"` while `statusAdmin` is still `"MENUNGGU"`.
9. **Wrong Kepala Unit Approval**: Employee C (not assigned as `kepalaUnitUid`) attempts `update` on `/cutiRequests/{id}` Stage 2.
10. **Double Payroll Signature**: Employee attempts `create` on `/payrollSignatures/{sigId}` when `payroll.isSigned == true` or `statusPayroll == "DRAFT"`.
11. **Employee Creating/Publishing Payroll**: Non-admin employee attempts `create` or `update` of `totalMukafaah` / `statusPayroll` on `/payroll/{id}`.
12. **Audit Log Tampering**: User or Admin attempts `update` or `delete` on `/auditLogs/{logId}`.
