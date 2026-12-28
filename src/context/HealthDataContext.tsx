import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  isSessionExpiredError,
  mapAuthError,
  OperationType,
} from '../firebase';
import {
  AppointmentRecord,
  EmergencyContactRecord,
  HealthProfile,
  LanguageCode,
  MedicalHistoryRecord,
  MedicalReportRecord,
  MedicationLogRecord,
  MedicationRecord,
  MoodRecord,
  SleepRecord,
  WaterDayRecord,
  WaterEntry,
  getTodayDateStr,
} from '../types';

export type AuthMode = 'guest' | 'unverified' | 'authenticated';

interface HealthDataContextValue {
  user: User | null;
  authReady: boolean;
  authMode: AuthMode;
  isEmailVerified: boolean;
  isSyncing: boolean;
  authError: string | null;
  clearAuthError: () => void;
  sessionKey: string;

  signUpWithEmail: (fullName: string, email: string, password: string) => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  refreshEmailVerification: () => Promise<boolean>;
  logout: () => Promise<void>;

  profile: HealthProfile | null;
  medicalHistory: MedicalHistoryRecord[];
  medicalReports: MedicalReportRecord[];
  appointments: AppointmentRecord[];
  medications: MedicationRecord[];
  medicationLogs: Record<string, string[]>;
  waterLogs: Record<string, WaterDayRecord>;
  sleepRecords: SleepRecord[];
  moodRecords: MoodRecord[];
  emergencyContacts: EmergencyContactRecord[];

  preferredLanguage: LanguageCode;
  setPreferredLanguage: (lang: LanguageCode) => Promise<void>;

  saveProfile: (data: Omit<HealthProfile, 'userId' | 'createdAt' | 'updatedAt'>) => Promise<void>;

  addHistoryRecord: (data: Omit<MedicalHistoryRecord, 'id' | 'userId' | 'createdAt' | 'updatedAt'>) => Promise<string>;
  updateHistoryRecord: (id: string, data: Omit<MedicalHistoryRecord, 'id' | 'userId' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  deleteHistoryRecord: (id: string) => Promise<void>;

  addMedicalReport: (data: Omit<MedicalReportRecord, 'id' | 'userId' | 'createdAt' | 'updatedAt'>) => Promise<string>;
  updateMedicalReportLink: (id: string, linkedHistoryId: string) => Promise<void>;
  deleteMedicalReport: (id: string) => Promise<void>;

  addAppointment: (data: Omit<AppointmentRecord, 'id' | 'userId' | 'createdAt' | 'updatedAt'>) => Promise<string>;
  updateAppointment: (id: string, data: Omit<AppointmentRecord, 'id' | 'userId' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  deleteAppointment: (id: string) => Promise<void>;

  addMedication: (data: Omit<MedicationRecord, 'id' | 'userId' | 'createdAt' | 'updatedAt'>) => Promise<string>;
  updateMedication: (id: string, data: Omit<MedicationRecord, 'id' | 'userId' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  deleteMedication: (id: string) => Promise<void>;
  toggleMedicationDose: (date: string, doseKey: string) => Promise<void>;

  addWaterIntake: (amount: number, date?: string) => Promise<void>;
  setWaterTarget: (targetMl: number, date?: string) => Promise<void>;
  resetWaterDay: (date?: string) => Promise<void>;

  addSleepRecord: (data: Omit<SleepRecord, 'id' | 'userId' | 'createdAt' | 'updatedAt'>) => Promise<string>;
  updateSleepRecord: (id: string, data: Omit<SleepRecord, 'id' | 'userId' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  deleteSleepRecord: (id: string) => Promise<void>;

  addMoodRecord: (data: Omit<MoodRecord, 'id' | 'userId' | 'createdAt' | 'updatedAt'>) => Promise<string>;
  updateMoodRecord: (id: string, data: Omit<MoodRecord, 'id' | 'userId' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  deleteMoodRecord: (id: string) => Promise<void>;

  addEmergencyContact: (data: Omit<EmergencyContactRecord, 'id' | 'userId' | 'createdAt' | 'updatedAt'>) => Promise<string>;
  updateEmergencyContact: (id: string, data: Omit<EmergencyContactRecord, 'id' | 'userId' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  deleteEmergencyContact: (id: string) => Promise<void>;

  hasLegacyLocalData: boolean;
  importLegacyLocalData: () => Promise<number>;
  refreshAll: () => Promise<void>;
}

const HealthDataContext = createContext<HealthDataContextValue | null>(null);

function makeId(prefix = 'rec'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`;
  }
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

const SESSION_EXPIRED_ERROR = 'Your session has expired. Please sign in again to continue.';

const VALID_LAB_STATUSES = new Set([
  'within_range',
  'below_range',
  'above_range',
  'unable_to_determine',
]);

async function fetchUserDocsOrdered(
  uid: string,
  colName: string,
  orderField: string | null,
  maxDocs: number
) {
  const colRef = collection(db, 'users', uid, colName);
  const path = `users/${uid}/${colName}`;
  if (orderField) {
    try {
      return await getDocs(
        query(colRef, where('userId', '==', uid), orderBy(orderField, 'desc'), limit(maxDocs))
      );
    } catch (orderedErr) {
      // Fallback when composite index is not yet deployed; avoids blocking existing records.
      const code = (orderedErr as { code?: string })?.code || '';
      if (code === 'failed-precondition' || code === 'permission-denied') {
        console.warn(`Ordered query fallback for ${colName} (${code}); deploy firestore.indexes.json for optimal recency.`);
        try {
          return await getDocs(query(colRef, where('userId', '==', uid), limit(maxDocs)));
        } catch (fallbackErr) {
          handleFirestoreError(fallbackErr, OperationType.LIST, path);
        }
      }
      handleFirestoreError(orderedErr, OperationType.LIST, path);
    }
  }
  try {
    return await getDocs(query(colRef, where('userId', '==', uid), limit(maxDocs)));
  } catch (e) {
    handleFirestoreError(e, OperationType.LIST, path);
  }
}

function defaultProfile(uid: string, name = ''): HealthProfile {
  return {
    userId: uid,
    fullName: name.slice(0, 120),
    dateOfBirth: '',
    gender: '',
    bloodGroup: '',
    heightCm: 0,
    weightKg: 0,
    allergies: '',
    conditions: '',
    surgeries: '',
    currentMedications: '',
    emergencyContactName: '',
    emergencyContactPhone: '',
    waterTargetMl: 2500,
    preferredLanguage: 'en',
  };
}

function readLocalJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

const UNVERIFIED_WRITE_ERROR =
  'Please verify your email address before saving or modifying personal health records.';

export function HealthDataProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [isEmailVerified, setIsEmailVerified] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [sessionEpoch, setSessionEpoch] = useState(0);

  const [profile, setProfile] = useState<HealthProfile | null>(null);
  const [medicalHistory, setMedicalHistory] = useState<MedicalHistoryRecord[]>([]);
  const [medicalReports, setMedicalReports] = useState<MedicalReportRecord[]>([]);
  const [appointments, setAppointments] = useState<AppointmentRecord[]>([]);
  const [medications, setMedications] = useState<MedicationRecord[]>([]);
  const [medicationLogs, setMedicationLogs] = useState<Record<string, string[]>>({});
  const [waterLogs, setWaterLogs] = useState<Record<string, WaterDayRecord>>({});
  const [sleepRecords, setSleepRecords] = useState<SleepRecord[]>([]);
  const [moodRecords, setMoodRecords] = useState<MoodRecord[]>([]);
  const [emergencyContacts, setEmergencyContacts] = useState<EmergencyContactRecord[]>([]);
  const [preferredLanguage, setPreferredLanguageState] = useState<LanguageCode>('en');
  const [hasLegacyLocalData, setHasLegacyLocalData] = useState(false);

  // Guards against async responses from a previous user overwriting the current user's state.
  const activeUidRef = useRef<string | null>(null);
  const fetchCounterRef = useRef(0);

  const resetHealthState = useCallback(() => {
    setProfile(null);
    setMedicalHistory([]);
    setMedicalReports([]);
    setAppointments([]);
    setMedications([]);
    setMedicationLogs({});
    setWaterLogs({});
    setSleepRecords([]);
    setMoodRecords([]);
    setEmergencyContacts([]);
    setPreferredLanguageState('en');
    setHasLegacyLocalData(false);
  }, []);

  const clearAuthError = useCallback(() => setAuthError(null), []);

  const handleSessionExpiry = useCallback(
    (err: unknown) => {
      if (isSessionExpiredError(err)) {
        resetHealthState();
        setAuthError('Your session has expired. Please sign in again to access your health records.');
        signOut(auth).catch(() => {});
        return true;
      }
      return false;
    },
    [resetHealthState]
  );

  // Ensure any authenticated mutation uses the verified Firebase Auth UID (never a stale prop/arg).
  const getVerifiedUidOrThrow = useCallback((): string | null => {
    if (!user) return null; // Guest mode
    const current = auth.currentUser;
    if (!current || current.uid !== user.uid) {
      setAuthError('Your session has expired. Please sign in again to continue.');
      throw new Error('Your session has expired. Please sign in again to continue.');
    }
    if (!current.emailVerified || !isEmailVerified) {
      throw new Error(UNVERIFIED_WRITE_ERROR);
    }
    return current.uid;
  }, [user, isEmailVerified]);

  // Guest mode only: load strictly browser-local data. Never invoked for signed-in accounts.
  const loadLocalGuestData = useCallback(() => {
    const todayStr = getTodayDateStr();
    const localProfile = readLocalJson<HealthProfile | null>('hu2_guest_profile', null);
    setProfile(localProfile);
    if (localProfile?.preferredLanguage) {
      setPreferredLanguageState(localProfile.preferredLanguage);
    } else {
      const savedLang = localStorage.getItem('hu2_preferred_lang') as LanguageCode | null;
      if (savedLang === 'en' || savedLang === 'hi' || savedLang === 'mr') {
        setPreferredLanguageState(savedLang);
      } else {
        setPreferredLanguageState('en');
      }
    }

    // Load v1 compatible medications
    const rawMeds = readLocalJson<any[]>('health_tracker_meds', []);
    const mappedMeds: MedicationRecord[] = rawMeds.map((m) => ({
      id: String(m.id || makeId('med')).replace(/[^a-zA-Z0-9_-]/g, ''),
      userId: 'guest',
      name: String(m.name || ''),
      dosage: String(m.dosage || ''),
      frequency: m.frequency === 'weekly' || m.frequency === 'as_needed' ? m.frequency : 'daily',
      morning: Boolean(m.morning ?? m.times?.morning),
      afternoon: Boolean(m.afternoon ?? m.times?.afternoon),
      evening: Boolean(m.evening ?? m.times?.evening),
      night: Boolean(m.night ?? m.times?.night),
      notes: String(m.notes || ''),
      reminderTime: String(m.reminderTime || ''),
    }));
    setMedications(mappedMeds);

    // Load v1 compatible med logs
    const rawMedLogs = readLocalJson<Record<string, Record<string, boolean>>>('health_tracker_med_logs', {});
    const normalizedMedLogs: Record<string, string[]> = {};
    Object.entries(rawMedLogs).forEach(([date, map]) => {
      normalizedMedLogs[date] = Object.entries(map)
        .filter(([, taken]) => Boolean(taken))
        .map(([k]) => k);
    });
    setMedicationLogs(normalizedMedLogs);

    // Load v1 compatible water logs for today + stored guest water history
    const guestWater = readLocalJson<Record<string, WaterDayRecord>>('hu2_guest_water_logs', {});
    const todayTotal = Number(localStorage.getItem(`water_total_${todayStr}`) || '0');
    const todayEntries = readLocalJson<WaterEntry[]>(`water_logs_${todayStr}`, []);
    if (!guestWater[todayStr] && (todayTotal > 0 || todayEntries.length > 0)) {
      guestWater[todayStr] = {
        date: todayStr,
        userId: 'guest',
        totalMl: todayTotal,
        targetMl: localProfile?.waterTargetMl || 2500,
        entries: todayEntries,
      };
    }
    setWaterLogs(guestWater);

    setMedicalHistory(readLocalJson<MedicalHistoryRecord[]>('hu2_guest_history', []));
    setMedicalReports(readLocalJson<MedicalReportRecord[]>('hu2_guest_reports', []));
    setAppointments(readLocalJson<AppointmentRecord[]>('hu2_guest_appointments', []));
    setSleepRecords(readLocalJson<SleepRecord[]>('hu2_guest_sleep', []));
    setMoodRecords(readLocalJson<MoodRecord[]>('hu2_guest_mood', []));
    setEmergencyContacts(readLocalJson<EmergencyContactRecord[]>('hu2_guest_contacts', []));
    // Keep guest/legacy data strictly separate from authenticated accounts.
    setHasLegacyLocalData(false);
  }, []);

  const loadUserFirestoreData = useCallback(
    async (uid: string, displayName: string | null) => {
      const requestId = ++fetchCounterRef.current;
      setIsSyncing(true);
      setHasLegacyLocalData(false);

      try {
        const profileRef = doc(db, 'users', uid, 'profile', 'main');
        const [
          profileSnap,
          historySnap,
          reportsSnap,
          appointmentsSnap,
          medsSnap,
          medLogsSnap,
          waterSnap,
          sleepSnap,
          moodSnap,
          contactsSnap,
        ] = await Promise.all([
          getDoc(profileRef).catch((e) => handleFirestoreError(e, OperationType.GET, `users/${uid}/profile/main`)),
          fetchUserDocsOrdered(uid, 'medicalHistory', 'date', 100),
          fetchUserDocsOrdered(uid, 'medicalReports', 'createdAt', 50),
          fetchUserDocsOrdered(uid, 'appointments', 'date', 100),
          fetchUserDocsOrdered(uid, 'medications', null, 100),
          fetchUserDocsOrdered(uid, 'medicationLogs', 'date', 90),
          fetchUserDocsOrdered(uid, 'waterLogs', 'date', 90),
          fetchUserDocsOrdered(uid, 'sleepRecords', 'date', 90),
          fetchUserDocsOrdered(uid, 'moodRecords', 'date', 90),
          fetchUserDocsOrdered(uid, 'emergencyContacts', null, 30),
        ]);

        // Discard stale responses if the user logged out or switched accounts mid-fetch.
        if (activeUidRef.current !== uid || fetchCounterRef.current !== requestId) {
          return;
        }

        if (profileSnap.exists()) {
          const p = profileSnap.data() as HealthProfile;
          setProfile(p);
          setPreferredLanguageState(p.preferredLanguage || 'en');
        } else {
          setProfile(defaultProfile(uid, displayName || ''));
          setPreferredLanguageState('en');
        }

        setMedicalHistory(
          historySnap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<MedicalHistoryRecord, 'id'>) }))
            .sort((a, b) => (b.date || '').localeCompare(a.date || ''))
        );
        setMedicalReports(
          reportsSnap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<MedicalReportRecord, 'id'>) }))
            .sort((a, b) => (b.reportDate || '').localeCompare(a.reportDate || ''))
        );
        setAppointments(
          appointmentsSnap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<AppointmentRecord, 'id'>) }))
            .sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`))
        );
        setMedications(medsSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<MedicationRecord, 'id'>) })));

        const mlMap: Record<string, string[]> = {};
        medLogsSnap.docs.forEach((d) => {
          const data = d.data() as MedicationLogRecord;
          mlMap[data.date || d.id] = Array.isArray(data.takenKeys) ? data.takenKeys : [];
        });
        setMedicationLogs(mlMap);

        const wlMap: Record<string, WaterDayRecord> = {};
        waterSnap.docs.forEach((d) => {
          const data = d.data() as WaterDayRecord;
          wlMap[data.date || d.id] = data;
        });
        setWaterLogs(wlMap);

        setSleepRecords(
          sleepSnap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<SleepRecord, 'id'>) }))
            .sort((a, b) => (b.date || '').localeCompare(a.date || ''))
        );
        setMoodRecords(
          moodSnap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<MoodRecord, 'id'>) }))
            .sort((a, b) => (b.date || '').localeCompare(a.date || ''))
        );
        setEmergencyContacts(
          contactsSnap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<EmergencyContactRecord, 'id'>) }))
            .sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary))
        );
      } catch (err) {
        if (activeUidRef.current !== uid || fetchCounterRef.current !== requestId) {
          return;
        }
        if (!handleSessionExpiry(err)) {
          setAuthError('Unable to load your health records right now. Please try signing in again.');
          console.error('Failed loading authenticated health records.');
        }
      } finally {
        if (activeUidRef.current === uid && fetchCounterRef.current === requestId) {
          setIsSyncing(false);
        }
      }
    },
    [handleSessionExpiry]
  );

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      const prevUid = activeUidRef.current;
      const nextUid = nextUser?.uid ?? null;

      // Always clear in-memory data immediately when switching users or signing out.
      if (prevUid !== nextUid) {
        fetchCounterRef.current += 1;
        resetHealthState();
        setSessionEpoch((e) => e + 1);
      }

      activeUidRef.current = nextUid;
      setUser(nextUser);
      setIsEmailVerified(Boolean(nextUser?.emailVerified));
      setAuthReady(true);

      if (!nextUser) {
        setIsSyncing(false);
        loadLocalGuestData();
      } else if (!nextUser.emailVerified) {
        // Strict verification gate: do not access Firestore or load guest data for unverified accounts.
        setIsSyncing(false);
        resetHealthState();
      } else {
        setAuthError(null);
        loadUserFirestoreData(nextUser.uid, nextUser.displayName);
      }
    });
    return unsubscribe;
  }, [loadLocalGuestData, loadUserFirestoreData, resetHealthState]);

  // --- Authentication Methods ---
  const signUpWithEmail = async (fullName: string, email: string, password: string) => {
    setAuthError(null);
    const trimmedName = fullName.trim().slice(0, 120);
    const trimmedEmail = email.trim();

    try {
      // Clear any previous state before creating the account.
      fetchCounterRef.current += 1;
      resetHealthState();
      const credential = await createUserWithEmailAndPassword(auth, trimmedEmail, password);
      if (trimmedName) {
        await updateProfile(credential.user, { displayName: trimmedName });
      }
      await sendEmailVerification(credential.user);
      setUser(auth.currentUser);
      setIsEmailVerified(false);
      setSessionEpoch((e) => e + 1);
    } catch (err) {
      const msg = mapAuthError(err);
      setAuthError(msg);
      throw new Error(msg);
    }
  };

  const signInWithEmail = async (email: string, password: string) => {
    setAuthError(null);
    try {
      fetchCounterRef.current += 1;
      resetHealthState();
      const credential = await signInWithEmailAndPassword(auth, email.trim(), password);
      await reload(credential.user);
      const refreshed = auth.currentUser || credential.user;
      if (refreshed.emailVerified) {
        await refreshed.getIdToken(true);
      }
      // Note: onAuthStateChanged triggers the single Firestore data load for this account.
      setUser(refreshed);
      setIsEmailVerified(Boolean(refreshed.emailVerified));
      setSessionEpoch((e) => e + 1);
    } catch (err) {
      const msg = mapAuthError(err);
      setAuthError(msg);
      throw new Error(msg);
    }
  };

  const signInWithGoogle = async () => {
    setAuthError(null);
    try {
      fetchCounterRef.current += 1;
      resetHealthState();
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = mapAuthError(err);
      setAuthError(msg);
      throw new Error(msg);
    }
  };

  const sendPasswordReset = async (email: string) => {
    setAuthError(null);
    try {
      await sendPasswordResetEmail(auth, email.trim());
    } catch (err) {
      const msg = mapAuthError(err);
      setAuthError(msg);
      throw new Error(msg);
    }
  };

  const resendVerificationEmail = async () => {
    setAuthError(null);
    const current = auth.currentUser;
    if (!current) {
      throw new Error('You must be signed in to request a verification email.');
    }
    try {
      await sendEmailVerification(current);
    } catch (err) {
      const msg = mapAuthError(err);
      setAuthError(msg);
      throw new Error(msg);
    }
  };

  const refreshEmailVerification = async (): Promise<boolean> => {
    setAuthError(null);
    const current = auth.currentUser;
    if (!current) return false;
    try {
      await reload(current);
      const updated = auth.currentUser || current;
      if (updated.emailVerified) {
        // Refresh the ID token so Firestore Security Rules immediately see email_verified == true.
        await updated.getIdToken(true);
        setUser(updated);
        setIsEmailVerified(true);
        setSessionEpoch((e) => e + 1);
        await loadUserFirestoreData(updated.uid, updated.displayName);
        return true;
      }
      setUser(updated);
      setIsEmailVerified(false);
      return false;
    } catch (err) {
      if (!handleSessionExpiry(err)) {
        const msg = mapAuthError(err);
        setAuthError(msg);
        throw new Error(msg);
      }
      return false;
    }
  };

  const logout = async () => {
    // Wipe all sensitive in-memory records immediately before sign-out completes.
    fetchCounterRef.current += 1;
    activeUidRef.current = null;
    resetHealthState();
    setAuthError(null);
    setIsEmailVerified(false);
    setSessionEpoch((e) => e + 1);
    await signOut(auth);
  };

  const refreshAll = async () => {
    if (!user) {
      loadLocalGuestData();
    } else if (user.emailVerified && isEmailVerified) {
      await loadUserFirestoreData(user.uid, user.displayName);
    } else {
      resetHealthState();
    }
  };

  // --- Profile ---
  const saveProfile = async (data: Omit<HealthProfile, 'userId' | 'createdAt' | 'updatedAt'>) => {
    const uid = getVerifiedUidOrThrow();
    const sanitized = {
      fullName: data.fullName.trim().slice(0, 120),
      dateOfBirth: data.dateOfBirth.slice(0, 20),
      gender: data.gender,
      bloodGroup: data.bloodGroup,
      heightCm: Math.min(300, Math.max(0, Number(data.heightCm) || 0)),
      weightKg: Math.min(500, Math.max(0, Number(data.weightKg) || 0)),
      allergies: data.allergies.trim().slice(0, 600),
      conditions: data.conditions.trim().slice(0, 800),
      surgeries: data.surgeries.trim().slice(0, 800),
      currentMedications: data.currentMedications.trim().slice(0, 800),
      emergencyContactName: data.emergencyContactName.trim().slice(0, 120),
      emergencyContactPhone: data.emergencyContactPhone.trim().slice(0, 30),
      waterTargetMl: Math.min(10000, Math.max(500, Number(data.waterTargetMl) || 2500)),
      preferredLanguage: data.preferredLanguage,
    };

    if (!uid) {
      const next: HealthProfile = { userId: 'guest', ...sanitized };
      setProfile(next);
      setPreferredLanguageState(sanitized.preferredLanguage);
      localStorage.setItem('hu2_guest_profile', JSON.stringify(next));
      localStorage.setItem('hu2_preferred_lang', sanitized.preferredLanguage);
      return;
    }

    const ref = doc(db, 'users', uid, 'profile', 'main');
    try {
      const existingSnap = await getDoc(ref);
      if (existingSnap.exists()) {
        await updateDoc(ref, { ...sanitized, updatedAt: serverTimestamp() });
      } else {
        await setDoc(ref, {
          userId: uid,
          ...sanitized,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      setProfile({ userId: uid, ...sanitized });
      setPreferredLanguageState(sanitized.preferredLanguage);
    } catch (e) {
      if (handleSessionExpiry(e)) throw new Error(SESSION_EXPIRED_ERROR);
      handleFirestoreError(e, OperationType.WRITE, `users/${uid}/profile/main`);
    }
  };

  const setPreferredLanguage = async (lang: LanguageCode) => {
    setPreferredLanguageState(lang);
    if (!user) {
      localStorage.setItem('hu2_preferred_lang', lang);
      if (profile) {
        await saveProfile({ ...profile, preferredLanguage: lang });
      }
      return;
    }
    if (isEmailVerified && profile) {
      await saveProfile({ ...profile, preferredLanguage: lang });
    }
  };

  // --- Medical History ---
  const addHistoryRecord = async (data: Omit<MedicalHistoryRecord, 'id' | 'userId' | 'createdAt' | 'updatedAt'>) => {
    const uid = getVerifiedUidOrThrow();
    const id = makeId('hist');
    const payload = {
      title: data.title.trim().slice(0, 160),
      category: data.category,
      date: data.date.slice(0, 20),
      provider: data.provider.trim().slice(0, 160),
      notes: data.notes.trim().slice(0, 2000),
      linkedReportId: data.linkedReportId.slice(0, 128),
    };
    if (!uid) {
      const next = [{ id, userId: 'guest', ...payload }, ...medicalHistory].sort((a, b) => b.date.localeCompare(a.date));
      setMedicalHistory(next);
      localStorage.setItem('hu2_guest_history', JSON.stringify(next));
      return id;
    }
    const path = `users/${uid}/medicalHistory/${id}`;
    try {
      await setDoc(doc(db, path), {
        userId: uid,
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setMedicalHistory((prev) => [{ id, userId: uid, ...payload }, ...prev].sort((a, b) => b.date.localeCompare(a.date)));
      return id;
    } catch (e) {
      if (handleSessionExpiry(e)) throw new Error(SESSION_EXPIRED_ERROR);
      handleFirestoreError(e, OperationType.CREATE, path);
    }
  };

  const updateHistoryRecord = async (id: string, data: Omit<MedicalHistoryRecord, 'id' | 'userId' | 'createdAt' | 'updatedAt'>) => {
    const uid = getVerifiedUidOrThrow();
    const payload = {
      title: data.title.trim().slice(0, 160),
      category: data.category,
      date: data.date.slice(0, 20),
      provider: data.provider.trim().slice(0, 160),
      notes: data.notes.trim().slice(0, 2000),
      linkedReportId: data.linkedReportId.slice(0, 128),
    };
    if (!uid) {
      const next = medicalHistory
        .map((r) => (r.id === id ? { ...r, ...payload } : r))
        .sort((a, b) => b.date.localeCompare(a.date));
      setMedicalHistory(next);
      localStorage.setItem('hu2_guest_history', JSON.stringify(next));
      return;
    }
    const path = `users/${uid}/medicalHistory/${id}`;
    try {
      await updateDoc(doc(db, path), { ...payload, updatedAt: serverTimestamp() });
      setMedicalHistory((prev) =>
        prev.map((r) => (r.id === id ? { ...r, ...payload } : r)).sort((a, b) => b.date.localeCompare(a.date))
      );
    } catch (e) {
      if (handleSessionExpiry(e)) throw new Error(SESSION_EXPIRED_ERROR);
      handleFirestoreError(e, OperationType.UPDATE, path);
    }
  };

  const deleteHistoryRecord = async (id: string) => {
    const uid = getVerifiedUidOrThrow();
    if (!uid) {
      const next = medicalHistory.filter((r) => r.id !== id);
      setMedicalHistory(next);
      localStorage.setItem('hu2_guest_history', JSON.stringify(next));
      return;
    }
    const path = `users/${uid}/medicalHistory/${id}`;
    try {
      await deleteDoc(doc(db, path));
      setMedicalHistory((prev) => prev.filter((r) => r.id !== id));
    } catch (e) {
      if (handleSessionExpiry(e)) throw new Error(SESSION_EXPIRED_ERROR);
      handleFirestoreError(e, OperationType.DELETE, path);
    }
  };

  // --- Medical Reports ---
  const addMedicalReport = async (data: Omit<MedicalReportRecord, 'id' | 'userId' | 'createdAt' | 'updatedAt'>) => {
    const uid = getVerifiedUidOrThrow();
    const id = makeId('rep');
    const sanitizedResults = (data.results || [])
      .filter((r) => r && typeof r.testName === 'string' && r.testName.trim())
      .slice(0, 60)
      .map((r) => ({
        testName: String(r.testName).trim().slice(0, 140),
        value: String(r.value ?? '').slice(0, 80),
        unit: String(r.unit ?? '').slice(0, 40),
        referenceRange: String(r.referenceRange ?? '').slice(0, 100),
        status: (VALID_LAB_STATUSES.has(r.status) ? r.status : 'unable_to_determine') as MedicalReportRecord['results'][number]['status'],
        explanation: String(r.explanation ?? '').slice(0, 400),
      }));
    const payload = {
      title: data.title.trim().slice(0, 180),
      reportType: data.reportType.trim().slice(0, 100),
      reportDate: /^\d{4}-\d{2}-\d{2}$/.test(data.reportDate) ? data.reportDate : '',
      fileName: data.fileName.trim().slice(0, 200),
      imageQualityNote: data.imageQualityNote.trim().slice(0, 600),
      summary: data.summary.trim().slice(0, 2500),
      disclaimer: data.disclaimer.trim().slice(0, 600),
      results: sanitizedResults,
      doctorQuestions: (data.doctorQuestions || []).map((q) => String(q).trim().slice(0, 300)).filter(Boolean).slice(0, 15),
      linkedHistoryId: data.linkedHistoryId.slice(0, 128),
    };
    if (!uid) {
      const next = [{ id, userId: 'guest', ...payload }, ...medicalReports];
      setMedicalReports(next);
      localStorage.setItem('hu2_guest_reports', JSON.stringify(next));
      return id;
    }
    const path = `users/${uid}/medicalReports/${id}`;
    try {
      await setDoc(doc(db, path), {
        userId: uid,
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setMedicalReports((prev) => [{ id, userId: uid, ...payload }, ...prev]);
      return id;
    } catch (e) {
      if (handleSessionExpiry(e)) throw new Error(SESSION_EXPIRED_ERROR);
      handleFirestoreError(e, OperationType.CREATE, path);
    }
  };

  const updateMedicalReportLink = async (id: string, linkedHistoryId: string) => {
    const uid = getVerifiedUidOrThrow();
    if (!uid) {
      const next = medicalReports.map((r) => (r.id === id ? { ...r, linkedHistoryId } : r));
      setMedicalReports(next);
      localStorage.setItem('hu2_guest_reports', JSON.stringify(next));
      return;
    }
    const path = `users/${uid}/medicalReports/${id}`;
    try {
      await updateDoc(doc(db, path), { linkedHistoryId: linkedHistoryId.slice(0, 128), updatedAt: serverTimestamp() });
      setMedicalReports((prev) => prev.map((r) => (r.id === id ? { ...r, linkedHistoryId } : r)));
    } catch (e) {
      if (handleSessionExpiry(e)) throw new Error(SESSION_EXPIRED_ERROR);
      handleFirestoreError(e, OperationType.UPDATE, path);
    }
  };

  const deleteMedicalReport = async (id: string) => {
    const uid = getVerifiedUidOrThrow();
    if (!uid) {
      const next = medicalReports.filter((r) => r.id !== id);
      setMedicalReports(next);
      localStorage.setItem('hu2_guest_reports', JSON.stringify(next));
      return;
    }
    const path = `users/${uid}/medicalReports/${id}`;
    try {
      await deleteDoc(doc(db, path));
      setMedicalReports((prev) => prev.filter((r) => r.id !== id));
    } catch (e) {
      if (handleSessionExpiry(e)) throw new Error(SESSION_EXPIRED_ERROR);
      handleFirestoreError(e, OperationType.DELETE, path);
    }
  };

  // --- Appointments ---
  const addAppointment = async (data: Omit<AppointmentRecord, 'id' | 'userId' | 'createdAt' | 'updatedAt'>) => {
    const uid = getVerifiedUidOrThrow();
    const id = makeId('apt');
    const payload = {
      doctorName: data.doctorName.trim().slice(0, 140),
      clinicName: data.clinicName.trim().slice(0, 180),
      date: data.date.slice(0, 20),
      time: data.time.slice(0, 20),
      purpose: data.purpose.trim().slice(0, 240),
      notes: data.notes.trim().slice(0, 1500),
      contact: data.contact.trim().slice(0, 120),
      status: data.status,
      reminderEnabled: Boolean(data.reminderEnabled),
    };
    if (!uid) {
      const next = [...appointments, { id, userId: 'guest', ...payload }].sort((a, b) =>
        `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`)
      );
      setAppointments(next);
      localStorage.setItem('hu2_guest_appointments', JSON.stringify(next));
      return id;
    }
    const path = `users/${uid}/appointments/${id}`;
    try {
      await setDoc(doc(db, path), {
        userId: uid,
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setAppointments((prev) =>
        [...prev, { id, userId: uid, ...payload }].sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`))
      );
      return id;
    } catch (e) {
      if (handleSessionExpiry(e)) throw new Error(SESSION_EXPIRED_ERROR);
      handleFirestoreError(e, OperationType.CREATE, path);
    }
  };

  const updateAppointment = async (id: string, data: Omit<AppointmentRecord, 'id' | 'userId' | 'createdAt' | 'updatedAt'>) => {
    const uid = getVerifiedUidOrThrow();
    const payload = {
      doctorName: data.doctorName.trim().slice(0, 140),
      clinicName: data.clinicName.trim().slice(0, 180),
      date: data.date.slice(0, 20),
      time: data.time.slice(0, 20),
      purpose: data.purpose.trim().slice(0, 240),
      notes: data.notes.trim().slice(0, 1500),
      contact: data.contact.trim().slice(0, 120),
      status: data.status,
      reminderEnabled: Boolean(data.reminderEnabled),
    };
    if (!uid) {
      const next = appointments
        .map((a) => (a.id === id ? { ...a, ...payload } : a))
        .sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));
      setAppointments(next);
      localStorage.setItem('hu2_guest_appointments', JSON.stringify(next));
      return;
    }
    const path = `users/${uid}/appointments/${id}`;
    try {
      await updateDoc(doc(db, path), { ...payload, updatedAt: serverTimestamp() });
      setAppointments((prev) =>
        prev
          .map((a) => (a.id === id ? { ...a, ...payload } : a))
          .sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`))
      );
    } catch (e) {
      if (handleSessionExpiry(e)) throw new Error(SESSION_EXPIRED_ERROR);
      handleFirestoreError(e, OperationType.UPDATE, path);
    }
  };

  const deleteAppointment = async (id: string) => {
    const uid = getVerifiedUidOrThrow();
    if (!uid) {
      const next = appointments.filter((a) => a.id !== id);
      setAppointments(next);
      localStorage.setItem('hu2_guest_appointments', JSON.stringify(next));
      return;
    }
    const path = `users/${uid}/appointments/${id}`;
    try {
      await deleteDoc(doc(db, path));
      setAppointments((prev) => prev.filter((a) => a.id !== id));
    } catch (e) {
      if (handleSessionExpiry(e)) throw new Error(SESSION_EXPIRED_ERROR);
      handleFirestoreError(e, OperationType.DELETE, path);
    }
  };

  // --- Medications ---
  const persistGuestMeds = (list: MedicationRecord[]) => {
    const legacyShape = list.map((m) => ({
      ...m,
      times: { morning: m.morning, afternoon: m.afternoon, evening: m.evening, night: m.night },
    }));
    localStorage.setItem('health_tracker_meds', JSON.stringify(legacyShape));
  };

  const addMedication = async (data: Omit<MedicationRecord, 'id' | 'userId' | 'createdAt' | 'updatedAt'>) => {
    const uid = getVerifiedUidOrThrow();
    const id = makeId('med');
    const payload = {
      name: data.name.trim().slice(0, 140),
      dosage: data.dosage.trim().slice(0, 120),
      frequency: data.frequency,
      morning: Boolean(data.morning),
      afternoon: Boolean(data.afternoon),
      evening: Boolean(data.evening),
      night: Boolean(data.night),
      notes: data.notes.trim().slice(0, 500),
      reminderTime: data.reminderTime.slice(0, 20),
    };
    if (!uid) {
      const next = [...medications, { id, userId: 'guest', ...payload }];
      setMedications(next);
      persistGuestMeds(next);
      return id;
    }
    const path = `users/${uid}/medications/${id}`;
    try {
      await setDoc(doc(db, path), {
        userId: uid,
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setMedications((prev) => [...prev, { id, userId: uid, ...payload }]);
      return id;
    } catch (e) {
      if (handleSessionExpiry(e)) throw new Error(SESSION_EXPIRED_ERROR);
      handleFirestoreError(e, OperationType.CREATE, path);
    }
  };

  const updateMedication = async (id: string, data: Omit<MedicationRecord, 'id' | 'userId' | 'createdAt' | 'updatedAt'>) => {
    const uid = getVerifiedUidOrThrow();
    const payload = {
      name: data.name.trim().slice(0, 140),
      dosage: data.dosage.trim().slice(0, 120),
      frequency: data.frequency,
      morning: Boolean(data.morning),
      afternoon: Boolean(data.afternoon),
      evening: Boolean(data.evening),
      night: Boolean(data.night),
      notes: data.notes.trim().slice(0, 500),
      reminderTime: data.reminderTime.slice(0, 20),
    };
    if (!uid) {
      const next = medications.map((m) => (m.id === id ? { ...m, ...payload } : m));
      setMedications(next);
      persistGuestMeds(next);
      return;
    }
    const path = `users/${uid}/medications/${id}`;
    try {
      await updateDoc(doc(db, path), { ...payload, updatedAt: serverTimestamp() });
      setMedications((prev) => prev.map((m) => (m.id === id ? { ...m, ...payload } : m)));
    } catch (e) {
      if (handleSessionExpiry(e)) throw new Error(SESSION_EXPIRED_ERROR);
      handleFirestoreError(e, OperationType.UPDATE, path);
    }
  };

  const deleteMedication = async (id: string) => {
    const uid = getVerifiedUidOrThrow();
    if (!uid) {
      const next = medications.filter((m) => m.id !== id);
      setMedications(next);
      persistGuestMeds(next);
      return;
    }
    const path = `users/${uid}/medications/${id}`;
    try {
      await deleteDoc(doc(db, path));
      setMedications((prev) => prev.filter((m) => m.id !== id));
    } catch (e) {
      if (handleSessionExpiry(e)) throw new Error(SESSION_EXPIRED_ERROR);
      handleFirestoreError(e, OperationType.DELETE, path);
    }
  };

  const toggleMedicationDose = async (date: string, doseKey: string) => {
    const uid = getVerifiedUidOrThrow();

    if (!uid) {
      let nextKeys: string[] = [];
      setMedicationLogs((prev) => {
        const currentKeys = prev[date] || [];
        const exists = currentKeys.includes(doseKey);
        nextKeys = (exists ? currentKeys.filter((k) => k !== doseKey) : [...currentKeys, doseKey]).slice(0, 100);
        const updated = { ...prev, [date]: nextKeys };
        const legacyObj: Record<string, Record<string, boolean>> = {};
        Object.entries(updated).forEach(([d, keys]) => {
          legacyObj[d] = {};
          keys.forEach((k) => {
            legacyObj[d][k] = true;
          });
        });
        localStorage.setItem('health_tracker_med_logs', JSON.stringify(legacyObj));
        return updated;
      });
      return;
    }

    const path = `users/${uid}/medicationLogs/${date}`;
    const docRef = doc(db, path);
    try {
      const nextKeys = await runTransaction(db, async (tx) => {
        const snap = await tx.get(docRef);
        const currentKeys = snap.exists() && Array.isArray(snap.data().takenKeys)
          ? (snap.data().takenKeys as string[])
          : [];
        const exists = currentKeys.includes(doseKey);
        const updatedKeys = (
          exists ? currentKeys.filter((k) => k !== doseKey) : [...currentKeys, doseKey]
        ).slice(0, 100);
        if (snap.exists()) {
          tx.update(docRef, { takenKeys: updatedKeys, updatedAt: serverTimestamp() });
        } else {
          tx.set(docRef, {
            userId: uid,
            date,
            takenKeys: updatedKeys,
            updatedAt: serverTimestamp(),
          });
        }
        return updatedKeys;
      });
      setMedicationLogs((prev) => ({ ...prev, [date]: nextKeys }));
    } catch (e) {
      if (handleSessionExpiry(e)) throw new Error(SESSION_EXPIRED_ERROR);
      handleFirestoreError(e, OperationType.WRITE, path);
    }
  };

  // --- Water Intake ---
  const addWaterIntake = async (amount: number, date = getTodayDateStr()) => {
    const uid = getVerifiedUidOrThrow();
    const safeAmount = Math.min(5000, Math.max(1, Math.round(amount)));
    const newEntry: WaterEntry = {
      id: makeId('w'),
      amount: safeAmount,
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };
    const defaultTarget = Math.min(10000, Math.max(500, profile?.waterTargetMl || 2500));

    if (!uid) {
      setWaterLogs((prev) => {
        const current = prev[date] || {
          date,
          userId: 'guest',
          totalMl: 0,
          targetMl: defaultTarget,
          entries: [],
        };
        const nextTotal = Math.min(15000, current.totalMl + safeAmount);
        const nextEntries = [newEntry, ...current.entries].slice(0, 80);
        const nextDay: WaterDayRecord = {
          date,
          userId: 'guest',
          totalMl: nextTotal,
          targetMl: current.targetMl || defaultTarget,
          entries: nextEntries,
        };
        const nextAll = { ...prev, [date]: nextDay };
        localStorage.setItem('hu2_guest_water_logs', JSON.stringify(nextAll));
        localStorage.setItem(`water_total_${date}`, String(nextTotal));
        localStorage.setItem(`water_logs_${date}`, JSON.stringify(nextEntries));
        return nextAll;
      });
      return;
    }

    const path = `users/${uid}/waterLogs/${date}`;
    const docRef = doc(db, path);
    try {
      const nextDay = await runTransaction(db, async (tx) => {
        const snap = await tx.get(docRef);
        const existingData = snap.exists() ? (snap.data() as Partial<WaterDayRecord>) : null;
        const currentTotal = Number(existingData?.totalMl) || 0;
        const currentTarget = Math.min(10000, Math.max(500, Number(existingData?.targetMl) || defaultTarget));
        const currentEntries = Array.isArray(existingData?.entries) ? existingData.entries : [];
        const updatedTotal = Math.min(15000, currentTotal + safeAmount);
        const updatedEntries = [newEntry, ...currentEntries].slice(0, 80);

        if (snap.exists()) {
          tx.update(docRef, {
            totalMl: updatedTotal,
            targetMl: currentTarget,
            entries: updatedEntries,
            updatedAt: serverTimestamp(),
          });
        } else {
          tx.set(docRef, {
            userId: uid,
            date,
            totalMl: updatedTotal,
            targetMl: currentTarget,
            entries: updatedEntries,
            updatedAt: serverTimestamp(),
          });
        }
        return {
          date,
          userId: uid,
          totalMl: updatedTotal,
          targetMl: currentTarget,
          entries: updatedEntries,
        } satisfies WaterDayRecord;
      });
      setWaterLogs((prev) => ({ ...prev, [date]: nextDay }));
    } catch (e) {
      if (handleSessionExpiry(e)) throw new Error(SESSION_EXPIRED_ERROR);
      handleFirestoreError(e, OperationType.WRITE, path);
    }
  };

  const setWaterTarget = async (targetMl: number, date = getTodayDateStr()) => {
    const uid = getVerifiedUidOrThrow();
    const clamped = Math.min(10000, Math.max(500, Math.round(targetMl) || 2500));

    if (!uid) {
      setWaterLogs((prev) => {
        const current = prev[date] || {
          date,
          userId: 'guest',
          totalMl: 0,
          targetMl: clamped,
          entries: [],
        };
        const nextDay: WaterDayRecord = { ...current, targetMl: clamped };
        const nextAll = { ...prev, [date]: nextDay };
        localStorage.setItem('hu2_guest_water_logs', JSON.stringify(nextAll));
        return nextAll;
      });
      return;
    }

    const path = `users/${uid}/waterLogs/${date}`;
    const docRef = doc(db, path);
    try {
      const nextDay = await runTransaction(db, async (tx) => {
        const snap = await tx.get(docRef);
        const existingData = snap.exists() ? (snap.data() as Partial<WaterDayRecord>) : null;
        const currentTotal = Math.min(15000, Math.max(0, Number(existingData?.totalMl) || 0));
        const currentEntries = Array.isArray(existingData?.entries) ? existingData.entries : [];
        if (snap.exists()) {
          tx.update(docRef, {
            totalMl: currentTotal,
            targetMl: clamped,
            entries: currentEntries,
            updatedAt: serverTimestamp(),
          });
        } else {
          tx.set(docRef, {
            userId: uid,
            date,
            totalMl: currentTotal,
            targetMl: clamped,
            entries: currentEntries,
            updatedAt: serverTimestamp(),
          });
        }
        return {
          date,
          userId: uid,
          totalMl: currentTotal,
          targetMl: clamped,
          entries: currentEntries,
        } satisfies WaterDayRecord;
      });
      setWaterLogs((prev) => ({ ...prev, [date]: nextDay }));
    } catch (e) {
      if (handleSessionExpiry(e)) throw new Error(SESSION_EXPIRED_ERROR);
      handleFirestoreError(e, OperationType.WRITE, path);
    }
  };

  const resetWaterDay = async (date = getTodayDateStr()) => {
    const uid = getVerifiedUidOrThrow();
    const defaultTarget = Math.min(10000, Math.max(500, profile?.waterTargetMl || 2500));

    if (!uid) {
      setWaterLogs((prev) => {
        const targetMl = prev[date]?.targetMl || defaultTarget;
        const nextDay: WaterDayRecord = {
          date,
          userId: 'guest',
          totalMl: 0,
          targetMl,
          entries: [],
        };
        const nextAll = { ...prev, [date]: nextDay };
        localStorage.setItem('hu2_guest_water_logs', JSON.stringify(nextAll));
        localStorage.removeItem(`water_total_${date}`);
        localStorage.removeItem(`water_logs_${date}`);
        return nextAll;
      });
      return;
    }

    const path = `users/${uid}/waterLogs/${date}`;
    const docRef = doc(db, path);
    try {
      const nextDay = await runTransaction(db, async (tx) => {
        const snap = await tx.get(docRef);
        const existingTarget = snap.exists() ? Number(snap.data().targetMl) : 0;
        const targetMl = Math.min(10000, Math.max(500, existingTarget || defaultTarget));
        if (snap.exists()) {
          tx.update(docRef, {
            totalMl: 0,
            targetMl,
            entries: [],
            updatedAt: serverTimestamp(),
          });
        }
        return {
          date,
          userId: uid,
          totalMl: 0,
          targetMl,
          entries: [],
        } satisfies WaterDayRecord;
      });
      setWaterLogs((prev) => ({ ...prev, [date]: nextDay }));
    } catch (e) {
      if (handleSessionExpiry(e)) throw new Error(SESSION_EXPIRED_ERROR);
      handleFirestoreError(e, OperationType.WRITE, path);
    }
  };

  // --- Sleep Records ---
  const addSleepRecord = async (data: Omit<SleepRecord, 'id' | 'userId' | 'createdAt' | 'updatedAt'>) => {
    const uid = getVerifiedUidOrThrow();
    const id = makeId('slp');
    const payload = {
      date: data.date.slice(0, 20),
      sleepTime: data.sleepTime.slice(0, 10),
      wakeTime: data.wakeTime.slice(0, 10),
      durationMinutes: Math.min(1440, Math.max(0, Math.round(data.durationMinutes))),
      quality: data.quality,
      notes: data.notes.trim().slice(0, 1000),
    };
    if (!uid) {
      const next = [{ id, userId: 'guest', ...payload }, ...sleepRecords].sort((a, b) => b.date.localeCompare(a.date));
      setSleepRecords(next);
      localStorage.setItem('hu2_guest_sleep', JSON.stringify(next));
      return id;
    }
    const path = `users/${uid}/sleepRecords/${id}`;
    try {
      await setDoc(doc(db, path), {
        userId: uid,
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setSleepRecords((prev) => [{ id, userId: uid, ...payload }, ...prev].sort((a, b) => b.date.localeCompare(a.date)));
      return id;
    } catch (e) {
      if (handleSessionExpiry(e)) throw new Error(SESSION_EXPIRED_ERROR);
      handleFirestoreError(e, OperationType.CREATE, path);
    }
  };

  const updateSleepRecord = async (id: string, data: Omit<SleepRecord, 'id' | 'userId' | 'createdAt' | 'updatedAt'>) => {
    const uid = getVerifiedUidOrThrow();
    const payload = {
      date: data.date.slice(0, 20),
      sleepTime: data.sleepTime.slice(0, 10),
      wakeTime: data.wakeTime.slice(0, 10),
      durationMinutes: Math.min(1440, Math.max(0, Math.round(data.durationMinutes))),
      quality: data.quality,
      notes: data.notes.trim().slice(0, 1000),
    };
    if (!uid) {
      const next = sleepRecords.map((r) => (r.id === id ? { ...r, ...payload } : r)).sort((a, b) => b.date.localeCompare(a.date));
      setSleepRecords(next);
      localStorage.setItem('hu2_guest_sleep', JSON.stringify(next));
      return;
    }
    const path = `users/${uid}/sleepRecords/${id}`;
    try {
      await updateDoc(doc(db, path), { ...payload, updatedAt: serverTimestamp() });
      setSleepRecords((prev) => prev.map((r) => (r.id === id ? { ...r, ...payload } : r)).sort((a, b) => b.date.localeCompare(a.date)));
    } catch (e) {
      if (handleSessionExpiry(e)) throw new Error(SESSION_EXPIRED_ERROR);
      handleFirestoreError(e, OperationType.UPDATE, path);
    }
  };

  const deleteSleepRecord = async (id: string) => {
    const uid = getVerifiedUidOrThrow();
    if (!uid) {
      const next = sleepRecords.filter((r) => r.id !== id);
      setSleepRecords(next);
      localStorage.setItem('hu2_guest_sleep', JSON.stringify(next));
      return;
    }
    const path = `users/${uid}/sleepRecords/${id}`;
    try {
      await deleteDoc(doc(db, path));
      setSleepRecords((prev) => prev.filter((r) => r.id !== id));
    } catch (e) {
      if (handleSessionExpiry(e)) throw new Error(SESSION_EXPIRED_ERROR);
      handleFirestoreError(e, OperationType.DELETE, path);
    }
  };

  // --- Mood Records ---
  const addMoodRecord = async (data: Omit<MoodRecord, 'id' | 'userId' | 'createdAt' | 'updatedAt'>) => {
    const uid = getVerifiedUidOrThrow();
    const id = makeId('mood');
    const payload = {
      date: data.date.slice(0, 20),
      mood: data.mood,
      stressLevel: Math.min(5, Math.max(1, Math.round(data.stressLevel))),
      notes: data.notes.trim().slice(0, 1000),
    };
    if (!uid) {
      const next = [{ id, userId: 'guest', ...payload }, ...moodRecords].sort((a, b) => b.date.localeCompare(a.date));
      setMoodRecords(next);
      localStorage.setItem('hu2_guest_mood', JSON.stringify(next));
      return id;
    }
    const path = `users/${uid}/moodRecords/${id}`;
    try {
      await setDoc(doc(db, path), {
        userId: uid,
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setMoodRecords((prev) => [{ id, userId: uid, ...payload }, ...prev].sort((a, b) => b.date.localeCompare(a.date)));
      return id;
    } catch (e) {
      if (handleSessionExpiry(e)) throw new Error(SESSION_EXPIRED_ERROR);
      handleFirestoreError(e, OperationType.CREATE, path);
    }
  };

  const updateMoodRecord = async (id: string, data: Omit<MoodRecord, 'id' | 'userId' | 'createdAt' | 'updatedAt'>) => {
    const uid = getVerifiedUidOrThrow();
    const payload = {
      date: data.date.slice(0, 20),
      mood: data.mood,
      stressLevel: Math.min(5, Math.max(1, Math.round(data.stressLevel))),
      notes: data.notes.trim().slice(0, 1000),
    };
    if (!uid) {
      const next = moodRecords.map((r) => (r.id === id ? { ...r, ...payload } : r)).sort((a, b) => b.date.localeCompare(a.date));
      setMoodRecords(next);
      localStorage.setItem('hu2_guest_mood', JSON.stringify(next));
      return;
    }
    const path = `users/${uid}/moodRecords/${id}`;
    try {
      await updateDoc(doc(db, path), { ...payload, updatedAt: serverTimestamp() });
      setMoodRecords((prev) => prev.map((r) => (r.id === id ? { ...r, ...payload } : r)).sort((a, b) => b.date.localeCompare(a.date)));
    } catch (e) {
      if (handleSessionExpiry(e)) throw new Error(SESSION_EXPIRED_ERROR);
      handleFirestoreError(e, OperationType.UPDATE, path);
    }
  };

  const deleteMoodRecord = async (id: string) => {
    const uid = getVerifiedUidOrThrow();
    if (!uid) {
      const next = moodRecords.filter((r) => r.id !== id);
      setMoodRecords(next);
      localStorage.setItem('hu2_guest_mood', JSON.stringify(next));
      return;
    }
    const path = `users/${uid}/moodRecords/${id}`;
    try {
      await deleteDoc(doc(db, path));
      setMoodRecords((prev) => prev.filter((r) => r.id !== id));
    } catch (e) {
      if (handleSessionExpiry(e)) throw new Error(SESSION_EXPIRED_ERROR);
      handleFirestoreError(e, OperationType.DELETE, path);
    }
  };

  // --- Emergency Contacts ---
  const addEmergencyContact = async (data: Omit<EmergencyContactRecord, 'id' | 'userId' | 'createdAt' | 'updatedAt'>) => {
    const uid = getVerifiedUidOrThrow();
    const id = makeId('ec');
    const payload = {
      name: data.name.trim().slice(0, 120),
      relationship: data.relationship.trim().slice(0, 80),
      phone: data.phone.trim().slice(0, 30),
      isPrimary: Boolean(data.isPrimary),
    };
    if (!uid) {
      const next = [...emergencyContacts, { id, userId: 'guest', ...payload }].sort(
        (a, b) => Number(b.isPrimary) - Number(a.isPrimary)
      );
      setEmergencyContacts(next);
      localStorage.setItem('hu2_guest_contacts', JSON.stringify(next));
      return id;
    }
    const path = `users/${uid}/emergencyContacts/${id}`;
    try {
      await setDoc(doc(db, path), {
        userId: uid,
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setEmergencyContacts((prev) =>
        [...prev, { id, userId: uid, ...payload }].sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary))
      );
      return id;
    } catch (e) {
      if (handleSessionExpiry(e)) throw new Error(SESSION_EXPIRED_ERROR);
      handleFirestoreError(e, OperationType.CREATE, path);
    }
  };

  const updateEmergencyContact = async (id: string, data: Omit<EmergencyContactRecord, 'id' | 'userId' | 'createdAt' | 'updatedAt'>) => {
    const uid = getVerifiedUidOrThrow();
    const payload = {
      name: data.name.trim().slice(0, 120),
      relationship: data.relationship.trim().slice(0, 80),
      phone: data.phone.trim().slice(0, 30),
      isPrimary: Boolean(data.isPrimary),
    };
    if (!uid) {
      const next = emergencyContacts
        .map((c) => (c.id === id ? { ...c, ...payload } : c))
        .sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary));
      setEmergencyContacts(next);
      localStorage.setItem('hu2_guest_contacts', JSON.stringify(next));
      return;
    }
    const path = `users/${uid}/emergencyContacts/${id}`;
    try {
      await updateDoc(doc(db, path), { ...payload, updatedAt: serverTimestamp() });
      setEmergencyContacts((prev) =>
        prev.map((c) => (c.id === id ? { ...c, ...payload } : c)).sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary))
      );
    } catch (e) {
      if (handleSessionExpiry(e)) throw new Error(SESSION_EXPIRED_ERROR);
      handleFirestoreError(e, OperationType.UPDATE, path);
    }
  };

  const deleteEmergencyContact = async (id: string) => {
    const uid = getVerifiedUidOrThrow();
    if (!uid) {
      const next = emergencyContacts.filter((c) => c.id !== id);
      setEmergencyContacts(next);
      localStorage.setItem('hu2_guest_contacts', JSON.stringify(next));
      return;
    }
    const path = `users/${uid}/emergencyContacts/${id}`;
    try {
      await deleteDoc(doc(db, path));
      setEmergencyContacts((prev) => prev.filter((c) => c.id !== id));
    } catch (e) {
      if (handleSessionExpiry(e)) throw new Error(SESSION_EXPIRED_ERROR);
      handleFirestoreError(e, OperationType.DELETE, path);
    }
  };

  // Kept strictly disabled for automatic/cross-account merging to honor guest data isolation.
  const importLegacyLocalData = async () => 0;

  const authMode: AuthMode = !user ? 'guest' : isEmailVerified ? 'authenticated' : 'unverified';
  const sessionKey = `${authMode}_${user?.uid || 'guest'}_${sessionEpoch}`;

  return (
    <HealthDataContext.Provider
      value={{
        user,
        authReady,
        authMode,
        isEmailVerified,
        isSyncing,
        authError,
        clearAuthError,
        sessionKey,
        signUpWithEmail,
        signInWithEmail,
        signInWithGoogle,
        sendPasswordReset,
        resendVerificationEmail,
        refreshEmailVerification,
        logout,
        profile,
        medicalHistory,
        medicalReports,
        appointments,
        medications,
        medicationLogs,
        waterLogs,
        sleepRecords,
        moodRecords,
        emergencyContacts,
        preferredLanguage,
        setPreferredLanguage,
        saveProfile,
        addHistoryRecord,
        updateHistoryRecord,
        deleteHistoryRecord,
        addMedicalReport,
        updateMedicalReportLink,
        deleteMedicalReport,
        addAppointment,
        updateAppointment,
        deleteAppointment,
        addMedication,
        updateMedication,
        deleteMedication,
        toggleMedicationDose,
        addWaterIntake,
        setWaterTarget,
        resetWaterDay,
        addSleepRecord,
        updateSleepRecord,
        deleteSleepRecord,
        addMoodRecord,
        updateMoodRecord,
        deleteMoodRecord,
        addEmergencyContact,
        updateEmergencyContact,
        deleteEmergencyContact,
        hasLegacyLocalData,
        importLegacyLocalData,
        refreshAll,
      }}
    >
      {children}
    </HealthDataContext.Provider>
  );
}

export function useHealthData() {
  const ctx = useContext(HealthDataContext);
  if (!ctx) throw new Error('useHealthData must be used inside HealthDataProvider');
  return ctx;
}
