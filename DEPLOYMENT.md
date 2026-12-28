# Health Update — Production Deployment Guide

Architecture:
- **Frontend**: Netlify (`https://health-updat-e.netlify.app`)
- **Backend API**: Render (Express + TypeScript + `jose` JWKS Firebase ID Token Verification + Google Gemini API)
- **Authentication & Database**: Existing Firebase project `horizontal-abacus-p3zd3` (named Firestore database `ai-studio-healthupdate-1f183107-c400-493e-9449-89e17c783a3b`)

> **Security rule:** Never place `GEMINI_API_KEY` or any private key/credential in Netlify, GitHub, or any `VITE_*` variable. The backend verifies Firebase ID tokens using Google's official public RS256 signing keys (JWKS), so **no Firebase service account key is required** on Render.

---

## 1. Deploy Firestore Rules & Composite Indexes

This repository includes:
- `firebase.json` targeting named database `ai-studio-healthupdate-1f183107-c400-493e-9449-89e17c783a3b`
- `.firebaserc` targeting Firebase project `horizontal-abacus-p3zd3`

1. Log in and verify the active project (do **not** create a new project):
   ```bash
   npx firebase-tools login
   npx firebase-tools use horizontal-abacus-p3zd3
   ```
2. Deploy rules and indexes to the configured named Firestore database:
   ```bash
   npx firebase-tools deploy --only firestore:rules,firestore:indexes
   ```
   Or copy `firestore.rules` into Firebase Console → Firestore Database → (`ai-studio-healthupdate-1f183107-c400-493e-9449-89e17c783a3b`) → **Rules** → Publish, and create the composite indexes listed in `firestore.indexes.json`.

> **Note:** Until composite indexes finish building, the client falls back cleanly to unordered `limit()` queries so existing user records remain readable. Once indexes are active, chronological recency ordering takes effect automatically.

---

## 2. Configure Firebase Authentication

In Firebase Console → Project **`horizontal-abacus-p3zd3`** → **Authentication** → **Settings** → **Authorized domains**:
- Ensure `health-updat-e.netlify.app` is listed.
- Keep `localhost` for local testing.
- Confirm Email/Password and Google sign-in providers are enabled as expected.

In **Google Cloud Console** → **APIs & Services** → **Credentials**:
- Restrict the public Firebase Web API key (`apiKey` in `firebase-applet-config.json`) by HTTP referrer to:
  - `https://health-updat-e.netlify.app/*`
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
   - `ALLOWED_ORIGINS` = `https://health-updat-e.netlify.app`
   - `FIREBASE_PROJECT_ID` = `horizontal-abacus-p3zd3`
   - `GEMINI_API_KEY` = `<your server-side Gemini API key>`
4. **No service account required:** `server/auth.ts` fetches and caches Google's official public signing keys from:
   `https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com`
   It strictly validates `RS256` signature, `kid`, `iss`, `aud`, `exp`, `iat`, `auth_time`, `sub`, and `email_verified === true`.
   > **Note on revocation:** Because no privileged service account is used, token verification is stateless and does not query Firebase's revocation endpoint (`tokensValidAfterTime`). Firebase ID tokens naturally expire after 1 hour.
5. Render automatically provides `PORT`, and `server.ts` reads `process.env.PORT || 3000`.
6. After deploy, verify `GET https://<your-render-service>.onrender.com/api/health` returns:
   ```json
   {
     "ok": true,
     "aiConfigured": true,
     "authConfigured": true,
     "authMode": "firebase-jwks",
     "jwksCacheValid": true,
     "jwksCachedKeys": 2
   }
   ```
   *(If outbound access to Google's JWKS endpoint is temporarily unavailable, `jwksCacheValid` will be `false` and `jwksCachedKeys` will be `0`, and protected AI endpoints will fail securely with HTTP `503`.)*

---

## 4. Deploy Frontend to Netlify

1. Connect the repository to Netlify. `netlify.toml` automatically configures:
   - Build command: `npm run build`
   - Publish directory: `dist`
   - SPA fallback redirect (`/* -> /index.html 200`)
   - Security response headers
2. Environment Variables (Netlify Site Settings → Environment Variables):
   - `VITE_API_BASE_URL` = `https://<your-render-service>.onrender.com` (no trailing slash)
   - Do **not** add `GEMINI_API_KEY` or any private credentials to Netlify.
3. Trigger a deploy and verify:
   - Guest Mode works for local tracking, BMI, first aid, and Emergency SOS.
   - AI tabs prompt guests/unverified users to sign in and verify email.
   - Verified accounts can run Symptom Checker, AI Assistant, Medicine Info, Report Analyzer, AI Insights, and Nearby Care against Render.
