# Rangrekha – Bridal Mehendi & Makeup Studio

React + Vite + JavaScript (JSX) version of the supplied Rangrekha application.

## Included

- Original Rangrekha interface, pages, copy, and styling classes
- Customer sign-up, login, password reset, and customer dashboard
- Admin login and studio management dashboard
- Supabase PostgreSQL integration, Row Level Security (RLS), and gallery storage
- Services, portfolio gallery, booking enquiries, contact messages, and business profile management
- Local sandbox mode for local preview/testing

## Requirements

- Node.js 20.19+ or 22.12+
- npm
- A Supabase project for real customer accounts and persistent online data

## Run locally

```bash
npm install
npm run dev
```

Open the local URL printed by Vite (usually http://localhost:5173).

## Connect Supabase

1. Create a project at https://supabase.com/.
2. In the app, open **DB Setup & SQL** from the top navigation/status area.
3. Copy the complete SQL script shown in the modal, or open `supabase-setup.sql` in this project.
4. In Supabase, open **SQL Editor**, paste the script, and run it.
5. In Supabase **Project Settings → API**, copy the Project URL and the `anon` / publishable public key.
6. Paste those values into the app's **DB Setup & SQL** connection fields and save.
7. Register your customer account normally. To make the first administrator, copy that user's UUID from Supabase **Authentication → Users**, then run this SQL in Supabase SQL Editor:

```sql
UPDATE public.profiles
SET role = 'admin'
WHERE id = 'PASTE-THE-USER-UUID-HERE';
```

8. Sign out and sign in through **Admin Login**.

You can alternatively create a `.env` file from `.env.example` and set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` before starting/building. The in-app setup modal remains available.

### Important security notes

- Only use the Supabase **anon/publishable** key in this browser app. Never put the Supabase `service_role` key in frontend code, `.env` values beginning with `VITE_`, GitHub, or Vercel client environment variables.
- Keep the supplied RLS policies enabled. The admin role must be assigned manually in the database; public sign-up always creates a `customer` role.
- Local sandbox mode stores demo information in that browser's `localStorage`. It is not shared between devices, is not a secure authentication system, and is not a substitute for Supabase. Connect Supabase before using the deployed site for real customers or bookings.
- Do not commit `.env` or `.env.local`; they are ignored by `.gitignore`.

## Build for production

```bash
npm run build
npm run preview
```

Vite writes the deployable website to `dist/`.

## Deploy with GitHub + Vercel

1. Create a GitHub repository.
2. Upload the contents of this project folder (not the outer ZIP file) to the repository. Include `package.json`, `package-lock.json` if generated, `index.html`, `src/`, and the config files. Do not upload `node_modules/`, `dist/`, or `.env`.
3. In Vercel, choose **Add New → Project**, import the GitHub repository, and keep the detected Vite settings:
   - Framework Preset: **Vite**
   - Build Command: `npm run build`
   - Output Directory: `dist`
4. If using environment variables instead of the in-app setup modal, add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in Vercel Project Settings → Environment Variables, then redeploy.
5. Deploy. Open the generated Vercel URL and connect Supabase if you did not set the environment variables.
6. In Supabase **Authentication → URL Configuration**, add the deployed Vercel URL to **Site URL** and **Redirect URLs**. For preview deployments, add the relevant preview URL pattern if you use them.

## Main source files

- `src/App.jsx` – complete application
- `src/main.jsx` – React entry point
- `src/index.css` – Tailwind directives and global styles
- `supabase-setup.sql` – database, RLS, and storage setup script
