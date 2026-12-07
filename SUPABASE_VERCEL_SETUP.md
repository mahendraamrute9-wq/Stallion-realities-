# Stallion Realties — Supabase & Vercel Setup Guide

Follow these steps once to activate your live Supabase PostgreSQL database, Supabase Storage image uploads, Admin Authentication + RLS security, and Vercel Environment Variables.

---

## Step 1: Create Your Supabase Project & Database Tables

1. Sign in at **[https://supabase.com/dashboard](https://supabase.com/dashboard)** and create a new project (e.g., `stallion-realties`).
2. In the left sidebar, open **SQL Editor** &rarr; **New Query**.
3. Open [`supabase/schema.sql`](supabase/schema.sql), copy the entire SQL script, paste it into the SQL Editor, and click **Run**.
   This creates:
   - `public.properties` (public listings)
   - `public.property_owner_details` (admin-only confidential owner contact info)
   - `public.enquiries` (customer tour requests & contact enquiries)
   - `public.saved_properties` (client bookmarks)
   - `public.admin_users` + `public.is_admin()` security function
   - Row Level Security (RLS) policies on all tables
   - Public storage bucket `property-images` + admin-only upload/delete storage policies
4. *(Optional)* To pre-load the 6 starter property listings into your live database, open [`supabase/seed.sql`](supabase/seed.sql), copy it into a new SQL query, and click **Run**.

---

## Step 2: Create Your Authorized Admin Account

1. In Supabase Dashboard, go to **Authentication** &rarr; **Users** &rarr; **Add user** &rarr; **Create new user**.
2. Enter:
   - **Email**: `stallionrealities2026@gmail.com`
   - **Password**: Choose a strong administrator password
   - **Auto Confirm User**: Toggle **ON** *(important)*
3. Click **Create user**.
4. *(Optional)* To authorize additional admin emails later, run in SQL Editor:
   ```sql
   INSERT INTO public.admin_users (email, role)
   VALUES ('another-admin@example.com', 'admin')
   ON CONFLICT (email) DO NOTHING;
   ```

---

## Step 3: Copy Your Supabase Credentials

In Supabase Dashboard, open **Project Settings** (gear icon) &rarr; **API**:
- Copy your **Project URL** (looks like `https://xxxxxxxxxxxx.supabase.co`).
- Copy your **anon / public key** (do **NOT** use the `service_role` secret key in the browser).

---

## Step 4: Configure Environment Variables in Vercel

1. Open your project in **[https://vercel.com/dashboard](https://vercel.com/dashboard)**.
2. Go to **Settings** &rarr; **Environment Variables**.
3. Add these variables for **Production**, **Preview**, and **Development**:
   - **`SUPABASE_URL`** = your Supabase Project URL
   - **`SUPABASE_ANON_KEY`** = your Supabase `anon` public key
   - **`ADMIN_EMAIL`** = `stallionrealities2026@gmail.com`
4. Click **Save**, then trigger a **Redeploy** in Vercel (**Deployments** &rarr; **Redeploy**) so the new environment variables take effect.

---

## Step 5: Verify Live Operation

1. Visit `https://<your-vercel-domain>/api/config` in your browser and verify it returns `"configured": true` (never returning any `service_role` key).
2. Open `https://<your-vercel-domain>/admin-login.html` and sign in with `stallionrealities2026@gmail.com` (or `admin`) and your Supabase Admin password.
3. Add a new property and upload photos:
   - Photos upload directly to the **`property-images`** Supabase Storage bucket.
   - Property and confidential owner details save directly to PostgreSQL.
   - Refresh `index.html` and `properties.html` on both laptop and mobile—updates appear immediately with **zero Vercel redeployment**.
4. Submit a test enquiry on `contact.html` or `property-details.html` and confirm it appears under **Enquiries** inside `admin.html`.
