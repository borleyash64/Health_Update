# Health Update — Production Deployment Guide

Architecture:
- **Frontend**: Netlify (`https://health-symptom-check.netlify.app`)
- **Backend API**: Render (Express + TypeScript + Firebase Admin SDK + Google Gemini API)
- **Authentication & Database**: Existing Firebase project `horizontal-abacus-p3zd3`

> **Security rule:** Never place `GEMINI_API_KEY`, `FIREBASE_SERVICE_ACCOUNT_JSON`, or any service account file in Netlify, GitHub, or any `VITE_*` variable.

---

## 1. Deploy Firestore Rules & Composite Indexes

Using the existing Firebase project **`horizontal-abacus-p3zd3`**:

1. Log in and select the project (do **not** create a new project):
   ```bash
   npx firebase-tools login
   npx firebase-tools use horizontal-abacus-p3zd3
   ```
2. Check your database ID in `firebase-applet-config.json`:
   `ai-studio-healthupdate-1f183107-c400-493e-9449-89e17c783a3b`
3. Deploy rules and indexes to that Firestore database (verify your `firebase.json` targets the correct `database` ID before running):
   ```bash
   npx firebase-tools deploy --only firestore:rules,firestore:indexes
   ```
   Or copy `firestore.rules` into Firebase Console → Firestore Database → (`ai-studio-healthupdate-...`) → **Rules** → Publish, and create the composite indexes listed in `firestore.indexes.json`.

> **Note:** Until composite indexes finish building, the client falls back cleanly to unordered `limit()` queries so existing user records remain readable. Once indexes are active, chronological recency ordering takes effect automatically.

---

## 2. Configure Firebase Authentication

In Firebase Console → Project **`horizontal-abacus-p3zd3`** → **Authentication** → **Settings** → **Authorized domains**:
- Ensure `health-symptom-check.netlify.app` is listed.
- Keep `localhost` for local testing.
- Confirm Email/Password and Google sign-in providers are enabled as expected.

In **Google Cloud Console** → **APIs & Services** → **Credentials**:
- Restrict the public Firebase Web API key (`apiKey` in `firebase-applet-config.json`) by HTTP referrer to:
  - `https://health-symptom-check.netlify.app/*`
  - `http://localhost:3000/*`
  - `http://localhost:5173/*`

---

## 3. Deploy Backend to Render

1. Create a new **Web Service** on Render connected to this repository.
2. Settings:
   - **Runtime**: Node
   - **Build Command**: `npm install`
   - **Start Command**: `npm start`
   - **Health Check Path**: `/api/health`
3. Environment Variables (Render Dashboard → Environment):
   - `NODE_ENV` = `production`
   - `SERVE_STATIC` = `false`
   - `TRUST_PROXY` = `1`
   - `ALLOWED_ORIGINS` = `https://health-symptom-check.netlify.app`
   - `FIREBASE_PROJECT_ID` = `horizontal-abacus-p3zd3`
   - `GEMINI_API_KEY` = `<your server-side Gemini API key>`
   - `FIREBASE_SERVICE_ACCOUNT_JSON` = `<single-line JSON of a Firebase service account key for horizontal-abacus-p3zd3>`
     *(Generate via Firebase Console → Project Settings → Service accounts → Generate new private key. Minify to one line and paste ONLY into Render.)*
4. Note that Render automatically provides `PORT`, and `server.ts` reads `process.env.PORT || 3000`.
5. After deploy, verify `GET https://<your-render-service>.onrender.com/api/health` returns:
   ```json
   { "ok": true, "aiConfigured": true, "authConfigured": true }
   ```

---

## 4. Deploy Frontend to Netlify

1. Connect the repository to Netlify. `netlify.toml` automatically configures:
   - Build command: `npm run build`
   - Publish directory: `dist`
   - SPA fallback redirect (`/* -> /index.html 200`)
   - Security response headers
2. Environment Variables (Netlify Site Settings → Environment Variables):
   - `VITE_API_BASE_URL` = `https://<your-render-service>.onrender.com` (no trailing slash)
   - Do **not** add `GEMINI_API_KEY` or Firebase Admin credentials to Netlify.
3. Trigger a deploy and verify:
   - Guest Mode works for local tracking, BMI, first aid, and Emergency SOS.
   - AI tabs prompt guests/unverified users to sign in and verify email.
   - Verified accounts can run Symptom Checker, AI Assistant, Medicine Info, Report Analyzer, AI Insights, and Nearby Care against Render.
