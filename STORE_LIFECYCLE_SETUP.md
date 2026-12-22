# Store lifecycle management

Super Admin → Store accounts provides Activate, Deactivate and Delete.
Deletion permanently removes the store's Firestore subtree, account metadata,
linked user profiles, memberships and Firebase Authentication identities.
Back up data before deleting a store. Deletion cannot be undone.

Deactivation blocks store access and suspends active users. Activation restores
only users suspended by that operation. Previously deactivated users remain
deactivated.

## Configuration

Use the same server-side Firebase Admin credentials described in
`STAFF_AUTH_DELETION_SETUP.md`. The service account needs Firestore read/write
and Firebase Authentication user administration permissions. Set
`FIREBASE_SERVICE_ACCOUNT_JSON` only on the server and ensure its project ID
matches `VITE_FIREBASE_PROJECT_ID`. Restart Vite locally or redeploy on Vercel
after changing environment variables. Never commit the service account key.

Deploy the updated `firestore.rules` alongside the app. Store status changes
are reserved for the protected server endpoint `/api/manage-store`.

If an operation fails, retry the same action from Store accounts. Transitional
stores remain inaccessible while the operation is incomplete. Very large
stores may exceed serverless execution limits and require an administrator
to finish cleanup using a trusted backend.
