import { FieldValue, type Firestore, type QueryDocumentSnapshot } from 'firebase-admin/firestore';
import { normalizeTripData } from '../../utils/trip/normalizeTripData';
import {
  buildMemberDerivedUpdateFields,
  computeAuthoritativeTripDerivedFields,
} from '../../utils/trip/tripRepository';
import { deleteTripRelatedDocs } from './tripStore';

export async function cleanupUserFirestoreData(db: Firestore, userId: string): Promise<void> {
  const chunkSize = 400;
  const deleteDocsInChunks = async (docs: QueryDocumentSnapshot[]) => {
    for (let i = 0; i < docs.length; i += chunkSize) {
      const batch = db.batch();
      docs.slice(i, i + chunkSize).forEach((doc) => batch.delete(doc.ref));
      await batch.commit();
    }
  };

  const deleteByField = async (collectionName: string, fieldName: string) => {
    const snapshot = await db.collection(collectionName).where(fieldName, '==', userId).get();
    if (!snapshot.empty) await deleteDocsInChunks(snapshot.docs);
  };

  const ownedTrips = await db.collection('trips').where('ownerId', '==', userId).get();
  if (!ownedTrips.empty) {
    for (const tripDoc of ownedTrips.docs) {
      await deleteTripRelatedDocs(db, tripDoc.id);
    }
    await deleteDocsInChunks(ownedTrips.docs);
  }

  await deleteByField('trip_receipts', 'ownerId');
  await deleteByField('gemini_jobs', 'ownerUid');

  const joinedTrips = await db.collection('trips').where('participantUids', 'array-contains', userId).get();
  for (const tripDoc of joinedTrips.docs) {
    await db.runTransaction(async (transaction) => {
      const fresh = await transaction.get(tripDoc.ref);
      if (!fresh.exists) return;
      const latest = normalizeTripData(fresh.data());
      const participantUids = (latest.participantUids || []).filter((uid) => uid !== userId);
      const members = (latest.members || []).filter(
        (member) => member.uid !== userId && member.invitedByUid !== userId,
      );
      const authoritative = computeAuthoritativeTripDerivedFields({
        ...latest,
        participantUids,
        members,
      });
      transaction.update(tripDoc.ref, {
        participantUids: participantUids.length > 0 ? participantUids : FieldValue.delete(),
        ...buildMemberDerivedUpdateFields(authoritative, (latest.version || 0) + 1),
        updatedAt: FieldValue.serverTimestamp(),
      });
    });

    const syncRef = db.collection('trip_member_sync').doc(tripDoc.id);
    await db.runTransaction(async (transaction) => {
      const syncSnapshot = await transaction.get(syncRef);
      if (!syncSnapshot.exists) return;
      const syncData = (syncSnapshot.data() || {}) as {
        participantUids?: string[];
        members?: Array<{ uid?: string; invitedByUid?: string; status?: string; attendanceStatus?: string }>;
        version?: number;
      };
      const participantUids = (Array.isArray(syncData.participantUids) ? syncData.participantUids : []).filter(
        (uid) => uid !== userId,
      );
      const members = (Array.isArray(syncData.members) ? syncData.members : []).filter(
        (member) => member.uid !== userId && member.invitedByUid !== userId,
      );
      const presentCount = members.filter((member) => member.attendanceStatus === 'Có mặt').length;
      const membersOnline = members.filter((member) => member.status === 'online').length;
      const membersTotal = members.length;
      const nextVersion = Math.min(1_000_000, Math.max(0, Number(syncData.version || 0) + 1));
      transaction.update(syncRef, {
        participantUids,
        members,
        membersTotal,
        membersOnline,
        membersStatus: membersTotal > 0 ? `${presentCount}/${membersTotal} đã điểm danh` : 'Chưa có thành viên',
        version: nextVersion,
        updatedAt: FieldValue.serverTimestamp(),
      });
    });

    const maybeSubcollection = (syncRef as unknown as {
      collection?: (name: string) => { doc: (id: string) => { delete: () => Promise<unknown> } };
    }).collection;
    if (typeof maybeSubcollection === 'function') {
      await maybeSubcollection.call(syncRef, 'join_signals').doc(userId).delete().catch(() => {});
    }
  }

  const metadataBatch = db.batch();
  metadataBatch.delete(db.collection('users').doc(userId));
  metadataBatch.delete(db.collection('user_metadata').doc(userId));
  metadataBatch.delete(db.collection('admins').doc(userId));
  metadataBatch.delete(db.collection('gemini_job_slots').doc(`${userId}_0`));
  metadataBatch.delete(db.collection('gemini_job_slots').doc(`${userId}_1`));
  await metadataBatch.commit();
}
