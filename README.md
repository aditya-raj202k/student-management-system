# Student Management System

A simple website to manage student records.

The old C++ program is **not changed**. It is kept safe in `backup/original-cpp/`. The website uses the original C++ validation code through a small compiled bridge.

- **Live website:** https://student-management-system-02g0.onrender.com
- **GitHub code:** https://github.com/aditya-raj202k/student-management-system
- **Full technical details:** [README_DETAILED.md](README_DETAILED.md)

---

## 1. Login details

Open: https://student-management-system-02g0.onrender.com/login.html

| Login | Email | Password | Extra code |
| --- | --- | --- | --- |
| Admin | `admin@demo.local` | `Admin@12345` | No |
| Teacher | `teacher@demo.local` | `Teacher@123` | `TCH-DEMO-2026` |

Teacher login needs **password + teacher code**. Teacher code alone does not work.

---

## 2. What you can do

### Public pages
Anyone can open these pages:

- Home
- About
- Features
- Student Directory
- Contact
- Login

The public Student Directory shows **only**:

- Student Name
- Roll Number

No email, phone, marks, address or photo is shown publicly.

### Admin can do
- Add, edit, delete students
- Add, edit, delete teachers
- See all teachers
- See all students
- Reset teacher codes
- Read contact messages
- Change settings

### Teacher can do
- Add, edit, delete **own** students
- See **own** students only
- Upload photo/PDF for own students
- See own profile and own teacher code

If admin gives extra permission, a teacher can view more students. But teachers can never open the teacher management list.

---

## 3. Where to add a teacher

Only **admin** can add a teacher.

1. Login as admin.
2. Open: https://student-management-system-02g0.onrender.com/dashboard/admin.html#teachers
3. Click **Add teacher**.
4. Fill:
   - Full name
   - Email
   - Password
   - Permissions if needed
5. Click **Create teacher**.
6. The system makes a teacher code like `TCH-AB3D-K7P9`.

Give the email, password and teacher code to the teacher privately.

### Email format

Use any normal email, for example:

- `teacher1@gmail.com`
- `aditya.teacher@school.edu`

Format is: `name@domain.extension`

It must have `@` and a dot after it, like `.com`, `.in`, `.edu` or `.org`.

---

## 4. Where teacher details are shown

### Admin view
Admin sees all teachers here:

https://student-management-system-02g0.onrender.com/dashboard/admin.html#teachers

It shows name, email, status, permissions and code hint. Full code is shown only when admin clicks **Reveal code**.

### Teacher view
A teacher sees only own details here:

- Profile: https://student-management-system-02g0.onrender.com/dashboard/teacher.html#profile
- Teacher code: https://student-management-system-02g0.onrender.com/dashboard/teacher.html#my-code

---

## 5. Add a student and upload photo/PDF

1. Login as admin or teacher.
2. Open **Add Student** in the dashboard.
3. Fill the form.
4. In **Photo / PDF upload**, choose a file:
   - JPG
   - PNG
   - WebP
   - GIF
   - PDF
   - Max size: **2 MB**
5. Click **Save student**.
6. Click **View** in the student list.
7. The photo or PDF opens on the **right side** of the student details.

Uploads are private. Public visitors cannot open them.

---

## 6. Run on your computer

You need Node.js 22+ and a C++ compiler.

```bash
cd "project/student management system"
npm install
npm run cpp:build
npm run db:init
npm start
```

Open: http://localhost:4000

Local demo data is stored in `data/demo.db`.

---

## 7. Tests

Run:

```bash
npm test
```

Latest result: **34 tests passed, 0 failed**.

Tests check:

- Login and permissions
- Student add/edit/delete
- Photo/PDF upload
- Privacy rules
- Original C++ files are unchanged
- Website pages and assets
- Full flow from browser request to database

---

## 8. Supabase (optional)

The live site currently uses demo mode. For permanent data, use Supabase.

Steps:

1. Create a Supabase project.
2. Run `supabase/schema.sql` in SQL Editor.
3. Run `supabase/seed.sql`.
4. Copy `.env.example` to `.env`.
5. Add your Supabase URL and keys in `.env`.
6. Set `DB_MODE=supabase`.
7. Start the app again.

If you already used the old schema, run `supabase/schema.sql` again. It adds the new upload table without deleting student data.

Never put Supabase keys in frontend files or Git.

---

## 9. Hosting

The site is hosted on Render (free Node plan).

- Build compiles the C++ bridge.
- Start command seeds the demo database.
- GitHub Actions pings the site every 10 minutes to keep it awake.
- A daily health check runs for 30 days at 09:00 India time.
- Demo records and uploads can reset when Render redeploys. Use Supabase for permanent data.

GitHub auto-deploy did not trigger reliably, so a manual Render deploy was used for recent updates.

---

## 10. If the page looks stuck

Open this fresh link:

https://student-management-system-02g0.onrender.com/dashboard/admin.html?v=2

On Mac, you can also press **⌘ + Shift + R** in the browser to hard refresh.

---

## 11. Simple file map

| File / folder | What it is |
| --- | --- |
| `public/` | Website pages, CSS and JavaScript |
| `public/dashboard/` | Admin and teacher dashboards |
| `server/` | Express API and security rules |
| `server/db/` | SQLite demo and Supabase database code |
| `cpp/` | C++ validator bridge and compile scripts |
| `backup/original-cpp/` | Untouched copy of original C++ files |
| `supabase/` | Database schema and seed SQL |
| `tests/` | All test files |
| `.env.example` | Example environment variables |
| `render.yaml` | Render hosting setup |
| `README_DETAILED.md` | Full technical README |

---

**Summary:** original C++ is safe, the website works on laptop and phone, public directory is private by design, teacher uploads are private, and admin controls everything.
