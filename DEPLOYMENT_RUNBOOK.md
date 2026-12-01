# WMS PUSAT — Production Deployment & Operations Runbook

## 1. Pre-Deployment Checklist
1. **Verify TypeScript & Production Build**:
   ```bash
   npm run lint
   npm run build
   ```
2. **Audit & Lint Firestore Security Rules**:
   ```bash
   npx eslint firestore.rules
   ```
3. **Verify Adversarial Cases (`security_spec.md` & `firestore.rules.test.ts`)**:
   - Ensure unverified emails, self-privilege escalation, shadow fields, negative stock writes, and audit log/ledger mutations remain rejected (`PERMISSION_DENIED`).

## 2. Firebase Deployment (Rules & Composite Indexes)
1. Ensure Firebase CLI is authenticated against the target project (`firebase-applet-config.json`):
   ```bash
   firebase deploy --only firestore:rules
   firebase deploy --only firestore:indexes
   ```
2. Confirm `firestore.indexes.json` composite indexes show **Enabled** in the Firebase Console before high-volume branch onboarding.

## 3. Containerized Production Deployment (Docker & Log Monitoring)
Setelah `git clone`, jalankan aplikasi langsung menggunakan Docker Compose:
```bash
git clone <REPO_URL>
cd <REPO_DIR>
docker compose up -d --build
```
Atau tanpa Docker Compose:
```bash
docker build -t wms-pusat:latest .
docker run -d --name wms-pusat -p 3000:3000 --restart unless-stopped wms-pusat:latest
```

### Monitoring Logs via `docker logs`
Seluruh startup banner, access log HTTP, dan error log Nginx dikirim langsung ke `stdout`/`stderr` (dengan rotasi `json-file` maks 10MB x 5 file, dan `/healthz` dikecualikan agar log tetap bersih):
```bash
# Live streaming logs
docker logs -f wms-pusat

# 100 baris log terakhir + follow
docker logs --tail 100 -f wms-pusat

# Cek status health container
docker ps
curl -s http://localhost:3000/healthz
```

Notes:
- `sw.js` is served with `Cache-Control: no-cache, no-store, must-revalidate` so field devices immediately pick up new PWA releases.
- Static assets under `/assets/` use `immutable` 1-year caching.
- Jika menjalankan Docker di domain/IP server baru, pastikan domain/hostname tersebut ditambahkan di **Firebase Console -> Authentication -> Settings -> Authorized domains** agar login Google OAuth berjalan.

## 4. Backup & Disaster Recovery Procedure
1. **Scheduled Snapshot Export**:
   - Log in as **Super Administrator** -> open **System Settings** -> **Backup & Restore Nasional**.
   - Click **Unduh Snapshot JSON Nasional** to export master catalogs, balances, fixed assets, maintenance logs, requests, DOs, shipments, receipts, and notifications.
   - Store the exported JSON snapshot in encrypted enterprise object storage (e.g., Cloud Storage with versioning & 90-day retention).
2. **Master Data Recovery**:
   - In **System Settings** -> upload the verified `.json` snapshot to run schema dry-run validation.
   - Click **Pulihkan Master Organisasi & SKU** to safely upsert regions, branches, departments, warehouses, rack locations, categories, and SKU master records without overwriting append-only transaction ledgers.

## 5. Incident Response & Rollback
- **Permission Denial Spike**: Check `ErrorBoundary` `FirestoreErrorInfo` context (`operationType`, `path`, `authInfo`), inspect recent rules diffs, and redeploy last verified `firestore.rules`.
- **Offline Queue Backlog**: Direct branch staff to **System Settings -> Antrean Transaksi Lapangan Offline** and click **Sinkronkan Antrean** once connectivity stabilizes; failed rows retain exact ledger rejection reasons for manual correction.
