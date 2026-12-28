import React, { useState, useEffect } from 'react';
import {
  User,
  Save,
  ShieldCheck,
  HeartPulse,
  PhoneCall,
  CheckCircle2,
  AlertCircle,
  Ruler,
  Scale,
  Droplet,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { useHealthData } from '../context/HealthDataContext';
import { calculateAge, calculateBmi, calculateProfileCompletion, HealthProfile, LanguageCode } from '../types';

export function PersonalHealthProfile() {
  const { profile, saveProfile, user, preferredLanguage } = useHealthData();

  const [form, setForm] = useState({
    fullName: '',
    dateOfBirth: '',
    gender: '' as HealthProfile['gender'],
    bloodGroup: '' as HealthProfile['bloodGroup'],
    heightCm: '',
    weightKg: '',
    allergies: '',
    conditions: '',
    surgeries: '',
    currentMedications: '',
    emergencyContactName: '',
    emergencyContactPhone: '',
    waterTargetMl: '2500',
    preferredLanguage: preferredLanguage as LanguageCode,
  });

  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (profile) {
      setForm({
        fullName: profile.fullName || '',
        dateOfBirth: profile.dateOfBirth || '',
        gender: profile.gender || '',
        bloodGroup: profile.bloodGroup || '',
        heightCm: profile.heightCm > 0 ? String(profile.heightCm) : '',
        weightKg: profile.weightKg > 0 ? String(profile.weightKg) : '',
        allergies: profile.allergies || '',
        conditions: profile.conditions || '',
        surgeries: profile.surgeries || '',
        currentMedications: profile.currentMedications || '',
        emergencyContactName: profile.emergencyContactName || '',
        emergencyContactPhone: profile.emergencyContactPhone || '',
        waterTargetMl: String(profile.waterTargetMl || 2500),
        preferredLanguage: profile.preferredLanguage || preferredLanguage,
      });
    }
  }, [profile, preferredLanguage]);

  const previewAge = calculateAge(form.dateOfBirth);
  const heightNum = Number(form.heightCm) || 0;
  const weightNum = Number(form.weightKg) || 0;
  const previewBmi = calculateBmi(heightNum, weightNum);

  const completionPreview = calculateProfileCompletion({
    userId: user?.uid || 'guest',
    fullName: form.fullName,
    dateOfBirth: form.dateOfBirth,
    gender: form.gender,
    bloodGroup: form.bloodGroup,
    heightCm: heightNum,
    weightKg: weightNum,
    allergies: form.allergies,
    conditions: form.conditions,
    surgeries: form.surgeries,
    currentMedications: form.currentMedications,
    emergencyContactName: form.emergencyContactName,
    emergencyContactPhone: form.emergencyContactPhone,
    waterTargetMl: Number(form.waterTargetMl) || 2500,
    preferredLanguage: form.preferredLanguage,
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavedMsg('');
    setErrorMsg('');

    if (form.heightCm && (heightNum < 30 || heightNum > 300)) {
      setErrorMsg('Please enter a valid height between 30 cm and 300 cm.');
      return;
    }
    if (form.weightKg && (weightNum < 2 || weightNum > 500)) {
      setErrorMsg('Please enter a valid weight between 2 kg and 500 kg.');
      return;
    }
    const targetMl = Number(form.waterTargetMl) || 2500;
    if (targetMl < 500 || targetMl > 10000) {
      setErrorMsg('Water target must be between 500 ml and 10,000 ml.');
      return;
    }
    if (form.dateOfBirth) {
      const dob = new Date(form.dateOfBirth + 'T00:00:00');
      if (Number.isNaN(dob.getTime()) || dob > new Date()) {
        setErrorMsg('Please enter a valid date of birth in the past.');
        return;
      }
    }
    if (form.emergencyContactPhone && !/^[+\d\s\-()]{3,30}$/.test(form.emergencyContactPhone.trim())) {
      setErrorMsg('Please enter a valid emergency contact phone number.');
      return;
    }

    setSaving(true);
    try {
      await saveProfile({
        fullName: form.fullName,
        dateOfBirth: form.dateOfBirth,
        gender: form.gender,
        bloodGroup: form.bloodGroup,
        heightCm: heightNum,
        weightKg: weightNum,
        allergies: form.allergies,
        conditions: form.conditions,
        surgeries: form.surgeries,
        currentMedications: form.currentMedications,
        emergencyContactName: form.emergencyContactName,
        emergencyContactPhone: form.emergencyContactPhone,
        waterTargetMl: targetMl,
        preferredLanguage: form.preferredLanguage,
      });
      setSavedMsg(
        user
          ? 'Health profile saved securely to your private cloud account.'
          : 'Health profile saved locally on this device. Sign in to sync securely across devices.'
      );
    } catch (err: any) {
      setErrorMsg('Unable to save profile right now. Please try again.');
      console.error(err);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header + Completion */}
      <div className="glass-card rounded-3xl p-6 md:p-8 shadow-lg">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-indigo-500 to-violet-600 flex items-center justify-center text-white shadow-md shadow-indigo-500/25 shrink-0">
              <User className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-slate-900">My Health Profile</h2>
              <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                Keep your essential health details ready for emergencies and personalized educational context.
              </p>
            </div>
          </div>

          <div className="min-w-[210px] bg-white/70 border border-slate-100 rounded-2xl p-4 space-y-2">
            <div className="flex items-center justify-between text-xs font-semibold">
              <span className="text-slate-600">Profile Completion</span>
              <span className="text-indigo-600">{completionPreview}%</span>
            </div>
            <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden">
              <motion.div
                className="h-full bg-gradient-to-r from-indigo-500 to-teal-500 rounded-full"
                initial={{ width: 0 }}
                animate={{ width: `${completionPreview}%` }}
                transition={{ duration: 0.4 }}
              />
            </div>
            <p className="text-[11px] text-slate-400">All fields are optional — skip anything you prefer.</p>
          </div>
        </div>

        {/* Live Summary Chips */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-6">
          <div className="bg-indigo-50/60 border border-indigo-100 rounded-2xl p-3.5">
            <span className="text-[11px] font-medium text-indigo-700 flex items-center gap-1.5">
              <User className="w-3.5 h-3.5" /> Calculated Age
            </span>
            <p className="text-lg font-bold text-slate-900 mt-1">{previewAge !== null ? `${previewAge} yrs` : '—'}</p>
          </div>
          <div className="bg-rose-50/60 border border-rose-100 rounded-2xl p-3.5">
            <span className="text-[11px] font-medium text-rose-700 flex items-center gap-1.5">
              <Droplet className="w-3.5 h-3.5" /> Blood Group
            </span>
            <p className="text-lg font-bold text-slate-900 mt-1">{form.bloodGroup || '—'}</p>
          </div>
          <div className="bg-teal-50/60 border border-teal-100 rounded-2xl p-3.5">
            <span className="text-[11px] font-medium text-teal-700 flex items-center gap-1.5">
              <Ruler className="w-3.5 h-3.5" /> Height / Weight
            </span>
            <p className="text-base font-bold text-slate-900 mt-1">
              {heightNum > 0 ? `${heightNum} cm` : '—'} · {weightNum > 0 ? `${weightNum} kg` : '—'}
            </p>
          </div>
          <div className="bg-violet-50/60 border border-violet-100 rounded-2xl p-3.5">
            <span className="text-[11px] font-medium text-violet-700 flex items-center gap-1.5">
              <Scale className="w-3.5 h-3.5" /> Current BMI
            </span>
            <p className="text-lg font-bold text-slate-900 mt-1">{previewBmi !== null ? previewBmi : '—'}</p>
          </div>
        </div>
      </div>

      {/* Feedback */}
      <AnimatePresence>
        {savedMsg && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className="bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-2xl p-4 flex items-center gap-3 text-sm"
          >
            <CheckCircle2 className="w-5 h-5 shrink-0" />
            <span>{savedMsg}</span>
          </motion.div>
        )}
        {errorMsg && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className="bg-rose-50 border border-rose-200 text-rose-800 rounded-2xl p-4 flex items-center gap-3 text-sm"
          >
            <AlertCircle className="w-5 h-5 shrink-0" />
            <span>{errorMsg}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Form */}
      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Personal Information */}
        <section className="glass-card rounded-3xl p-6 md:p-8 shadow-md space-y-5">
          <h3 className="text-base font-bold text-slate-900 flex items-center gap-2 border-b border-slate-100 pb-3">
            <User className="w-4 h-4 text-indigo-600" />
            Personal Information
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div className="space-y-1.5">
              <label htmlFor="profile-name" className="text-xs font-semibold text-slate-700">
                Full Name
              </label>
              <input
                id="profile-name"
                type="text"
                maxLength={120}
                value={form.fullName}
                onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                placeholder="e.g., Asha Kulkarni"
                className="w-full px-4 py-3 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="profile-dob" className="text-xs font-semibold text-slate-700">
                Date of Birth
              </label>
              <input
                id="profile-dob"
                type="date"
                value={form.dateOfBirth}
                onChange={(e) => setForm({ ...form, dateOfBirth: e.target.value })}
                className="w-full px-4 py-3 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="profile-gender" className="text-xs font-semibold text-slate-700">
                Gender (optional)
              </label>
              <select
                id="profile-gender"
                value={form.gender}
                onChange={(e) => setForm({ ...form, gender: e.target.value as HealthProfile['gender'] })}
                className="w-full px-4 py-3 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value="">Skip / Not specified</option>
                <option value="female">Female</option>
                <option value="male">Male</option>
                <option value="non_binary">Non-binary</option>
                <option value="prefer_not_to_say">Prefer not to say</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="profile-blood" className="text-xs font-semibold text-slate-700">
                Blood Group
              </label>
              <select
                id="profile-blood"
                value={form.bloodGroup}
                onChange={(e) => setForm({ ...form, bloodGroup: e.target.value as HealthProfile['bloodGroup'] })}
                className="w-full px-4 py-3 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value="">Select blood group</option>
                {['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-', 'Unknown'].map((bg) => (
                  <option key={bg} value={bg}>
                    {bg}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="profile-height" className="text-xs font-semibold text-slate-700">
                Height (cm)
              </label>
              <input
                id="profile-height"
                type="number"
                min={30}
                max={300}
                step="0.5"
                value={form.heightCm}
                onChange={(e) => setForm({ ...form, heightCm: e.target.value })}
                placeholder="e.g., 168"
                className="w-full px-4 py-3 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="profile-weight" className="text-xs font-semibold text-slate-700">
                Current Weight (kg)
              </label>
              <input
                id="profile-weight"
                type="number"
                min={2}
                max={500}
                step="0.1"
                value={form.weightKg}
                onChange={(e) => setForm({ ...form, weightKg: e.target.value })}
                placeholder="e.g., 64"
                className="w-full px-4 py-3 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="profile-water" className="text-xs font-semibold text-slate-700">
                Daily Water Target (ml)
              </label>
              <input
                id="profile-water"
                type="number"
                min={500}
                max={10000}
                step={100}
                value={form.waterTargetMl}
                onChange={(e) => setForm({ ...form, waterTargetMl: e.target.value })}
                className="w-full px-4 py-3 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="profile-lang" className="text-xs font-semibold text-slate-700">
                Preferred Assistant Language
              </label>
              <select
                id="profile-lang"
                value={form.preferredLanguage}
                onChange={(e) => setForm({ ...form, preferredLanguage: e.target.value as LanguageCode })}
                className="w-full px-4 py-3 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value="en">English</option>
                <option value="hi">Hindi (हिन्दी)</option>
                <option value="mr">Marathi (मराठी)</option>
              </select>
            </div>
          </div>
        </section>

        {/* Health Information */}
        <section className="glass-card rounded-3xl p-6 md:p-8 shadow-md space-y-5">
          <h3 className="text-base font-bold text-slate-900 flex items-center gap-2 border-b border-slate-100 pb-3">
            <HeartPulse className="w-4 h-4 text-rose-500" />
            Health Information
          </h3>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="space-y-1.5">
              <label htmlFor="profile-allergies" className="text-xs font-semibold text-slate-700">
                Known Allergies
              </label>
              <textarea
                id="profile-allergies"
                rows={3}
                maxLength={600}
                value={form.allergies}
                onChange={(e) => setForm({ ...form, allergies: e.target.value })}
                placeholder="e.g., Penicillin, peanuts, dust (or 'None known')"
                className="w-full px-4 py-3 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="profile-conditions" className="text-xs font-semibold text-slate-700">
                Existing Medical Conditions
              </label>
              <textarea
                id="profile-conditions"
                rows={3}
                maxLength={800}
                value={form.conditions}
                onChange={(e) => setForm({ ...form, conditions: e.target.value })}
                placeholder="e.g., Asthma, hypertension, type 2 diabetes"
                className="w-full px-4 py-3 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="profile-surgeries" className="text-xs font-semibold text-slate-700">
                Previous Surgeries
              </label>
              <textarea
                id="profile-surgeries"
                rows={3}
                maxLength={800}
                value={form.surgeries}
                onChange={(e) => setForm({ ...form, surgeries: e.target.value })}
                placeholder="e.g., Appendectomy (2019)"
                className="w-full px-4 py-3 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="profile-meds" className="text-xs font-semibold text-slate-700">
                Current Medications Summary
              </label>
              <textarea
                id="profile-meds"
                rows={3}
                maxLength={800}
                value={form.currentMedications}
                onChange={(e) => setForm({ ...form, currentMedications: e.target.value })}
                placeholder="e.g., Vitamin D3, Metformin"
                className="w-full px-4 py-3 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>
        </section>

        {/* Emergency Contact */}
        <section className="glass-card rounded-3xl p-6 md:p-8 shadow-md space-y-5">
          <h3 className="text-base font-bold text-slate-900 flex items-center gap-2 border-b border-slate-100 pb-3">
            <PhoneCall className="w-4 h-4 text-teal-600" />
            Primary Emergency Contact
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div className="space-y-1.5">
              <label htmlFor="profile-ec-name" className="text-xs font-semibold text-slate-700">
                Emergency Contact Name
              </label>
              <input
                id="profile-ec-name"
                type="text"
                maxLength={120}
                value={form.emergencyContactName}
                onChange={(e) => setForm({ ...form, emergencyContactName: e.target.value })}
                placeholder="e.g., Rajesh Kulkarni"
                className="w-full px-4 py-3 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="profile-ec-phone" className="text-xs font-semibold text-slate-700">
                Emergency Contact Phone
              </label>
              <input
                id="profile-ec-phone"
                type="tel"
                maxLength={30}
                value={form.emergencyContactPhone}
                onChange={(e) => setForm({ ...form, emergencyContactPhone: e.target.value })}
                placeholder="e.g., +91 98765 43210"
                className="w-full px-4 py-3 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>
        </section>

        {/* Privacy Notice + Submit */}
        <div className="glass-card rounded-3xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3 text-xs text-slate-600 max-w-xl">
            <ShieldCheck className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              {user
                ? 'Your profile is strictly private to your signed-in account. Optional health context (never your name or phone number) may be used when you ask the Symptom Checker or AI Assistant for tailored education.'
                : 'You are currently in local device mode. Sign in with Google at the top of the page to protect and sync your records across devices.'}
            </p>
          </div>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center justify-center gap-2 px-6 py-3 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold rounded-xl shadow-md hover:shadow-lg transition-all disabled:opacity-60 cursor-pointer shrink-0"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Saving...' : 'Save Profile'}
          </button>
        </div>
      </form>
    </div>
  );
}
