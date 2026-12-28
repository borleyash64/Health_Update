import React, { useEffect, useMemo, useState } from 'react';
import { Smile, Wind, PhoneCall, Trash2, HeartHandshake, Play, Pause, Sparkles } from 'lucide-react';
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip } from 'recharts';
import { motion } from 'motion/react';
import { useHealthData } from '../context/HealthDataContext';
import { getUserFriendlyError } from '../lib/api';
import { getTodayDateStr, MoodRecord, MoodType } from '../types';
import { ConfirmDialog } from './ConfirmDialog';

const MOOD_OPTIONS: { value: MoodType; label: string; emoji: string; score: number }[] = [
  { value: 'happy', label: 'Happy', emoji: '😊', score: 5 },
  { value: 'calm', label: 'Calm', emoji: '😌', score: 4 },
  { value: 'neutral', label: 'Neutral', emoji: '😐', score: 3 },
  { value: 'tired', label: 'Tired', emoji: '😴', score: 2 },
  { value: 'sad', label: 'Sad', emoji: '😔', score: 2 },
  { value: 'stressed', label: 'Stressed', emoji: '😣', score: 1 },
  { value: 'anxious', label: 'Anxious', emoji: '😟', score: 1 },
];

const POSITIVE_REMINDERS = [
  'Small steady steps count as real progress.',
  'Pause for three slow breaths whenever your shoulders feel tense.',
  'Rest is a meaningful part of caring for your health.',
  'Reaching out to a trusted friend or family member is a strength.',
];

const RELAXATION_SUGGESTIONS = [
  'Take a 10-minute gentle walk without checking your phone.',
  'Try the 4-4-6-2 slow breathing cycle below for two minutes.',
  'Stretch your neck, shoulders, and wrists while sitting comfortably.',
  'Drink a glass of water and step near natural daylight if possible.',
];

export function MentalWellness() {
  const { moodRecords, addMoodRecord, deleteMoodRecord } = useHealthData();
  const [mood, setMood] = useState<MoodType>('calm');
  const [stressLevel, setStressLevel] = useState(2);
  const [notes, setNotes] = useState('');
  const [date, setDate] = useState(getTodayDateStr());
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<MoodRecord | null>(null);

  // Breathing exercise state (4s inhale -> 4s hold -> 6s exhale -> 2s rest)
  const [breathingActive, setBreathingActive] = useState(false);
  const [breathPhase, setBreathPhase] = useState<'Inhale' | 'Hold' | 'Exhale' | 'Rest'>('Inhale');
  const [breathTick, setBreathTick] = useState(4);

  useEffect(() => {
    if (!breathingActive) return;
    const sequence: { phase: 'Inhale' | 'Hold' | 'Exhale' | 'Rest'; secs: number }[] = [
      { phase: 'Inhale', secs: 4 },
      { phase: 'Hold', secs: 4 },
      { phase: 'Exhale', secs: 6 },
      { phase: 'Rest', secs: 2 },
    ];
    let phaseIdx = 0;
    let remaining = sequence[0].secs;
    setBreathPhase(sequence[0].phase);
    setBreathTick(remaining);

    const timer = window.setInterval(() => {
      remaining -= 1;
      if (remaining <= 0) {
        phaseIdx = (phaseIdx + 1) % sequence.length;
        remaining = sequence[phaseIdx].secs;
        setBreathPhase(sequence[phaseIdx].phase);
      }
      setBreathTick(remaining);
    }, 1000);

    return () => window.clearInterval(timer);
  }, [breathingActive]);

  const reminderIndex = new Date().getDate() % POSITIVE_REMINDERS.length;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSaving(true);
    try {
      await addMoodRecord({ date, mood, stressLevel, notes });
      setNotes('');
    } catch (err) {
      setErrorMsg(getUserFriendlyError(err, 'Could not save your mood check-in. Please try again.'));
    } finally {
      setSaving(false);
    }
  };

  const chartData = useMemo(() => {
    return moodRecords
      .slice(0, 14)
      .reverse()
      .map((r) => {
        const meta = MOOD_OPTIONS.find((m) => m.value === r.mood);
        return {
          date: r.date.slice(5),
          moodScore: meta?.score || 3,
          stress: r.stressLevel,
        };
      });
  }, [moodRecords]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="glass-card rounded-3xl p-6 md:p-8 shadow-lg space-y-4">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-teal-500 to-indigo-500 flex items-center justify-center text-white shadow-md shrink-0">
            <Smile className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-xl font-bold text-slate-900">Mental Wellness</h2>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
              Track daily mood and stress, practice guided breathing, and explore gentle relaxation habits.
            </p>
          </div>
        </div>

        {/* Daily Positive Reminder */}
        <div className="bg-teal-50/70 border border-teal-200/60 rounded-2xl p-4 flex items-center gap-3 text-sm text-teal-900">
          <Sparkles className="w-4 h-4 text-teal-600 shrink-0" />
          <p className="font-medium">{POSITIVE_REMINDERS[reminderIndex]}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Daily Check-in Form */}
        <form onSubmit={handleSave} className="lg:col-span-2 glass-card rounded-3xl p-6 md:p-8 shadow-md space-y-5">
          <h3 className="text-base font-bold text-slate-900">Daily Mood & Stress Check-in</h3>

        {errorMsg && (
          <div className="bg-rose-50 border border-rose-200 rounded-xl p-3 text-xs text-rose-800">
            {errorMsg}
          </div>
        )}

          <div className="space-y-2">
            <label className="text-xs font-semibold text-slate-700">How are you feeling?</label>
            <div className="grid grid-cols-4 sm:grid-cols-7 gap-2">
              {MOOD_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setMood(opt.value)}
                  className={`flex flex-col items-center justify-center p-2.5 rounded-2xl border text-xs font-semibold transition-all cursor-pointer ${
                    mood === opt.value
                      ? 'bg-teal-50 border-teal-400 text-teal-800 shadow-xs'
                      : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <span className="text-xl">{opt.emoji}</span>
                  <span className="mt-1 text-[10px]">{opt.label}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <label htmlFor="mood-stress" className="text-xs font-semibold text-slate-700">
                Stress Level: {stressLevel} / 5
              </label>
              <input
                id="mood-stress"
                type="range"
                min={1}
                max={5}
                value={stressLevel}
                onChange={(e) => setStressLevel(Number(e.target.value))}
                className="w-full accent-teal-600"
              />
              <div className="flex justify-between text-[10px] text-slate-400">
                <span>1 Very Low</span>
                <span>3 Moderate</span>
                <span>5 Very High</span>
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="mood-date" className="text-xs font-semibold text-slate-700">
                Date
              </label>
              <input
                id="mood-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-sm"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="mood-notes" className="text-xs font-semibold text-slate-700">
              Reflection Notes (optional)
            </label>
            <textarea
              id="mood-notes"
              rows={2}
              maxLength={1000}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="What affected your energy or mood today?"
              className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            className="px-6 py-2.5 bg-teal-600 hover:bg-teal-700 text-white text-sm font-semibold rounded-xl shadow-sm cursor-pointer disabled:opacity-60"
          >
            {saving ? 'Saving...' : 'Save Check-in'}
          </button>
        </form>

        {/* Guided Breathing Exercise */}
        <div className="glass-card rounded-3xl p-6 shadow-md flex flex-col items-center justify-between text-center space-y-5">
          <div className="space-y-1">
            <h3 className="text-base font-bold text-slate-900 flex items-center justify-center gap-2">
              <Wind className="w-4 h-4 text-teal-600" />
              Guided Breathing
            </h3>
            <p className="text-xs text-slate-500">4-4-6-2 Calm Rhythm</p>
          </div>

          <div className="relative w-36 h-36 flex items-center justify-center">
            <motion.div
              animate={{
                scale: breathingActive
                  ? breathPhase === 'Inhale'
                    ? 1.25
                    : breathPhase === 'Hold'
                      ? 1.25
                      : 0.9
                  : 1,
              }}
              transition={{ duration: breathPhase === 'Exhale' ? 4 : 2.5, ease: 'easeInOut' }}
              className="w-28 h-28 rounded-full bg-gradient-to-br from-teal-400/40 to-indigo-400/40 border-2 border-teal-400 flex flex-col items-center justify-center"
            >
              <span className="text-sm font-bold text-slate-900">{breathingActive ? breathPhase : 'Ready'}</span>
              <span className="text-2xl font-extrabold text-teal-700">{breathingActive ? breathTick : '—'}</span>
            </motion.div>
          </div>

          <button
            type="button"
            onClick={() => setBreathingActive((a) => !a)}
            className={`inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-xl text-white transition-all cursor-pointer ${
              breathingActive ? 'bg-slate-700 hover:bg-slate-800' : 'bg-teal-600 hover:bg-teal-700'
            }`}
          >
            {breathingActive ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
            {breathingActive ? 'Pause' : 'Start Breathing'}
          </button>
        </div>
      </div>

      {/* Mood & Stress History Chart + Relaxation */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 glass-card rounded-3xl p-6 shadow-md space-y-4">
          <h3 className="text-sm font-bold text-slate-900">Mood & Stress History</h3>
          {chartData.length > 0 ? (
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartData}>
                  <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                  <YAxis domain={[1, 5]} ticks={[1, 2, 3, 4, 5]} tick={{ fontSize: 11 }} width={28} />
                  <Tooltip />
                  <Line type="monotone" dataKey="moodScore" name="Mood (1-5)" stroke="#14b8a6" strokeWidth={2.5} dot={{ r: 3 }} />
                  <Line type="monotone" dataKey="stress" name="Stress (1-5)" stroke="#f43f5e" strokeWidth={2} strokeDasharray="4 4" dot={{ r: 3 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-44 flex items-center justify-center bg-slate-50/70 rounded-2xl border border-slate-100 text-xs text-slate-500">
              Log your mood check-ins to visualize patterns over time.
            </div>
          )}
        </div>

        <div className="glass-card rounded-3xl p-6 shadow-md space-y-3">
          <h3 className="text-sm font-bold text-slate-900">Relaxation Suggestions</h3>
          <ul className="space-y-2 text-xs text-slate-600 list-disc pl-4 leading-relaxed">
            {RELAXATION_SUGGESTIONS.map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ul>
        </div>
      </div>

      {/* Recent Logs */}
      {moodRecords.length > 0 && (
        <div className="glass-card rounded-3xl p-6 shadow-md space-y-3">
          <h3 className="text-base font-bold text-slate-900">Recent Check-ins</h3>
          <div className="space-y-2.5">
            {moodRecords.slice(0, 10).map((rec) => {
              const meta = MOOD_OPTIONS.find((m) => m.value === rec.mood);
              return (
                <div key={rec.id} className="bg-white/80 border border-slate-100 rounded-2xl p-4 flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-lg">{meta?.emoji}</span>
                      <span className="text-sm font-bold text-slate-900 capitalize">{rec.mood}</span>
                      <span className="text-xs text-slate-500">· Stress {rec.stressLevel}/5 · {rec.date}</span>
                    </div>
                    {rec.notes && <p className="text-xs text-slate-600 mt-1">{rec.notes}</p>}
                  </div>
                  <button
                    onClick={() => setDeleteTarget(rec)}
                    aria-label="Delete mood record"
                    className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Safety & Support Notice */}
      <div className="bg-indigo-50/80 border border-indigo-200 rounded-3xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <HeartHandshake className="w-5 h-5 text-indigo-600 shrink-0 mt-0.5" />
          <div className="text-xs text-indigo-950 space-y-1 leading-relaxed">
            <p className="font-bold">Wellness Tracking — Not a Mental Health Diagnosis</p>
            <p>
              This tool supports personal reflection and does not diagnose mental health conditions or replace a licensed professional. If you are in immediate distress or feel unsafe, please talk with a trusted person or contact human crisis support right away.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2 shrink-0">
          <a
            href="tel:14416"
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-xl"
          >
            <PhoneCall className="w-3.5 h-3.5" />
            Tele-MANAS: 14416 (IN)
          </a>
          <a
            href="tel:112"
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold rounded-xl"
          >
            <PhoneCall className="w-3.5 h-3.5" />
            Emergency: 112
          </a>
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Mood Record"
        message={`Remove the mood check-in from ${deleteTarget?.date || ''}?`}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (deleteTarget) {
            try {
              setErrorMsg('');
              await deleteMoodRecord(deleteTarget.id);
            } catch (err) {
              setErrorMsg(getUserFriendlyError(err, 'Could not delete this mood check-in. Please try again.'));
            }
          }
          setDeleteTarget(null);
        }}
      />
    </div>
  );
}
