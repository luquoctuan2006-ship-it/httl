import dotenv from 'dotenv';
import path from 'node:path';
import { readFileSync } from 'node:fs';
import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';

dotenv.config();

const serviceAccountPath = path.resolve(
  process.cwd(),
  process.env.FIREBASE_SERVICE_ACCOUNT_PATH || 'secrets/firebase-service-account.json',
);
const serviceAccount = JSON.parse(readFileSync(serviceAccountPath, 'utf8'));
const firebaseApp = getApps()[0] || initializeApp({ credential: cert(serviceAccount) });
const auth = getAuth(firebaseApp);
const db = getFirestore(firebaseApp);

async function removeAdminRoles() {
  let pageToken: string | undefined;
  let demotedCount = 0;
  let claimsUpdatedCount = 0;

  do {
    const page = await auth.listUsers(1000, pageToken);
    for (const user of page.users) {
      const claims = user.customClaims || {};
      if (!Object.prototype.hasOwnProperty.call(claims, 'role')) continue;

      const { role, ...remainingClaims } = claims;
      await auth.setCustomUserClaims(
        user.uid,
        Object.keys(remainingClaims).length > 0 ? remainingClaims : null,
      );
      await auth.revokeRefreshTokens(user.uid);
      claimsUpdatedCount += 1;
      if (role === 'admin') demotedCount += 1;
    }
    pageToken = page.pageToken;
  } while (pageToken);

  let deletedAdminDocs = 0;
  while (true) {
    const snapshot = await db.collection('admins').limit(450).get();
    if (snapshot.empty) break;

    const batch = db.batch();
    snapshot.docs.forEach((doc) => batch.delete(doc.ref));
    await batch.commit();
    deletedAdminDocs += snapshot.size;
  }

  let demotedProfiles = 0;
  for (const oldRole of ['Admin', 'admin', 'Quản trị viên']) {
    while (true) {
      const snapshot = await db.collection('users').where('role', '==', oldRole).limit(450).get();
      if (snapshot.empty) break;

      const batch = db.batch();
      snapshot.docs.forEach((doc) =>
        batch.update(doc.ref, {
          role: 'Khách du lịch',
          updatedAt: FieldValue.serverTimestamp(),
        }),
      );
      await batch.commit();
      demotedProfiles += snapshot.size;
    }
  }

  console.log(
    `Removed role claims from ${claimsUpdatedCount} users (${demotedCount} admin accounts demoted), updated ${demotedProfiles} user profiles, and deleted ${deletedAdminDocs} admins documents.`,
  );
}

removeAdminRoles().catch((error: unknown) => {
  console.error('Unable to remove Admin roles:', error);
  process.exitCode = 1;
});
