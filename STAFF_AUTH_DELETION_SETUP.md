# Staff account deletion

The staff directory sends a signed-in administrator's Firebase ID token to
`POST /api/delete-staff`. The server verifies the token and store permissions,
disables the staff profile, deletes the Firebase Authentication identity, and
removes the profile and membership. Transaction history is retained. Store
owners and the signed-in user's own account are protected.

## Vercel setup

1. In Firebase Console, open Project settings → Service accounts and generate
   a private key for the same project used by the app. Keep the JSON private.
2. Ensure the service account has Firebase Authentication administration and
   Firestore read/write access (for example, Firebase Authentication Admin and
   Cloud Datastore User).
3. In Vercel Project Settings → Environment Variables, set
   `FIREBASE_SERVICE_ACCOUNT_JSON` to the complete JSON contents. Set it for
   Production and any Preview environment that needs deletion. Confirm
   `VITE_FIREBASE_PROJECT_ID` matches the JSON's `project_id`.
4. Redeploy the project. Never commit the key or put it in a `VITE_` variable.

## Local development

The Vite development server serves the same protected endpoint at
`/api/delete-staff`. Add `FIREBASE_SERVICE_ACCOUNT_JSON` to your ignored
`.env.local` file as the complete service account JSON on one line, wrapped
in single quotes. Keep the JSON's escaped `\n` sequences in the private key.
Confirm `VITE_FIREBASE_PROJECT_ID` matches the service account project.
Restart `npm run dev` after editing the file.

The key grants administrative access. Keep it private and never use a
`VITE_` prefix for it. Test with a disposable staff account in your Firebase
project because deletion is permanent.

Firebase Spark can be used with the Admin SDK running on Vercel or locally,
subject to Firebase quotas and service-account permissions. Production still
requires the Vercel configuration above.

If Auth deletion fails, the profile remains disabled and deletion can be
retried from the staff directory. A deleted account's existing ID tokens can
remain valid until expiry; store access is blocked by the disabled membership.
