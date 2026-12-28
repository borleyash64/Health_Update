import React, { useState, useMemo, useEffect } from 'react';
import {
  Activity,
  AlertTriangle,
  Info,
  MapPin,
  Stethoscope,
  Pill,
  MessageSquare,
  Calendar,
  HeartHandshake,
  LayoutDashboard,
  User,
  History,
  FileText,
  Calculator,
  Droplets,
  Moon,
  Smile,
  ShieldAlert,
  LogIn,
  LogOut,
  Search,
  Sparkles,
  Phone,
  ShieldCheck,
  X,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import clsx from 'clsx';

import { Dashboard } from './components/Dashboard';
import { SymptomInput } from './components/SymptomInput';
import { ResultCard } from './components/ResultCard';
import { HealthTips } from './components/HealthTips';
import { MedicineInfo } from './components/MedicineInfo';
import { HealthAssistantChat } from './components/HealthAssistantChat';
import { MedicationTracker } from './components/MedicationTracker';
import { HealthCalculators } from './components/HealthCalculators';
import { NearbyServices } from './components/NearbyServices';
import { PersonalHealthProfile } from './components/PersonalHealthProfile';
import { MedicalHistory } from './components/MedicalHistory';
import { MedicalReportAnalyzer } from './components/MedicalReportAnalyzer';
import { AppointmentsManager } from './components/AppointmentsManager';
import { SleepTracker } from './components/SleepTracker';
import { MentalWellness } from './components/MentalWellness';
import { EmergencyCenter } from './components/EmergencyCenter';
import { AuthModal, AuthModalView } from './components/AuthModal';
import { EmailVerificationGate } from './components/EmailVerificationGate';
import { apiPostJson } from './lib/api';
import { useHealthReminders } from './hooks/useHealthReminders';

import { useHealthData } from './context/HealthDataContext';
import {
  calculateAge,
  Condition,
  EmergencySubTab,
  MainTab,
  MedicineSubTab,
  MyHealthSubTab,
  WellnessSubTab,
} from './types';

export default function App() {
  const {
    user,
    authReady,
    authMode,
    isEmailVerified,
    authError,
    clearAuthError,
    sessionKey,
    logout,
    profile,
    appointments,
    medications,
    medicationLogs,
  } = useHealthData();

  const { activeReminder, dismissReminder } = useHealthReminders(
    appointments,
    medications,
    medicationLogs,
    authMode !== 'unverified'
  );

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalView, setAuthModalView] = useState<AuthModalView>('signin');

  const openAuthModal = (view: AuthModalView) => {
    setAuthModalView(view);
    setAuthModalOpen(true);
  };

  const [activeTab, setActiveTab] = useState<MainTab>('dashboard');
  const [medicineSubTab, setMedicineSubTab] = useState<MedicineSubTab>('info');
  const [myHealthSubTab, setMyHealthSubTab] = useState<MyHealthSubTab>('profile');
  const [wellnessSubTab, setWellnessSubTab] = useState<WellnessSubTab>('bmi');
  const [emergencySubTab, setEmergencySubTab] = useState<EmergencySubTab>('sos');

  // Symptom checker state
  const [conditions, setConditions] = useState<Condition[]>([]);
  const [emergencyWarning, setEmergencyWarning] = useState<string>('');
  const [symptomDisclaimer, setSymptomDisclaimer] = useState<string>('');
  const [includeProfileContext, setIncludeProfileContext] = useState<boolean>(true);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Immediately clear transient symptom results when signing out or switching accounts.
  useEffect(() => {
    setConditions([]);
    setEmergencyWarning('');
    setSymptomDisclaimer('');
    setError(null);
  }, [sessionKey]);

  // Build non-identifying structured profile context for Symptom Checker
  const profileContextObject = useMemo(() => {
    if (!profile) return null;
    const ctx: {
      age?: number;
      gender?: string;
      bloodGroup?: string;
      allergies?: string;
      conditions?: string;
      currentMedications?: string;
    } = {};
    const age = calculateAge(profile.dateOfBirth);
    if (age !== null) ctx.age = age;
    if (profile.gender && profile.gender !== 'prefer_not_to_say') ctx.gender = profile.gender;
    if (profile.bloodGroup?.trim()) ctx.bloodGroup = profile.bloodGroup.trim();
    if (profile.allergies?.trim()) ctx.allergies = profile.allergies.trim();
    if (profile.conditions?.trim()) ctx.conditions = profile.conditions.trim();
    if (profile.currentMedications?.trim()) ctx.currentMedications = profile.currentMedications.trim();
    return Object.keys(ctx).length > 0 ? ctx : null;
  }, [profile]);

  const handleNavigate = (
    tab: MainTab,
    sub?: {
      myhealth?: MyHealthSubTab;
      wellness?: WellnessSubTab;
      medicine?: MedicineSubTab;
      emergency?: EmergencySubTab;
    }
  ) => {
    setActiveTab(tab);
    if (sub?.myhealth) setMyHealthSubTab(sub.myhealth);
    if (sub?.wellness) setWellnessSubTab(sub.wellness);
    if (sub?.medicine) setMedicineSubTab(sub.medicine);
    if (sub?.emergency) setEmergencySubTab(sub.emergency);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleCheckSymptoms = async (symptoms: string) => {
    setIsLoading(true);
    setError(null);
    setConditions([]);
    setEmergencyWarning('');
    setSymptomDisclaimer('');

    try {
      const payload: { symptoms: string; profileContext?: typeof profileContextObject } = { symptoms };
      if (includeProfileContext && profileContextObject) {
        payload.profileContext = profileContextObject;
      }

      const data = await apiPostJson<any>('/api/symptoms', payload);

      if (Array.isArray(data)) {
        setConditions(data);
      } else {
        setConditions(Array.isArray(data?.conditions) ? data.conditions : []);
        setEmergencyWarning(typeof data?.emergencyWarning === 'string' ? data.emergencyWarning : '');
        setSymptomDisclaimer(typeof data?.disclaimer === 'string' ? data.disclaimer : '');
      }
    } catch (err: any) {
      setError(
        err.message || 'An error occurred while checking your symptoms. Please try again.'
      );
      console.error(err);
    } finally {
      setIsLoading(false);
    }
  };

  const tabs: {
    id: MainTab;
    label: string;
    icon: React.ReactNode;
    activeClass: string;
  }[] = [
    { id: 'dashboard', label: 'Dashboard', icon: <LayoutDashboard className="w-4 h-4 shrink-0" />, activeClass: 'tab-active-indigo' },
    { id: 'symptoms', label: 'Symptoms', icon: <Stethoscope className="w-4 h-4 shrink-0" />, activeClass: 'tab-active-indigo' },
    { id: 'assistant', label: 'AI Assistant', icon: <MessageSquare className="w-4 h-4 shrink-0" />, activeClass: 'tab-active-indigo' },
    { id: 'medicine', label: 'Medicine', icon: <Pill className="w-4 h-4 shrink-0" />, activeClass: 'tab-active-blue' },
    { id: 'myhealth', label: 'My Health', icon: <User className="w-4 h-4 shrink-0" />, activeClass: 'tab-active-indigo' },
    { id: 'wellness', label: 'Wellness', icon: <Sparkles className="w-4 h-4 shrink-0" />, activeClass: 'tab-active-teal' },
    { id: 'emergency', label: 'Emergency', icon: <HeartHandshake className="w-4 h-4 shrink-0" />, activeClass: 'tab-active-rose' },
    { id: 'nearby', label: 'Nearby Care', icon: <MapPin className="w-4 h-4 shrink-0" />, activeClass: 'tab-active-teal' },
  ];

  return (
    <div className="min-h-screen page-bg text-slate-900 font-sans relative overflow-x-hidden">
      {/* ── Animated background blobs ──────────────────────────── */}
      <div className="fixed top-[-120px] left-[-80px] w-[480px] h-[480px] bg-indigo-400/15 rounded-full blur-3xl animate-blob pointer-events-none" />
      <div className="fixed top-[10%] right-[-100px] w-[420px] h-[420px] bg-cyan-400/10 rounded-full blur-3xl animate-blob animation-delay-2000 pointer-events-none" />
      <div className="fixed bottom-0 left-[30%] w-[500px] h-[500px] bg-violet-400/10 rounded-full blur-3xl animate-blob animation-delay-4000 pointer-events-none" />
      <div className="fixed bottom-[10%] right-[5%] w-[300px] h-[300px] bg-teal-400/10 rounded-full blur-3xl animate-blob animation-delay-6000 pointer-events-none" />

      {/* ── Sticky Header ──────────────────────────────────────── */}
      <header className="sticky top-0 z-30 glass-card border-b border-white/40 shadow-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-3">
          <button
            onClick={() => handleNavigate('dashboard')}
            className="flex items-center gap-3 text-left cursor-pointer shrink-0"
          >
            <div className="relative w-9 h-9">
              <span className="absolute inset-0 rounded-full bg-indigo-400/30 animate-pulse-ring" />
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 flex items-center justify-center shadow-lg shadow-indigo-500/30 relative">
                <Activity className="w-5 h-5 text-white" />
              </div>
            </div>
            <div>
              <h1 className="text-base font-bold text-gradient-health leading-none">Health Update</h1>
              <p className="text-[10px] text-slate-400 leading-none mt-0.5 hidden sm:block">
                Personal Healthcare Companion
              </p>
            </div>
          </button>

          <div className="flex items-center gap-2 sm:gap-3">
            <div className="hidden lg:flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-amber-50 border border-amber-200/70 text-amber-700 text-[10px] font-semibold shadow-sm">
              <AlertTriangle className="w-3 h-3" />
              For educational use only
            </div>

            <button
              onClick={() => handleNavigate('emergency', { emergency: 'sos' })}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shadow-sm transition-all cursor-pointer shrink-0"
              aria-label="Open Emergency SOS"
            >
              <Phone className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Emergency</span>
              <span>SOS</span>
            </button>

            {authReady && (
              user ? (
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => openAuthModal(isEmailVerified ? 'account' : 'verify')}
                    className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-white/80 hover:bg-white border border-slate-200 text-slate-800 text-xs font-semibold transition-all cursor-pointer shrink-0 max-w-[180px]"
                    title={user.email || user.displayName || 'Account'}
                  >
                    {user.photoURL ? (
                      <img
                        src={user.photoURL}
                        alt={user.displayName || 'Account'}
                        referrerPolicy="no-referrer"
                        className="w-6 h-6 rounded-full border border-indigo-200 object-cover shrink-0"
                      />
                    ) : (
                      <span className="w-6 h-6 rounded-full bg-indigo-100 text-indigo-700 flex items-center justify-center text-[11px] font-bold shrink-0">
                        {(user.displayName || user.email || 'U').charAt(0).toUpperCase()}
                      </span>
                    )}
                    <span className="hidden md:inline truncate">
                      {user.displayName || user.email?.split('@')[0] || 'Account'}
                    </span>
                    {isEmailVerified ? (
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    ) : (
                      <ShieldAlert className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                    )}
                  </button>
                  <button
                    onClick={logout}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/80 hover:bg-slate-100 border border-slate-200 text-slate-700 text-xs font-semibold transition-all cursor-pointer shrink-0"
                    title="Sign Out"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Sign Out</span>
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <span className="hidden xl:inline-flex items-center px-2.5 py-1 rounded-full bg-slate-100 border border-slate-200 text-slate-600 text-[10px] font-semibold">
                    Guest Mode
                  </span>
                  <button
                    onClick={() => openAuthModal('signin')}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shadow-sm transition-all cursor-pointer shrink-0"
                  >
                    <LogIn className="w-3.5 h-3.5" />
                    <span>Sign In</span>
                  </button>
                </div>
              )
            )}
          </div>
        </div>
      </header>

      {/* ── Main Content ───────────────────────────────────────── */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-12 space-y-6 relative z-10">
        {authError && (
          <div className="bg-rose-50/90 border border-rose-200 rounded-2xl p-3.5 flex items-center justify-between gap-2.5 text-rose-800 text-xs shadow-sm">
            <div className="flex items-center gap-2.5">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{authError}</span>
            </div>
            <button
              onClick={clearAuthError}
              aria-label="Dismiss error"
              className="p-1 rounded-lg hover:bg-rose-100 cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {activeReminder && (
          <div className="bg-indigo-50 border border-indigo-200 rounded-2xl p-3.5 flex items-center justify-between gap-2.5 text-indigo-900 text-xs shadow-sm">
            <div className="flex items-center gap-2.5">
              <Calendar className="w-4 h-4 text-indigo-600 shrink-0" />
              <span>
                <strong>{activeReminder.title}</strong> — {activeReminder.detail}{' '}
                <span className="text-indigo-700/80">(In-app reminder while tab is open)</span>
              </span>
            </div>
            <button
              onClick={dismissReminder}
              aria-label="Dismiss reminder"
              className="p-1 rounded-lg hover:bg-indigo-100 cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {authMode === 'unverified' && (activeTab === 'symptoms' || activeTab === 'assistant' || activeTab === 'nearby' || (activeTab === 'medicine' && medicineSubTab === 'info') || (activeTab === 'wellness' && wellnessSubTab === 'bmi')) && (
          <EmailVerificationGate compact onOpenAccount={() => openAuthModal('verify')} />
        )}

        {authMode === 'guest' && (activeTab === 'dashboard' || activeTab === 'myhealth') && (
          <div className="bg-indigo-50/80 border border-indigo-200/70 rounded-2xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-indigo-900 shadow-sm">
            <div className="flex items-center gap-2.5">
              <Info className="w-4 h-4 text-indigo-600 shrink-0" />
              <span>
                You are using <strong>Guest Mode</strong>. Records saved here stay only in this browser and are kept separate from signed-in accounts.
              </span>
            </div>
            <button
              onClick={() => openAuthModal('signup')}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-xl shrink-0 cursor-pointer"
            >
              Create Account
            </button>
          </div>
        )}

        {authMode === 'guest' && (activeTab === 'symptoms' || activeTab === 'assistant' || activeTab === 'nearby' || (activeTab === 'medicine' && medicineSubTab === 'info') || (activeTab === 'myhealth' && myHealthSubTab === 'reports') || (activeTab === 'emergency' && emergencySubTab === 'hospitals')) && (
          <div className="bg-amber-50/90 border border-amber-200 rounded-2xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-amber-900 shadow-sm">
            <div className="flex items-center gap-2.5">
              <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0" />
              <span>
                <strong>Verified account required for AI features.</strong> Guest Mode keeps all local tracking, calculators, first aid, and emergency tools available, but AI requests require signing in with a verified email.
              </span>
            </div>
            <button
              onClick={() => openAuthModal('signin')}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold rounded-xl shrink-0 cursor-pointer"
            >
              Sign In
            </button>
          </div>
        )}

        {/* Mobile disclaimer */}
        <div className="lg:hidden bg-amber-50/80 backdrop-blur-sm border border-amber-200/60 rounded-2xl p-3 flex items-start gap-2.5 text-amber-800 shadow-sm">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <p className="text-xs leading-relaxed">
            For educational use only. Always consult a qualified healthcare professional for medical advice or emergencies.
          </p>
        </div>

        {/* ── 8-Section Main Navigation ──────────────────────── */}
        <nav
          aria-label="Primary health navigation"
          className="flex flex-row overflow-x-auto gap-1.5 glass-card p-1.5 rounded-2xl shadow-md scrollbar-none select-none"
        >
          {tabs.map((tab) => (
            <button
              key={tab.id}
              id={`tab-${tab.id}`}
              onClick={() => setActiveTab(tab.id)}
              className={clsx(
                'flex-1 flex items-center justify-center gap-1.5 py-2.5 px-3 text-[11px] font-semibold rounded-xl transition-all duration-200 shrink-0 cursor-pointer whitespace-nowrap',
                activeTab === tab.id
                  ? tab.activeClass
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/60'
              )}
            >
              {tab.icon}
              <span>{tab.label}</span>
            </button>
          ))}
        </nav>

        {/* ── Tab Content ────────────────────────────────────── */}
        <AnimatePresence mode="wait">
          <motion.div
            key={`${sessionKey}-${activeTab}`}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2, ease: 'easeOut' }}
            className="space-y-6"
          >
            {/* 1. DASHBOARD */}
            {activeTab === 'dashboard' && (
              authMode === 'unverified'
                ? <EmailVerificationGate onOpenAccount={() => openAuthModal('verify')} />
                : <Dashboard onNavigate={handleNavigate} />
            )}

            {/* 2. SYMPTOMS */}
            {activeTab === 'symptoms' && (
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                <div className="lg:col-span-2 space-y-6">
                  <section className="glass-card rounded-3xl p-6 md:p-8 shadow-lg space-y-5">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 flex items-center justify-center shadow-md shadow-indigo-500/25 shrink-0">
                        <Stethoscope className="w-5 h-5 text-white" />
                      </div>
                      <div>
                        <h2 className="text-base font-bold text-slate-900">What are your symptoms?</h2>
                        <p className="text-xs text-slate-500 mt-0.5">
                          Describe how you are feeling for educational possibilities and guidance on seeing a doctor.
                        </p>
                      </div>
                    </div>

                    {profileContextObject && (
                      <label className="flex items-start gap-2.5 bg-indigo-50/70 border border-indigo-100 rounded-2xl p-3 text-xs text-indigo-900 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={includeProfileContext}
                          onChange={(e) => setIncludeProfileContext(e.target.checked)}
                          className="mt-0.5 w-4 h-4 rounded accent-indigo-600"
                        />
                        <span>
                          <strong>Include non-identifying health context</strong> (age, gender, allergies, conditions, current medications — no name or phone number sent).
                        </span>
                      </label>
                    )}

                    <SymptomInput onCheck={handleCheckSymptoms} isLoading={isLoading} />
                  </section>

                  {/* Error */}
                  <AnimatePresence>
                    {error && (
                      <motion.div
                        initial={{ opacity: 0, y: -10 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -10 }}
                        className="bg-red-50/90 backdrop-blur-sm border border-red-200 rounded-2xl p-4 flex items-center gap-3 text-red-800 shadow-sm"
                      >
                        <Info className="w-5 h-5 shrink-0" />
                        <p className="text-sm">{error}</p>
                      </motion.div>
                    )}
                  </AnimatePresence>

                  {/* Emergency Warning Banner */}
                  {emergencyWarning && (
                    <div className="bg-rose-50 border border-rose-300 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-rose-900 shadow-sm">
                      <div className="flex items-start gap-3">
                        <ShieldAlert className="w-6 h-6 text-rose-600 shrink-0 mt-0.5" />
                        <div className="space-y-1">
                          <h3 className="text-sm font-bold">Urgent Warning Signs Detected</h3>
                          <p className="text-xs leading-relaxed text-rose-800">{emergencyWarning}</p>
                        </div>
                      </div>
                      <button
                        onClick={() => handleNavigate('emergency', { emergency: 'sos' })}
                        className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold rounded-xl shrink-0 cursor-pointer"
                      >
                        <Phone className="w-3.5 h-3.5" />
                        Open Emergency SOS
                      </button>
                    </div>
                  )}

                  {/* Results */}
                  <AnimatePresence mode="wait">
                    {conditions.length > 0 && (
                      <motion.div
                        key="results"
                        initial={{ opacity: 0, y: 20 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -20 }}
                        className="space-y-4"
                      >
                        <h3 className="text-lg font-bold text-slate-900 tracking-tight flex items-center gap-2">
                          <span className="w-2 h-2 rounded-full bg-indigo-500 animate-pulse" />
                          Possible Conditions
                        </h3>
                        <div className="space-y-4">
                          {conditions.map((condition, index) => (
                            <ResultCard key={index} condition={condition} />
                          ))}
                        </div>
                        {symptomDisclaimer && (
                          <div className="bg-amber-50/80 border border-amber-200 rounded-2xl p-4 flex items-start gap-2.5 text-xs text-amber-800">
                            <Info className="w-4 h-4 shrink-0 mt-0.5" />
                            <span>{symptomDisclaimer}</span>
                          </div>
                        )}
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>

                {/* Sidebar */}
                <div className="space-y-6">
                  <HealthTips />
                  <div className="glass-card rounded-3xl p-5 shadow-md space-y-3">
                    <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider">Quick Actions</h4>
                    <div className="space-y-2">
                      <button
                        onClick={() => handleNavigate('myhealth', { myhealth: 'reports' })}
                        className="w-full text-left px-3.5 py-2.5 rounded-xl bg-white/80 hover:bg-indigo-50 border border-slate-200 text-xs font-semibold text-slate-700 hover:text-indigo-700 flex items-center gap-2 transition-all cursor-pointer"
                      >
                        <FileText className="w-4 h-4 text-indigo-500" />
                        Analyze a Medical Report
                      </button>
                      <button
                        onClick={() => handleNavigate('nearby')}
                        className="w-full text-left px-3.5 py-2.5 rounded-xl bg-white/80 hover:bg-teal-50 border border-slate-200 text-xs font-semibold text-slate-700 hover:text-teal-700 flex items-center gap-2 transition-all cursor-pointer"
                      >
                        <MapPin className="w-4 h-4 text-teal-500" />
                        Find Nearby Doctors
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* 3. AI ASSISTANT */}
            {activeTab === 'assistant' && <HealthAssistantChat />}

            {/* 4. MEDICINE (Medicine Info + Medication Tracker) */}
            {activeTab === 'medicine' && (
              <div className="space-y-6">
                <div className="flex flex-wrap justify-center gap-2 bg-white/80 border border-slate-200 p-1.5 rounded-2xl w-fit mx-auto shadow-xs">
                  <button
                    onClick={() => setMedicineSubTab('info')}
                    className={clsx(
                      'flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl transition-all cursor-pointer',
                      medicineSubTab === 'info'
                        ? 'bg-blue-600 text-white shadow-sm'
                        : 'text-slate-600 hover:bg-slate-100'
                    )}
                  >
                    <Search className="w-3.5 h-3.5" />
                    Medicine Information
                  </button>
                  <button
                    onClick={() => setMedicineSubTab('tracker')}
                    className={clsx(
                      'flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl transition-all cursor-pointer',
                      medicineSubTab === 'tracker'
                        ? 'bg-blue-600 text-white shadow-sm'
                        : 'text-slate-600 hover:bg-slate-100'
                    )}
                  >
                    <Calendar className="w-3.5 h-3.5" />
                    Medication Tracker
                  </button>
                </div>
                {medicineSubTab === 'info' ? (
                  <MedicineInfo />
                ) : authMode === 'unverified' ? (
                  <EmailVerificationGate onOpenAccount={() => openAuthModal('verify')} />
                ) : (
                  <MedicationTracker />
                )}
              </div>
            )}

            {/* 5. MY HEALTH (Profile + History + Reports + Appointments) */}
            {activeTab === 'myhealth' && (
              <div className="space-y-6">
                <div className="flex flex-wrap justify-center gap-2 bg-white/80 border border-slate-200 p-1.5 rounded-2xl w-fit mx-auto shadow-xs">
                  {[
                    { id: 'profile', label: 'Personal Profile', icon: User },
                    { id: 'history', label: 'Medical History', icon: History },
                    { id: 'reports', label: 'Medical Reports', icon: FileText },
                    { id: 'appointments', label: 'Appointments', icon: Calendar },
                  ].map((sub) => {
                    const Icon = sub.icon;
                    return (
                      <button
                        key={sub.id}
                        onClick={() => setMyHealthSubTab(sub.id as MyHealthSubTab)}
                        className={clsx(
                          'flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl transition-all cursor-pointer',
                          myHealthSubTab === sub.id
                            ? 'bg-indigo-600 text-white shadow-sm'
                            : 'text-slate-600 hover:bg-slate-100'
                        )}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        {sub.label}
                      </button>
                    );
                  })}
                </div>
                {authMode === 'unverified' ? (
                  <EmailVerificationGate onOpenAccount={() => openAuthModal('verify')} />
                ) : (
                  <>
                    {myHealthSubTab === 'profile' && <PersonalHealthProfile />}
                    {myHealthSubTab === 'history' && <MedicalHistory />}
                    {myHealthSubTab === 'reports' && <MedicalReportAnalyzer />}
                    {myHealthSubTab === 'appointments' && <AppointmentsManager />}
                  </>
                )}
              </div>
            )}

            {/* 6. WELLNESS (BMI + Water + Sleep + Mental Wellness) */}
            {activeTab === 'wellness' && (
              <div className="space-y-6">
                <div className="flex flex-wrap justify-center gap-2 bg-white/80 border border-slate-200 p-1.5 rounded-2xl w-fit mx-auto shadow-xs">
                  {[
                    { id: 'bmi', label: 'BMI Calculator', icon: Calculator },
                    { id: 'water', label: 'Water Tracker', icon: Droplets },
                    { id: 'sleep', label: 'Sleep Tracker', icon: Moon },
                    { id: 'mental', label: 'Mental Wellness', icon: Smile },
                  ].map((sub) => {
                    const Icon = sub.icon;
                    return (
                      <button
                        key={sub.id}
                        onClick={() => setWellnessSubTab(sub.id as WellnessSubTab)}
                        className={clsx(
                          'flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl transition-all cursor-pointer',
                          wellnessSubTab === sub.id
                            ? 'bg-teal-600 text-white shadow-sm'
                            : 'text-slate-600 hover:bg-slate-100'
                        )}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        {sub.label}
                      </button>
                    );
                  })}
                </div>
                {wellnessSubTab === 'bmi' && (
                  <HealthCalculators
                    activeCalc="bmi"
                    onCalcChange={(calc) => setWellnessSubTab(calc)}
                    showSwitcher={false}
                  />
                )}
                {wellnessSubTab === 'water' && (
                  authMode === 'unverified'
                    ? <EmailVerificationGate onOpenAccount={() => openAuthModal('verify')} />
                    : (
                      <HealthCalculators
                        activeCalc="water"
                        onCalcChange={(calc) => setWellnessSubTab(calc)}
                        showSwitcher={false}
                      />
                    )
                )}
                {wellnessSubTab === 'sleep' && (
                  authMode === 'unverified' ? <EmailVerificationGate onOpenAccount={() => openAuthModal('verify')} /> : <SleepTracker />
                )}
                {wellnessSubTab === 'mental' && (
                  authMode === 'unverified' ? <EmailVerificationGate onOpenAccount={() => openAuthModal('verify')} /> : <MentalWellness />
                )}
              </div>
            )}

            {/* 7. EMERGENCY */}
            {activeTab === 'emergency' && (
              <EmergencyCenter
                subTab={emergencySubTab}
                onSubTabChange={setEmergencySubTab}
              />
            )}

            {/* 8. NEARBY CARE */}
            {activeTab === 'nearby' && <NearbyServices />}
          </motion.div>
        </AnimatePresence>
      </main>

      {/* ── Footer ─────────────────────────────────────────────── */}
      <footer className="relative z-10 mt-6 border-t border-white/50 glass-card">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-7">
          <div className="flex flex-col md:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-2.5">
              <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-indigo-500 to-violet-600 flex items-center justify-center">
                <Activity className="w-4 h-4 text-white" />
              </div>
              <span className="text-sm font-bold text-gradient-health">Health Update</span>
            </div>
            <p className="text-xs text-slate-500 text-center max-w-md">
              Educational healthcare companion only — not a substitute for professional medical diagnosis, advice, or emergency services.
            </p>
            <div className="text-center md:text-right space-y-0.5">
              <p className="text-xs text-slate-400">© 2026 Health Update · MIT License</p>
              <p className="text-xs font-semibold text-gradient-health">Made with ❤️ by Yash Borle</p>
            </div>
          </div>
        </div>
      </footer>
      <AuthModal
        open={authModalOpen}
        initialView={authModalView}
        onClose={() => setAuthModalOpen(false)}
      />
    </div>
  );
}
