# University Students Class – Timetable

The Sunday timetable (9:30–10:30 AM) for the **University Students Class** at **TAG SCT (CAMPUS MINISTRY)**:
for each Sunday, who serves, the theme, scripture, moderator and status.

- **Website:** <https://kcham193.github.io/tag-sct-timetable/>
- **Anyone** can view the timetable and download it as PDF, Excel or CSV.
- **Leaders** log in on the **Admin** page to change anything. Every change is recorded (who, when, what),
  so the timetable can be exported **as it was** at any earlier date and time.

---

## How it works (in one minute)

```
  Phone / computer  ──►  Website pages (GitHub Pages, free)  ──►  Supabase (free)
                         index / admin / reset-password            • the timetable (database)
                                                                   • leaders' logins
                                                                   • security rules
```

- The **pages** live on GitHub. Every time a file changes on GitHub, the website rebuilds itself
  automatically (about 2 minutes).
- The **data and logins** live in Supabase. Security rules inside Supabase make sure visitors can only
  *read*, and only leaders on the **editors list** can *change* things.

---

## One-time setup (about 30 minutes)

You need: a Google account or email address to sign up for Supabase, and access to the GitHub
repository <https://github.com/kcham193/tag-sct-timetable>.

### Step 1 – Create the Supabase project

1. Go to <https://supabase.com>, click **Start your project** and sign up (free).
2. Click **New project**.
   - **Name:** `tag-sct-timetable` (any name is fine)
   - **Database password:** click *Generate*, then save it somewhere safe (you will rarely need it).
   - **Region:** pick the one closest to you (for East Africa, a European region is usually fastest).
   - If you see an option **Enable Data API**, leave it **ticked**.
3. Click **Create new project** and wait 1–2 minutes until it is ready.

### Step 2 – Create the database

1. In the left menu click **SQL Editor** → **New query**.
2. Open the file [`supabase/schema.sql`](supabase/schema.sql) from this repository, copy **everything**,
   and paste it into the editor.
3. Click **Run**. If Supabase warns about a *"destructive operation"*, click **Run this query**: the
   file only removes old copies of its own rules before re-creating them.
   You should then see *"Success. No rows returned"*.
4. Check it worked: left menu → **Table Editor** → `sessions`. You should see 58 Sundays, from
   22 Nov 2026 (Mafyisi, *Spiritual Leadership in Campus*, Done) to 26 Dec 2027.

> Running the file again later is safe: it never deletes or duplicates anything.

### Step 3 – Turn off public sign-ups

Only leaders you create should be able to log in.

1. Left menu → **Authentication** → **Sign In / Providers** (on some versions: *Providers* or *Settings*).
2. Switch **off** "**Allow new users to sign up**". Click **Save**.
3. Make sure the **Email** provider is still **enabled** (that is how leaders log in).

### Step 4 – Tell Supabase the website's address

This makes the "Forgot password" email link open the right page.

1. Left menu → **Authentication** → **URL Configuration**.
2. **Site URL:** `https://kcham193.github.io/tag-sct-timetable/`
3. Under **Redirect URLs**, click **Add URL** and add both of these:
   - `https://kcham193.github.io/tag-sct-timetable/**`
   - `http://localhost:4200/**` (for testing on your own computer)
4. Click **Save**.

### Step 5 – Create the leaders' logins and the editors list

For **each** leader:

1. Left menu → **Authentication** → **Users** → **Add user** → **Create new user**.
2. Enter their email and a temporary password, tick **Auto Confirm User**, click **Create user**.
   Give them the password privately; they can change it with "Forgot password" later.

Then put all of them on the **editors list** (only these emails can make changes):

1. **SQL Editor** → **New query**, paste this, change the names and emails, and click **Run**:

   ```sql
   insert into public.editors (email, name) values
     ('first.leader@example.com',  'First Leader'),
     ('second.leader@example.com', 'Second Leader')
   on conflict (email) do nothing;
   ```

   (Or: **Table Editor** → `editors` → **Insert row**.) Upper/lower case in emails does not matter.

> Someone who can log in but is **not** on the editors list will see a message that they can view
> but not edit.

> The real emails are deliberately **not** stored in this GitHub repository, because the repository
> is public.

### Step 6 – Make password-reset emails reliable (recommended)

Supabase's built-in email sender is only meant for testing: it sends just a few emails per hour,
and may only deliver to members of your Supabase team. So "Forgot password" emails may not arrive.

- **Quick workaround (no email needed):** an administrator can set a new password for anyone.
  In the **SQL Editor**, run this (change the password and the email), then give the person the new
  password privately:

  ```sql
  update auth.users
  set encrypted_password = extensions.crypt('New-Password-123', extensions.gen_salt('bf'))
  where email = 'leader@example.com';
  ```
- **Proper fix (free):** connect a free email service. Create a free account with an email provider
  that offers SMTP (for example Brevo or Resend), then in Supabase go to **Authentication** →
  **Emails** → **SMTP Settings**, turn on **Enable custom SMTP**, and copy in the host, port, username
  and password that the provider gives you.

### Step 7 – Connect the website to Supabase

1. In Supabase, click the **Connect** button at the top of the dashboard (or go to
   **Project Settings** → **Data API** / **API Keys**). Copy:
   - the **Project URL** (looks like `https://abcdxyz.supabase.co`)
   - the **anon public** key (long text starting `eyJ...`) **or** the **publishable** key
     (starting `sb_publishable_...`). Either works.
2. On GitHub, open [`js/config.js`](js/config.js) and click the **pencil icon** (Edit).
3. Replace the two placeholder lines:

   ```js
   supabaseUrl: "https://abcdxyz.supabase.co",
   supabaseAnonKey: "eyJhbGciOi...your key...",
   ```

4. Click **Commit changes…** → **Commit changes**. The website rebuilds by itself in about 2 minutes.

> **Is it safe to publish this key?** Yes. The anon/publishable key is designed to be public: anyone
> who opens the website can see it anyway. The security rules in `schema.sql` protect the data.
> **Never** put the `service_role` key or a `secret` key (`sb_secret_...`) in this file or anywhere
> on the website: those keys bypass every security rule.

### Step 8 – GitHub Pages (already switched on)

The repository is already set up to publish with **GitHub Actions**. To check:
repository → **Settings** → **Pages** → **Source** should say **GitHub Actions**.

After every change, open the repository's **Actions** tab: a green tick ✅ next to
"Publish website" means the new version is live. A red ✗ means the build failed. Click it to see why.

### Step 9 – Test everything

Open <https://kcham193.github.io/tag-sct-timetable/> (on your phone too) and check:

- [ ] The timetable opens on **All** Sundays. The next Sunday has a green **Next** (or **Today**) label.
- [ ] Filters work: **All / Future / Past** (each button shows how many Sundays it has), the month list, and search.
- [ ] **PDF**, **Excel** and **CSV** download exactly the Sundays shown, with names like
      `timetable_future_2026-11-29_0845.pdf` (the middle word is `all`, `future` or `past`).
- [ ] **Admin** → log in as a leader → you see the editing tools and an **Editor** badge.
- [ ] Change a status from the dropdown; edit a session; add one; delete one (with confirmation).
- [ ] Reload the page: you are still logged in.
- [ ] **Generate Sundays**: choose a range, add the missing Sundays.
- [ ] **History** shows your changes. Export the timetable "as it was" an hour ago.
- [ ] **Log out**, then try **Forgot password?** (see Step 6 if no email arrives).
- [ ] Log in as a user who is *not* on the editors list: you see "You can view, but not edit".

---

## Everyday use

| I want to… | Do this |
|---|---|
| Put a speaker/theme on a Sunday | **Admin** → tap the Sunday (or ✏️) → fill in → **Save** |
| Mark a session Confirmed / Done / Cancelled | **Admin** → change the **Status** dropdown in the list (saves instantly) |
| Add a special session (not a Sunday) | **Admin** → **Add session** → pick the date (a note says it isn't a Sunday; that's allowed) |
| Add next year's Sundays | **Admin** → **Generate Sundays** → choose the range → **Add … missing Sundays** |
| See who changed what | **Admin** → **History** |
| Get the timetable as it was last week | **Admin** → **History** → pick the date & time → PDF / Excel / CSV |
| Share the timetable | Home page → choose **All**, **Future** or **Past** (and a month or search if you like) → **PDF** (or Excel / CSV). Only the Sundays shown are downloaded |

Notes typed in the **Notes** box are only shown to editors (in the edit form and in "as it was" exports).

---

## Common changes

**Add or remove an editor:** create their login (Step 5), then in the SQL Editor run
`insert into public.editors (email, name) values ('new@example.com', 'Name');`
To remove: `delete from public.editors where email = 'old@example.com';`
(To stop them logging in at all, also delete the user under **Authentication → Users**.)

**Change the church name, class name or meeting time:** edit `js/config.js`
(`churchName`, `className`, `meetingTime`, `defaultStartTime`, `defaultEndTime`).
The short title in the menu bar ("TAG SCT Timetable") is `title:` in `_quarto.yml`.

**Change the colours:** edit `$primary` in `css/theme.scss` (any colour code, e.g. `#6a1b9a`).
The banner, buttons, date boxes and the PDF export's heading row and stripes follow the same colour automatically.
The page uses plain Bootstrap 5 (the `default` theme in `_quarto.yml`) with the free "Inter" font from Google Fonts;
if the font cannot load, the device's own font is used.

**Show the timetable to logged-in users only:** in `supabase/schema.sql`, find the block
`WHO CAN SEE THE TIMETABLE?`, change `to anon, authenticated` into `to authenticated`, then run the
whole file again in the SQL Editor. (To undo, change it back and run it again.)

**Rename the repository or move it to another GitHub account:** update `site-url` in `_quarto.yml`
and the Site URL / Redirect URLs in Supabase (Step 4) to the new address.

---

## Preview on your own computer (optional)

1. Install Quarto from <https://quarto.org/docs/get-started/> (version 1.10 or newer).
2. Download the repository (green **Code** button → *Download ZIP*, or `git clone`).
3. Open a terminal in the folder and run:

   ```bash
   quarto preview
   ```

   Your browser opens <http://localhost:4200/>. The page reloads automatically when you save a
   page (a `.qmd` file). **After changing anything in `js/`** (for example `js/config.js`), stop the
   preview with `Ctrl + C`, run `quarto render`, then run `quarto preview` again.

4. To build the finished website into the `_site` folder (this is what GitHub does) run:

   ```bash
   quarto render
   ```

The preview uses the same Supabase database as the live site, so changes you make there are real.

---

## Troubleshooting

| Problem | Fix |
|---|---|
| "This site is not connected to its database yet" | Fill in `js/config.js` (Step 7) and wait for the green tick under **Actions**. |
| Login works but it says **View only** | The email isn't on the editors list, or is spelled differently. Check **Table Editor → editors**. |
| "Wrong email or password" | Check the password, or set a new one with the SQL in Step 6. |
| The reset email never arrives | Check spam; wait (there is an hourly limit); see Step 6. |
| The reset link opens the home page, not "choose a new password" | The Redirect URLs in Step 4 are missing or mistyped. |
| "That reset link did not work" | Links expire and work only once. Ask for a new one. |
| My change on GitHub doesn't show on the website | Check the **Actions** tab, wait 2 minutes, then reload the page. |
| Everything stopped working after a long break | Free Supabase projects **pause after about a week without visits**. Open the Supabase dashboard and click **Restore project**. |

---

## What is in this repository

| File / folder | What it is |
|---|---|
| `index.qmd` | The public timetable page |
| `admin.qmd` | The leaders' page (login, editing, Generate Sundays, History) |
| `reset-password.qmd` | "Forgot password" and "choose a new password" page |
| `js/config.js` | **Settings**: Supabase address and key, church name, class name, times |
| `js/index.js`, `js/admin.js`, `js/reset.js` | What each page does |
| `js/supabase.js`, `js/auth.js`, `js/data.js` | Connection to Supabase, login, reading/saving data |
| `js/export.js` | PDF / Excel / CSV downloads |
| `js/utils.js` | Shared helpers (dates, filters, messages) |
| `css/theme.scss`, `css/styles.css` | Colours and layout (tables turn into cards on phones) |
| `supabase/schema.sql` | Creates the database tables, security rules and starting data |
| `_quarto.yml` | Website settings (menu, title, address) |
| `.github/workflows/publish.yml` | Rebuilds and publishes the website on every change |

Built with [Quarto](https://quarto.org), [Supabase](https://supabase.com),
[jsPDF](https://github.com/parallax/jsPDF) + [AutoTable](https://github.com/simonbengtsson/jsPDF-AutoTable)
and [SheetJS](https://sheetjs.com).
