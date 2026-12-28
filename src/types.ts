export type LanguageCode = 'en' | 'hi' | 'mr';

export type MainTab =
  | 'dashboard'
  | 'symptoms'
  | 'assistant'
  | 'medicine'
  | 'myhealth'
  | 'wellness'
  | 'emergency'
  | 'nearby';

export type MyHealthSubTab = 'profile' | 'history' | 'reports' | 'appointments';
export type WellnessSubTab = 'bmi' | 'water' | 'sleep' | 'mental';
export type MedicineSubTab = 'info' | 'tracker';
export type EmergencySubTab = 'sos' | 'firstaid' | 'contacts' | 'hospitals';

export interface Condition {
  condition: string;
  description: string;
  riskLevel: 'Low' | 'Medium' | 'High';
  basicAdvice: string;
  whenToSeeDoctor: string;
}

export interface SymptomCheckResponse {
  conditions: Condition[];
  emergencyWarning?: string;
  disclaimer?: string;
}

export interface HealthProfile {
  userId: string;
  fullName: string;
  dateOfBirth: string;
  gender: '' | 'female' | 'male' | 'non_binary' | 'prefer_not_to_say';
  bloodGroup: '' | 'A+' | 'A-' | 'B+' | 'B-' | 'AB+' | 'AB-' | 'O+' | 'O-' | 'Unknown';
  heightCm: number;
  weightKg: number;
  allergies: string;
  conditions: string;
  surgeries: string;
  currentMedications: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
  waterTargetMl: number;
  preferredLanguage: LanguageCode;
  createdAt?: any;
  updatedAt?: any;
}

export type HistoryCategory =
  | 'illness'
  | 'condition'
  | 'surgery'
  | 'hospital_visit'
  | 'allergy'
  | 'report'
  | 'vaccination'
  | 'event';

export interface MedicalHistoryRecord {
  id: string;
  userId: string;
  title: string;
  category: HistoryCategory;
  date: string;
  provider: string;
  notes: string;
  linkedReportId: string;
  createdAt?: any;
  updatedAt?: any;
}

export type LabStatus = 'within_range' | 'below_range' | 'above_range' | 'unable_to_determine';

export interface LabResultItem {
  testName: string;
  value: string;
  unit: string;
  referenceRange: string;
  status: LabStatus;
  explanation: string;
}

export interface MedicalReportRecord {
  id: string;
  userId: string;
  title: string;
  reportType: string;
  reportDate: string;
  fileName: string;
  imageQualityNote: string;
  summary: string;
  disclaimer: string;
  results: LabResultItem[];
  doctorQuestions: string[];
  linkedHistoryId: string;
  createdAt?: any;
  updatedAt?: any;
}

export type AppointmentStatus = 'upcoming' | 'completed' | 'cancelled';

export interface AppointmentRecord {
  id: string;
  userId: string;
  doctorName: string;
  clinicName: string;
  date: string;
  time: string;
  purpose: string;
  notes: string;
  contact: string;
  status: AppointmentStatus;
  reminderEnabled: boolean;
  createdAt?: any;
  updatedAt?: any;
}

export type MedicationFrequency = 'daily' | 'weekly' | 'as_needed';

export interface MedicationRecord {
  id: string;
  userId: string;
  name: string;
  dosage: string;
  frequency: MedicationFrequency;
  morning: boolean;
  afternoon: boolean;
  evening: boolean;
  night: boolean;
  notes: string;
  reminderTime: string;
  createdAt?: any;
  updatedAt?: any;
}

export interface MedicationLogRecord {
  date: string;
  userId: string;
  takenKeys: string[];
  updatedAt?: any;
}

export interface WaterEntry {
  id: string;
  amount: number;
  time: string;
}

export interface WaterDayRecord {
  date: string;
  userId: string;
  totalMl: number;
  targetMl: number;
  entries: WaterEntry[];
  updatedAt?: any;
}

export type SleepQuality = 'poor' | 'fair' | 'good' | 'excellent';

export interface SleepRecord {
  id: string;
  userId: string;
  date: string;
  sleepTime: string;
  wakeTime: string;
  durationMinutes: number;
  quality: SleepQuality;
  notes: string;
  createdAt?: any;
  updatedAt?: any;
}

export type MoodType = 'happy' | 'calm' | 'neutral' | 'sad' | 'stressed' | 'anxious' | 'tired';

export interface MoodRecord {
  id: string;
  userId: string;
  date: string;
  mood: MoodType;
  stressLevel: number;
  notes: string;
  createdAt?: any;
  updatedAt?: any;
}

export interface EmergencyContactRecord {
  id: string;
  userId: string;
  name: string;
  relationship: string;
  phone: string;
  isPrimary: boolean;
  createdAt?: any;
  updatedAt?: any;
}

export interface PlaceLink {
  uri?: string;
  title?: string;
  reviewSnippets?: string[];
}

export function calculateAge(dob: string): number | null {
  if (!dob) return null;
  const birth = new Date(dob + 'T00:00:00');
  if (Number.isNaN(birth.getTime())) return null;
  const today = new Date();
  let age = today.getFullYear() - birth.getFullYear();
  const m = today.getMonth() - birth.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < birth.getDate())) {
    age -= 1;
  }
  return age >= 0 && age <= 130 ? age : null;
}

export function calculateProfileCompletion(profile: HealthProfile | null): number {
  if (!profile) return 0;
  const checks = [
    Boolean(profile.fullName?.trim()),
    Boolean(profile.dateOfBirth?.trim()),
    Boolean(profile.bloodGroup?.trim()),
    profile.heightCm > 0,
    profile.weightKg > 0,
    Boolean(profile.allergies?.trim()),
    Boolean(profile.conditions?.trim()),
    Boolean(profile.emergencyContactName?.trim()),
    Boolean(profile.emergencyContactPhone?.trim()),
  ];
  const filled = checks.filter(Boolean).length;
  return Math.round((filled / checks.length) * 100);
}

export function calculateBmi(heightCm: number, weightKg: number): number | null {
  if (!(heightCm > 0) || !(weightKg > 0)) return null;
  const hm = heightCm / 100;
  return parseFloat((weightKg / (hm * hm)).toFixed(1));
}

export function getTodayDateStr(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function formatDuration(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  return `${h}h ${m}m`;
}
