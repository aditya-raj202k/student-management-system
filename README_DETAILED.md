# Student Management System

A complete, responsive full-stack student records application built around the **original, untouched C++ program** in this folder. It provides a public website, a privacy-safe student directory, secure teacher/admin dashboards, a Supabase PostgreSQL schema, and an Express API.

---

## 1. What is included

| Area | Details |
| --- | --- |
| Public website | Home, About, Features, Student Directory, Contact, Login |
| Public directory | Shows **only** student name and roll number |
| Teacher dashboard | Overview, students added by the teacher, add/search/edit/delete, photo/PDF upload, profile, teacher code, logout |
| Admin dashboard | Full student/teacher CRUD, permissions, teacher codes, activation, statistics, messages, settings, photo/PDF upload |
| Photo/PDF upload | Teachers/admins upload a JPG, PNG, WebP, GIF or PDF per student; the detail view previews it on the right |
| Authentication | Password login + signed httpOnly session; teacher login additionally requires a teacher code |
| Database | Supabase/PostgreSQL schema with RLS; local SQLite demo mode when credentials are absent |
| C++ integration | Compiled bridge reuses the original `student.cpp` validators on every student write |
| Testing | API, frontend, C++ CLI/bridge and end-to-end integration tests |

---

## 2. Original C++ code is preserved

The original files were not modified:

- `student.cpp` — console application with add, display, search, modify and delete; email/roll/contact validation; `|||` file storage in `studentRecord.txt`.
- `studenta.cpp` — earlier in-memory version.
- `studentRecord.txt` — original sample records.

A byte-identical backup is in `backup/original-cpp/`. The tests verify the SHA-256 hashes.

`cpp/student_validator.cpp` includes `../student.cpp` unchanged, renaming only its `main` function so the original validators (`isValidEmail`, `isValidRollNo`, `isValidContactNo`) can be called by Node.js. Marks range checking is added by the bridge using the configured min/max. The backend **fails to start** if the bridge binary is missing — it never silently substitutes JavaScript validation.

Protocol (stdin/stdout, one command per line):

```text
ping
version
email student@example.com
roll ABC123
contact 9876543210
mark 85.5 0 1000
```

---

## 3. Quick start (demo mode — no Supabase credentials needed)

Requirements: Node.js ≥ 22.5 (uses built-in `node:sqlite`), npm, and a C++17 compiler (`clang++` or `g++`).

```bash
cd "project/student management system"
npm install
npm run cpp:build
npm run db:init
npm start
```

Open <http://localhost:4000>.

### Demo accounts

| Role | Email | Password | Teacher code |
| --- | --- | --- | --- |
| Admin | `admin@demo.local` | `Admin@12345` | — |
| Teacher | `teacher@demo.local` | `Teacher@123` | `TCH-DEMO-2026` |

The demo database (`data/demo.db`) is seeded from the original `studentRecord.txt`. The original file contains a duplicate roll number; the first occurrence is imported so the database can enforce uniqueness.

### Student photo / PDF upload

The old **Profile photo URL** field has been replaced by a file input in both dashboards. Teachers and admins can attach a JPG, PNG, WebP, GIF or PDF (max **2 MB**) while adding or editing a student. The file is stored inside the application database (`student_uploads`), never in a public folder. Opening **View** on a student shows the current image or PDF in a right-hand preview panel. Uploads are private: only the teacher who added the student, an admin, or a teacher explicitly granted `viewAnyStudent` can load the file. Choosing a new file replaces the old one; deleting the student removes the upload.

Demo mode is for local development only. Set a real `SESSION_SECRET` before exposing the app.

---

## 4. Scripts

| Script | Purpose |
| --- | --- |
| `npm start` | Start the Express server (frontend + API) |
| `npm run dev` | Start with file watching |
| `npm run setup` | Install, build C++ bridge and initialise demo DB |
| `npm run cpp:build` | Compile `cpp/build/student_validator` |
| `npm run cpp:original` | Compile the original console program for manual testing |
| `npm run db:init` | Create/seed the local demo database |
| `npm test` | Build the bridge and run all test suites |
| `npm run test:api` | API tests |
| `npm run test:frontend` | Frontend structure, links and asset tests |
| `npm run test:cpp` | C++ bridge + original CLI regression tests |
| `npm run test:integration` | HTTP → API → C++ → database → public directory test |

---

## 5. Supabase / PostgreSQL setup

1. Create a Supabase project.
2. Run `supabase/schema.sql` in the SQL Editor. If you already had the schema installed, re-run it — it adds the `student_uploads` table, trigger, RLS policies and grants without changing existing student data.
3. Run `supabase/seed.sql`.
4. In **Authentication → Users**, create the administrator account (email + password).
5. Run this in the SQL Editor:

   ```sql
   select public.bootstrap_admin('admin@your-domain.com');
   ```

6. Create `.env` from `.env.example` and set:

   ```dotenv
   DB_MODE=supabase
   SUPABASE_URL=https://<project>.supabase.co
   SUPABASE_ANON_KEY=<anon key>
   SUPABASE_SERVICE_ROLE_KEY=<service role key>
   SESSION_SECRET=<long random secret>
   APP_URL=https://your-backend.example
   NODE_ENV=production
   ```

7. Run `npm run cpp:build` and `npm start`.

Teacher accounts are then created from the Admin Dashboard. The backend creates the Supabase Auth user, stores a hashed + encrypted teacher code, and returns the code once for secure sharing.

> The service-role key is used **only on the server**. It must never appear in frontend files, browser bundles, logs or commits.

### Database objects

- `profiles` — role, name, email, active state, permissions, teacher-code hash/encryption, timestamps.
- `students` — all academic/contact fields, unique roll number, created-by tracking, timestamps.
- `student_uploads` — one private image/PDF per student, with MIME type, size, uploader and timestamps.
- `settings` — institution name, contact email, mark range, page size.
- `contact_messages` — public contact form submissions.
- `public_students` — view exposing only `name` and `roll_number`.
- RLS policies: teachers see/manage their own students; admins see/manage all; public writes only to contact messages; settings readable by all. Finer permission flags are enforced again in the API.

---

## 6. Environment variables

See `.env.example`. Important values:

| Variable | Meaning |
| --- | --- |
| `DB_MODE` | `demo` (local SQLite) or `supabase` |
| `PORT` | Server port, default `4000` |
| `APP_URL` | Public URL used in logs/cookies |
| `SESSION_SECRET` | Signs sessions and encrypts teacher codes — keep secret |
| `DEMO_DB_PATH` | Local SQLite file path |
| `CPP_BRIDGE_PATH` | Compiled C++ validator executable |
| `MARK_MIN` / `MARK_MAX` | Default configured mark range |
| `PAGE_SIZE` | Default dashboard page size |
| `SUPABASE_*` | Required only in Supabase mode |

---

## 7. API overview

| Method | Endpoint | Access | Purpose |
| --- | --- | --- | --- |
| GET | `/api/public/students` | Public | Name + roll number only |
| GET | `/api/public/config` | Public | Safe public settings |
| POST | `/api/public/contact` | Public | Store a contact message |
| POST | `/api/auth/login` | Public | Email/password (+ teacher code) |
| GET | `/api/auth/me` | Authenticated | Current profile |
| POST | `/api/auth/logout` | Public | Clear session |
| GET/POST | `/api/students` | Teacher/Admin | List/create students (POST accepts `multipart/form-data` with an optional `photo_file`) |
| GET/PUT/DELETE | `/api/students/:id` | Teacher/Admin | Details/update/delete with ownership checks (PUT accepts an optional `photo_file`) |
| GET | `/api/students/:id/upload/info` | Teacher/Admin | Upload metadata for the detail view |
| GET | `/api/students/:id/upload` | Teacher/Admin | Stream the private image/PDF with `no-store` headers |
| POST/DELETE | `/api/students/:id/upload` | Teacher/Admin | Upload/replace or remove the image/PDF |
| GET | `/api/students/stats` | Teacher/Admin | Scoped statistics |
| GET | `/api/students/options` | Teacher/Admin | Filter options |
| GET/POST | `/api/teachers` | Admin | Teacher list/create |
| PUT/DELETE | `/api/teachers/:id` | Admin | Teacher update/delete |
| POST | `/api/teachers/:id/code/reset` | Admin | Reset teacher code |
| GET | `/api/teachers/:id/code` | Admin | Reveal teacher code |
| POST | `/api/teachers/:id/activate\|deactivate` | Admin | Account control |
| GET/PUT | `/api/admin/settings` | Admin | System settings |
| GET | `/api/admin/stats` | Admin | System statistics |
| GET/POST/DELETE | `/api/admin/messages` | Admin | Contact inbox |

All errors use a consistent shape: `{ "ok": false, "error": { "code", "message", "details? } }`.

---

## 8. Security notes

- Passwords are never stored in plain text. Demo mode uses salted `scrypt`; production uses Supabase Auth.
- Teacher code is **not** a standalone credential — password and code are both required.
- Codes are stored hashed for verification and AES-GCM encrypted for authorised display.
- Sessions are HMAC-signed, httpOnly, SameSite=Lax and Secure in production.
- Roles/permissions are re-read from the database on every request; the frontend role is never trusted.
- Login, contact and code-reset endpoints are rate limited.
- SQL injection is prevented through parameterised queries / Supabase query builders; sort columns are allow-listed.
- Public directory uses an explicit field allow-list.
- Uploads are parsed in memory, limited to 2 MB, and accepted only when magic bytes match JPG/PNG/WebP/GIF/PDF; SVG, HTML and script-bearing types are rejected. Filenames are sanitised and downloads are private, `no-store`, `nosniff` and ownership-checked.
- Basic security headers and CSP are set by the server.

---

## 9. Testing

```bash
npm test
```

Latest run: **34 tests passed, 0 failed**.

- **API tests** — public privacy, login failures, teacher-code requirement, CRUD, duplicates, validation, search/filter/sort/pagination, teacher ownership, private photo/PDF upload (type, size, privacy, ownership and create-with-file flows), admin teacher management, code reset, activation, settings, messages, rate limiting.
- **Frontend tests** — every page/asset over HTTP, all navigation links, directory privacy, dashboard sections/links, file-upload fields and right-side preview markup, teacher-only code element guard, labels, no inline handlers/secrets, responsive CSS states, 404 behaviour.
- **C++ tests** — original source hash preservation, bridge reuse of original functions, validator matrix, original program compilation and its add/search/modify/delete/file flows.
- **Integration test** — a logging wrapper around the real C++ binary proves the backend actually invokes it, then verifies database persistence and public-directory privacy.

Browser automation is not bundled. Chrome can be used manually at <http://localhost:4000>.

---

## 10. Deployment

### Live deployment (demo mode)

The application is deployed on Render at:

**https://student-management-system-02g0.onrender.com**

- Render service ID: `srv-dc6h0h7f3r2c73a2ou90`
- Runtime: free Node plan; build compiles the C++ bridge, start seeds the demo SQLite database.
- Mode: `demo` (seeded sample records). Student records **and photo/PDF uploads** live in the local SQLite database, so both can reset on redeploy because the free plan has no persistent disk. Use Supabase mode for durable uploads.
- Auto-deploy is enabled from `main` on GitHub.
- `.github/workflows/keepalive.yml` pings `/api/health` every 10 minutes via GitHub Actions so the free service stays awake (verified successful on first run).
- A separate daily uptime check runs at 09:00 Asia/Kolkata for 30 days and reports failures.

> Render's free plan puts services to sleep after inactivity. The first request after a quiet period can take up to about a minute; subsequent requests are fast.

### Recommended: Render (frontend + API together)

`render.yaml` defines the free Node service above. `Dockerfile` is included for hosts that support Docker builds (Render's Docker runtime requires payment info, so the free deployment uses the Node runtime instead). Set secrets in the hosting dashboard, never in the repository.

### Optional: Vercel for static frontend

Copy `vercel.json.example` to `vercel.json`, replace `YOUR_BACKEND.onrender.com` with the real Render hostname, and deploy the `public` directory as the static root. The rewrite sends `/api/*` to the backend so the relative frontend `fetch` calls keep working.

Vercel alone cannot run the Express API or compile the C++ bridge; use it only with a backend proxy.

---

## 11. Deployment files

- `.gitignore` — excludes `.env`, dependencies, local databases and build artefacts.
- `.env.example` — complete environment template.
- `Dockerfile` / `render.yaml` — deployment options.
- `vercel.json.example` — optional static frontend proxy.
- `PHASE_PROGRESS.md` — implementation status.

The repository was pushed to https://github.com/aditya-raj202k/student-management-system. No Supabase credentials were used in the live deployment.
