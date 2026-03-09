# MiniGrocery POS

A mini grocery Point of Sale system with Firebase authentication and role-based access.

## Accounts
| Username | Password  | Role     |
|----------|-----------|----------|
| admin    | admin123  | Admin    |
| user     | user123   | Cashier  |

## Local Development
```bash
npm install
npm run dev
```

## Deploy to Netlify

### Option A – Netlify CLI
```bash
npm install -g netlify-cli
netlify login
netlify deploy --prod
```

### Option B – Netlify Dashboard (recommended)
1. Push this folder to a GitHub repo
2. Go to https://netlify.com → "Add new site" → "Import from Git"
3. Set **Build command**: `npm run build`
4. Set **Publish directory**: `dist`
5. Go to **Site Settings → Environment Variables** and add:

| Key                          | Value                                      |
|------------------------------|--------------------------------------------|
| VITE_FB_API_KEY              | AIzaSyBAwmrFPRFaqYVrHDOFkRoUQhc7QyJiSVU  |
| VITE_FB_AUTH_DOMAIN          | my-minigrocerypos.firebaseapp.com          |
| VITE_FB_PROJECT_ID           | my-minigrocerypos                          |
| VITE_FB_STORAGE_BUCKET       | my-minigrocerypos.firebasestorage.app      |
| VITE_FB_MESSAGING_SENDER_ID  | 444682154032                               |
| VITE_FB_APP_ID               | 1:444682154032:web:12df2f0178717ac09cbdf5  |
| VITE_FB_MEASUREMENT_ID       | G-Z9DG9VYNE5                              |

6. Click **Deploy site**

## Firebase Console Setup
1. Enable **Email/Password** sign-in: Authentication → Sign-in method → Email/Password → Enable
2. Create **Firestore** database in **production mode**
3. Set Firestore rules:
```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /users/{userId} {
      allow read, write: if request.auth != null;
    }
  }
}
```

## Notes
- The `.env` file is gitignored — Firebase keys live only in Netlify environment variables
- After build, keys are minified/bundled and not readable as a plain config object
- Admin can add/edit cashier accounts and permissions from the Users panel
