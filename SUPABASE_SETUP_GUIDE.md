# Stallion Realties - Supabase Database & Image Storage Setup Guide

This guide walks you through setting up your **permanent Supabase database and image storage** for Stallion Realties in less than 3 minutes.

---

## Why Supabase?
- **Real Database (PostgreSQL)**: Properties are stored permanently in the cloud.
- **Image Storage (CDN)**: Photos uploaded in the admin portal are stored on Supabase's fast global CDN and loaded directly on your property cards.
- **Permanent Synchronization**: When you add, edit, or delete a property from the admin portal, it updates immediately for all visitors across the globe.
- **Zero Cost**: Supabase provides a free tier with 500MB database storage and 1GB file storage (enough for thousands of properties and photos).

---

## Step 1: Create a Free Supabase Project

1. Go to [https://supabase.com](https://supabase.com) and click **"Start your project"** (Sign in with GitHub or email).
2. Click **"New Project"**.
3. Choose an organization, enter a name (e.g., `Stallion-Realties`), and set a secure database password.
4. Select a region close to your clients (e.g., `Mumbai / India (ap-south-1)`).
5. Click **"Create new project"** and wait ~1-2 minutes for your project to provision.

---

## Step 2: Run the Database Schema SQL

1. In your Supabase project dashboard, click on the **SQL Editor** tab in the left sidebar (icon with `>_`).
2. Click **"New Query"**.
3. Open the file [`supabase-schema.sql`](./supabase-schema.sql) in this repository, copy its entire contents, and paste them into the SQL Editor.
4. Click the green **"Run"** button (or press `Ctrl + Enter`).
5. You will see `Success. No rows returned`.

This one-click script automatically creates:
- The **`properties`** table with all public details and private admin-only owner fields.
- The **`inquiries`** table for storing private tour requests and contact form submissions.
- The **`property-images`** public storage bucket for photos.
- Secure **Row Level Security (RLS)** policies.
- Seed data for 6 initial luxury properties.

---

## Step 3: Copy Your API Credentials

1. In your Supabase project dashboard, click the **Settings** gear icon at the bottom of the left sidebar.
2. Under "Configuration", click **"API"**.
3. You will see two values:
   - **Project URL**: e.g. `https://yourprojectid.supabase.co`
   - **Project API Keys -> `anon` `public`**: e.g. `eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...`

---

## Step 4: Connect Your Website

You can connect your credentials in **either of two ways**:

### Option A: From the Admin Portal (Easiest)
1. Open your admin portal (`admin.html`).
2. In the top notification banner, click **"Database Settings"**.
3. Paste your **Supabase Project URL** and **Supabase Public Anon Key**.
4. Click **"Test Connection"** to verify connection.
5. Click **"Save & Connect"**. That's it!

### Option B: In the Code (`js/config.js`)
Open `js/config.js` and paste your keys:
```javascript
window.STALLION_CONFIG = {
  SUPABASE_URL: 'https://yourprojectid.supabase.co',
  SUPABASE_ANON_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...',
  STORAGE_BUCKET: 'property-images',
  LEAD_EMAIL: 'stallionrealities2026@gmail.com'
};
```

---

## Step 5: Test the Complete Workflow

1. Open `admin.html`.
2. Click **"+ Add New Property"**.
3. Fill in the details, select main and gallery photos, and click **"Save Property Listing"**.
4. The property is saved directly to your Supabase PostgreSQL database.
5. Open `index.html` or `properties.html` — your new property will appear immediately at the top!
6. Click **"Edit"** on `admin.html` to update the price or description — changes will reflect instantly on the public website.
7. Click **"Delete"** — the property will disappear immediately from both Supabase and the website.
