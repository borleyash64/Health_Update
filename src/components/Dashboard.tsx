import React, { useMemo, useState } from 'react';
import {
  Activity,
  Calendar,
  Droplets,
  FileText,
  History,
  Loader2,
  Moon,
  Pill,
  ShieldAlert,
  Smile,
  Sparkles,
  User,
  ArrowRight,
  DownloadCloud,
  CheckCircle2,
  Stethoscope,
} from 'lucide-react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip } from 'recharts';
import { useHealthData } from '../context/HealthDataContext';
import { apiPostJson } from '../lib/api';
import {
  calculateAge,
  calculateBmi,
  calculateProfileCompletion,
  formatDuration,
  getTodayDateStr,
  MainTab,
  MyHealthSubTab,
  WellnessSubTab,
  MedicineSubTab,
  EmergencySubTab,
} from '../types';

interface DashboardProps {
  onNavigate: (
    tab: MainTab,
    sub?: {
      myhealth?: MyHealthSubTab;
      wellness?: WellnessSubTab;
      medicine?: MedicineSubTab;
      emergency?: EmergencySubTab;
    }
  ) => void;
}

interface AiInsights {
  summary: string;
  highlights: string[];
  suggestions: string[];
}

export function Dashboard({ onNavigate }: DashboardProps) {
  const {
    user,
    profile,
    medications,
    medicationLogs,
    waterLogs,
    sleepRecords,
    moodRecords,
    appointments,
    medicalReports,
    medicalHistory,
    hasLegacyLocalData,
    importLegacyLocalData,
  } = useHealthData();

  const [insights, setInsights] = useState<AiInsights | null>(null);
  const [insightsLoading, setInsightsLoading] = useState(false);
  const [insightsError, setInsightsError] = useState<string | null>(null);
  const [importMsg, setImportMsg] = useState<string | null>(null);

  const todayStr = getTodayDateStr();
  const completion = calculateProfileCompletion(profile);
  const age = profile?.dateOfBirth ? calculateAge(profile.dateOfBirth) : null;
  const bmi = profile ? calculateBmi(profile.heightCm, profile.weightKg) : null;

  // Today's medications
  const todayDoses = useMemo(() => {
    const doses: { key: string; name: string; dosage: string; time: string; taken: boolean }[] = [];
    const takenSet = new Set(medicationLogs[todayStr] || []);
    medications.forEach((m) => {
      (['morning', 'afternoon', 'evening', 'night'] as const).forEach((t) => {
        if (m[t]) {
          const key = `${m.id}-${t}`;
          doses.push({ key, name: m.name, dosage: m.dosage, time: t, taken: takenSet.has(key) });
        }
      });
    });
    return doses;
  }, [medications, medicationLogs, todayStr]);

  const takenCount = todayDoses.filter((d) => d.taken).length;

  // Today's water
  const todayWater = waterLogs[todayStr];
  const waterTotal = todayWater?.totalMl || 0;
  const waterTarget = todayWater?.targetMl || profile?.waterTargetMl || 2500;

  // Last 7 days chart data (real recorded data only)
  const last7Days = useMemo(() => {
    const days: { date: string; label: string; waterMl: number; sleepHours: number }[] = [];
    for (let i = 6; i >= 0; i -= 1) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      const key = `${y}-${m}-${day}`;
      const sleepForDay = sleepRecords.filter((s) => s.date === key);
      const sleepMins = sleepForDay.reduce((acc, s) => acc + s.durationMinutes, 0);
      days.push({
        date: key,
        label: d.toLocaleDateString(undefined, { weekday: 'short' }),
        waterMl: waterLogs[key]?.totalMl || 0,
        sleepHours: sleepMins > 0 ? Number((sleepMins / 60).toFixed(1)) : 0,
      });
    }
    return days;
  }, [waterLogs, sleepRecords]);

  const latestSleep = sleepRecords[0] || null;
  const latestMood = moodRecords[0] || null;
  const upcomingAppointments = useMemo(
    () =>
      appointments
        .filter((a) => a.status === 'upcoming' && a.date >= todayStr)
        .sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`)),
    [appointments, todayStr]
  );

  const hasAnyWaterChart = last7Days.some((d) => d.waterMl > 0);
  const hasAnySleepChart = last7Days.some((d) => d.sleepHours > 0);

  const handleGenerateInsights = async () => {
    setInsightsLoading(true);
    setInsightsError(null);
    try {
      const waterLoggedDays = last7Days.filter((d) => d.waterMl > 0);
      const sleepLoggedDays = last7Days.filter((d) => d.sleepHours > 0);
      const avgWater = waterLoggedDays.length
        ? Math.round(waterLoggedDays.reduce((a, b) => a + b.waterMl, 0) / waterLoggedDays.length)
        : null;
      const avgSleep = sleepLoggedDays.length
        ? Number((sleepLoggedDays.reduce((a, b) => a + b.sleepHours, 0) / sleepLoggedDays.length).toFixed(1))
        : null;

      const data = await apiPostJson<AiInsights>('/api/insights', {
        stats: {
          water: { daysLogged: waterLoggedDays.length, avgMl: avgWater, todayMl: waterTotal, targetMl: waterTarget },
          sleep: { daysLogged: sleepLoggedDays.length, avgHours: avgSleep },
          medication: { scheduledToday: todayDoses.length, takenToday: takenCount },
          mood: {
            totalLogged: moodRecords.length,
            latestMood: latestMood?.mood || null,
            latestStressLevel: latestMood?.stressLevel || null,
          },
          upcomingAppointments: upcomingAppointments.length,
        },
      });
      setInsights(data);
    } catch (err: any) {
      setInsightsError(err.message || 'Unable to generate insights right now.');
    } finally {
      setInsightsLoading(false);
    }
  };

  const handleImportLegacy = async () => {
    const count = await importLegacyLocalData();
    setImportMsg(`Imported ${count} item${count === 1 ? '' : 's'} from this browser into your account.`);
  };

  return (
    <div className="space-y-6">
      {/* Welcome / Personal Overview Hero Card */}
      <section className="glass-card rounded-3xl p-6 md:p-8 shadow-lg relative overflow-hidden">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-3 max-w-xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-50 border border-indigo-200/60 text-indigo-700 text-xs font-semibold">
              <Activity className="w-3.5 h-3.5" />
              Personal Health Dashboard
            </div>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 leading-tight">
              {profile?.fullName
                ? `Welcome back, ${profile.fullName.split(' ')[0]}`
                : user?.displayName
                  ? `Welcome, ${user.displayName.split(' ')[0]}`
                  : 'Your Personal Health Overview'}
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Track everyday wellness, review medical reports, stay on top of medications and appointments, and access emergency help anytime.
            </p>
            <div className="flex flex-wrap gap-2.5 pt-1">
              <button
                onClick={() => onNavigate('symptoms')}
                className="inline-flex items-center gap-2 px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-xl shadow-sm transition-all cursor-pointer"
              >
                <Stethoscope className="w-4 h-4" />
                Check Symptoms
              </button>
              <button
                onClick={() => onNavigate('myhealth', { myhealth: 'reports' })}
                className="inline-flex items-center gap-2 px-4 py-2.5 bg-white hover:bg-slate-50 text-slate-800 border border-slate-200 text-xs font-semibold rounded-xl shadow-sm transition-all cursor-pointer"
              >
                <FileText className="w-4 h-4 text-indigo-600" />
                Analyze Report
              </button>
              <button
                onClick={() => onNavigate('emergency', { emergency: 'sos' })}
                className="inline-flex items-center gap-2 px-4 py-2.5 bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold rounded-xl shadow-sm transition-all cursor-pointer"
              >
                <ShieldAlert className="w-4 h-4" />
                Emergency SOS
              </button>
            </div>
          </div>

          {/* Personal Overview KPI strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 gap-3 lg:min-w-[300px]">
            <button
              onClick={() => onNavigate('myhealth', { myhealth: 'profile' })}
              className="text-left bg-white/80 hover:bg-white border border-slate-100 rounded-2xl p-4 shadow-sm transition-all cursor-pointer"
            >
              <span className="text-[11px] font-medium text-slate-500 flex items-center gap-1.5">
                <User className="w-3.5 h-3.5 text-indigo-500" /> Profile
              </span>
              <p className="text-xl font-bold text-slate-900 mt-1">{completion}%</p>
              <span className="text-[10px] text-indigo-600 font-medium">
                {age !== null ? `Age ${age}` : 'Complete profile'}
              </span>
            </button>
            <button
              onClick={() => onNavigate('wellness', { wellness: 'bmi' })}
              className="text-left bg-white/80 hover:bg-white border border-slate-100 rounded-2xl p-4 shadow-sm transition-all cursor-pointer"
            >
              <span className="text-[11px] font-medium text-slate-500 flex items-center gap-1.5">
                <Activity className="w-3.5 h-3.5 text-violet-500" /> BMI / Weight
              </span>
              <p className="text-xl font-bold text-slate-900 mt-1">{bmi !== null ? bmi : '—'}</p>
              <span className="text-[10px] text-slate-500">
                {profile && profile.weightKg > 0 ? `${profile.weightKg} kg` : 'Add height & weight'}
              </span>
            </button>
          </div>
        </div>
      </section>

      {/* Legacy Import Banner */}
      {user && hasLegacyLocalData && !importMsg && (
        <div className="bg-blue-50 border border-blue-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm text-blue-900">
          <div className="flex items-center gap-3">
            <DownloadCloud className="w-5 h-5 text-blue-600 shrink-0" />
            <p className="text-xs sm:text-sm">
              We found previous medication or water records saved on this browser. Would you like to copy them into your private cloud account?
            </p>
          </div>
          <button
            onClick={handleImportLegacy}
            className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-xl shrink-0 cursor-pointer"
          >
            Import Records
          </button>
        </div>
      )}
      {importMsg && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 flex items-center gap-2.5 text-sm text-emerald-800">
          <CheckCircle2 className="w-5 h-5 shrink-0" />
          <span>{importMsg}</span>
        </div>
      )}

      {/* Today's Health Grid */}
      <section className="space-y-3">
        <h3 className="text-base font-bold text-slate-900 px-1">Today's Health</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <button
            onClick={() => onNavigate('medicine', { medicine: 'tracker' })}
            className="glass-card rounded-2xl p-5 text-left hover:shadow-md transition-all cursor-pointer space-y-2"
          >
            <div className="flex items-center justify-between">
              <span className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
                <Pill className="w-4.5 h-4.5" />
              </span>
              <ArrowRight className="w-4 h-4 text-slate-400" />
            </div>
            <p className="text-xs font-medium text-slate-500">Medication Schedule</p>
            <p className="text-2xl font-bold text-slate-900">
              {todayDoses.length > 0 ? `${takenCount}/${todayDoses.length}` : '0'}
            </p>
            <p className="text-[11px] text-slate-500">
              {todayDoses.length > 0 ? 'doses logged today' : 'No medications added yet'}
            </p>
          </button>

          <button
            onClick={() => onNavigate('wellness', { wellness: 'water' })}
            className="glass-card rounded-2xl p-5 text-left hover:shadow-md transition-all cursor-pointer space-y-2"
          >
            <div className="flex items-center justify-between">
              <span className="w-9 h-9 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center">
                <Droplets className="w-4.5 h-4.5" />
              </span>
              <ArrowRight className="w-4 h-4 text-slate-400" />
            </div>
            <p className="text-xs font-medium text-slate-500">Water Intake</p>
            <p className="text-2xl font-bold text-slate-900">{waterTotal} ml</p>
            <p className="text-[11px] text-slate-500">Target: {waterTarget} ml</p>
          </button>

          <button
            onClick={() => onNavigate('wellness', { wellness: 'sleep' })}
            className="glass-card rounded-2xl p-5 text-left hover:shadow-md transition-all cursor-pointer space-y-2"
          >
            <div className="flex items-center justify-between">
              <span className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
                <Moon className="w-4.5 h-4.5" />
              </span>
              <ArrowRight className="w-4 h-4 text-slate-400" />
            </div>
            <p className="text-xs font-medium text-slate-500">Latest Sleep</p>
            <p className="text-2xl font-bold text-slate-900">
              {latestSleep ? formatDuration(latestSleep.durationMinutes) : '—'}
            </p>
            <p className="text-[11px] text-slate-500 capitalize">
              {latestSleep ? `${latestSleep.quality} · ${latestSleep.date}` : 'Log your sleep to track'}
            </p>
          </button>

          <button
            onClick={() => onNavigate('wellness', { wellness: 'mental' })}
            className="glass-card rounded-2xl p-5 text-left hover:shadow-md transition-all cursor-pointer space-y-2"
          >
            <div className="flex items-center justify-between">
              <span className="w-9 h-9 rounded-xl bg-teal-50 text-teal-600 flex items-center justify-center">
                <Smile className="w-4.5 h-4.5" />
              </span>
              <ArrowRight className="w-4 h-4 text-slate-400" />
            </div>
            <p className="text-xs font-medium text-slate-500">Latest Mood</p>
            <p className="text-2xl font-bold text-slate-900 capitalize">{latestMood ? latestMood.mood : '—'}</p>
            <p className="text-[11px] text-slate-500">
              {latestMood ? `Stress ${latestMood.stressLevel}/5 · ${latestMood.date}` : 'Add a daily mood check-in'}
            </p>
          </button>
        </div>
      </section>

      {/* Upcoming + Recent Records */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="glass-card rounded-3xl p-6 shadow-md space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Calendar className="w-4 h-4 text-indigo-600" />
              Upcoming Appointments
            </h3>
            <button
              onClick={() => onNavigate('myhealth', { myhealth: 'appointments' })}
              className="text-xs font-semibold text-indigo-600 hover:underline cursor-pointer"
            >
              Manage
            </button>
          </div>
          {upcomingAppointments.length === 0 ? (
            <div className="bg-slate-50/80 border border-slate-100 rounded-2xl p-6 text-center space-y-2">
              <p className="text-xs text-slate-500">No upcoming doctor appointments recorded.</p>
              <button
                onClick={() => onNavigate('myhealth', { myhealth: 'appointments' })}
                className="text-xs font-semibold text-indigo-600 hover:underline cursor-pointer"
              >
                Add an appointment
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              {upcomingAppointments.slice(0, 3).map((apt) => (
                <div key={apt.id} className="bg-white/80 border border-slate-100 rounded-2xl p-4 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">{apt.doctorName}</p>
                    <p className="text-xs text-slate-500">{apt.clinicName || apt.purpose || 'Scheduled visit'}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-xs font-bold text-indigo-600">{apt.date}</p>
                    <p className="text-[11px] text-slate-500">{apt.time || 'Time TBD'}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="glass-card rounded-3xl p-6 shadow-md space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <History className="w-4 h-4 text-violet-600" />
              Recent Records & Reports
            </h3>
            <button
              onClick={() => onNavigate('myhealth', { myhealth: 'history' })}
              className="text-xs font-semibold text-indigo-600 hover:underline cursor-pointer"
            >
              View all
            </button>
          </div>
          {medicalReports.length === 0 && medicalHistory.length === 0 ? (
            <div className="bg-slate-50/80 border border-slate-100 rounded-2xl p-6 text-center space-y-2">
              <p className="text-xs text-slate-500">No medical reports or history entries recorded yet.</p>
              <div className="flex justify-center gap-4">
                <button
                  onClick={() => onNavigate('myhealth', { myhealth: 'reports' })}
                  className="text-xs font-semibold text-indigo-600 hover:underline cursor-pointer"
                >
                  Analyze a report
                </button>
                <button
                  onClick={() => onNavigate('myhealth', { myhealth: 'history' })}
                  className="text-xs font-semibold text-violet-600 hover:underline cursor-pointer"
                >
                  Add history entry
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-2.5">
              {medicalReports.slice(0, 2).map((rep) => (
                <div key={rep.id} className="bg-white/80 border border-slate-100 rounded-2xl p-4 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <FileText className="w-4 h-4 text-indigo-600 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 truncate">{rep.title}</p>
                      <p className="text-xs text-slate-500 truncate">{rep.reportType}</p>
                    </div>
                  </div>
                  <span className="text-[11px] text-slate-400 shrink-0">{rep.reportDate || 'Report'}</span>
                </div>
              ))}
              {medicalHistory.slice(0, 2).map((h) => (
                <div key={h.id} className="bg-white/80 border border-slate-100 rounded-2xl p-4 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <History className="w-4 h-4 text-violet-600 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 truncate">{h.title}</p>
                      <p className="text-xs text-slate-500 capitalize">{h.category.replace('_', ' ')}</p>
                    </div>
                  </div>
                  <span className="text-[11px] text-slate-400 shrink-0">{h.date}</span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Weekly Charts (strictly actual recorded data) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="glass-card rounded-3xl p-6 shadow-md space-y-4">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Droplets className="w-4 h-4 text-sky-600" />
            7-Day Water Intake (ml)
          </h3>
          {hasAnyWaterChart ? (
            <div className="h-52 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={last7Days}>
                  <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} width={42} />
                  <Tooltip />
                  <Bar dataKey="waterMl" name="Water (ml)" fill="#3b82f6" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-44 flex flex-col items-center justify-center bg-slate-50/70 rounded-2xl border border-slate-100 text-center p-4 space-y-2">
              <Droplets className="w-8 h-8 text-slate-300" />
              <p className="text-xs text-slate-500">No water logs recorded in the past 7 days.</p>
              <button
                onClick={() => onNavigate('wellness', { wellness: 'water' })}
                className="text-xs font-semibold text-blue-600 hover:underline cursor-pointer"
              >
                Open Water Tracker
              </button>
            </div>
          )}
        </section>

        <section className="glass-card rounded-3xl p-6 shadow-md space-y-4">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Moon className="w-4 h-4 text-indigo-600" />
            7-Day Sleep Duration (hours)
          </h3>
          {hasAnySleepChart ? (
            <div className="h-52 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={last7Days}>
                  <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} width={32} />
                  <Tooltip />
                  <Bar dataKey="sleepHours" name="Sleep (hrs)" fill="#6366f1" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-44 flex flex-col items-center justify-center bg-slate-50/70 rounded-2xl border border-slate-100 text-center p-4 space-y-2">
              <Moon className="w-8 h-8 text-slate-300" />
              <p className="text-xs text-slate-500">No sleep records logged in the past 7 days.</p>
              <button
                onClick={() => onNavigate('wellness', { wellness: 'sleep' })}
                className="text-xs font-semibold text-indigo-600 hover:underline cursor-pointer"
              >
                Open Sleep Tracker
              </button>
            </div>
          )}
        </section>
      </div>

      {/* AI Health Insights */}
      <section className="glass-card rounded-3xl p-6 md:p-8 shadow-md space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-indigo-600" />
              AI Health Insights
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Educational wellness summary generated strictly from your recorded numbers (no name or contact details sent).
            </p>
          </div>
          <button
            onClick={handleGenerateInsights}
            disabled={insightsLoading}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-xl shadow-sm transition-all disabled:opacity-60 cursor-pointer shrink-0"
          >
            {insightsLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            {insightsLoading ? 'Analyzing...' : 'Generate Insights'}
          </button>
        </div>

        {insightsError && (
          <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-xl p-3">{insightsError}</p>
        )}

        {insights && (
          <div className="bg-indigo-50/50 border border-indigo-100 rounded-2xl p-5 space-y-4">
            <p className="text-sm text-slate-800 leading-relaxed">{insights.summary}</p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {insights.highlights.length > 0 && (
                <div className="space-y-1.5">
                  <h4 className="text-xs font-bold text-indigo-800 uppercase tracking-wide">Highlights</h4>
                  <ul className="space-y-1.5 text-xs text-slate-700 list-disc pl-4">
                    {insights.highlights.map((h, i) => (
                      <li key={i}>{h}</li>
                    ))}
                  </ul>
                </div>
              )}
              {insights.suggestions.length > 0 && (
                <div className="space-y-1.5">
                  <h4 className="text-xs font-bold text-teal-800 uppercase tracking-wide">Everyday Suggestions</h4>
                  <ul className="space-y-1.5 text-xs text-slate-700 list-disc pl-4">
                    {insights.suggestions.map((s, i) => (
                      <li key={i}>{s}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
