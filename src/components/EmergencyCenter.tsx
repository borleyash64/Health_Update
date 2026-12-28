import React, { useState } from 'react';
import {
  ShieldAlert,
  Phone,
  MapPin,
  Plus,
  Trash2,
  Edit2,
  CheckCircle2,
  Copy,
  AlertTriangle,
  HeartHandshake,
  Hospital,
  Star,
} from 'lucide-react';
import { useHealthData } from '../context/HealthDataContext';
import { getUserFriendlyError } from '../lib/api';
import { EmergencyContactRecord, EmergencySubTab } from '../types';
import { ConfirmDialog } from './ConfirmDialog';
import { FirstAidGuides } from './FirstAidGuides';
import { NearbyServices } from './NearbyServices';
import { EmailVerificationGate } from './EmailVerificationGate';

interface EmergencyCenterProps {
  subTab: EmergencySubTab;
  onSubTabChange: (tab: EmergencySubTab) => void;
}

export function EmergencyCenter({ subTab, onSubTabChange }: EmergencyCenterProps) {
  const {
    authMode,
    profile,
    emergencyContacts,
    addEmergencyContact,
    updateEmergencyContact,
    deleteEmergencyContact,
  } = useHealthData();

  const [locationPreview, setLocationPreview] = useState<{ lat: number; lng: number } | null>(null);
  const [locationError, setLocationError] = useState('');
  const [locLoading, setLocLoading] = useState(false);
  const [manualAddress, setManualAddress] = useState('');
  const [confirmShare, setConfirmShare] = useState(false);
  const [copiedMsg, setCopiedMsg] = useState('');

  // Personal emergency contacts form
  const [editingId, setEditingId] = useState<string | null>(null);
  const [contactForm, setContactForm] = useState({ name: '', relationship: '', phone: '', isPrimary: false });
  const [contactErr, setContactErr] = useState('');
  const [contactSaving, setContactSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<EmergencyContactRecord | null>(null);

  const handleRequestLocation = () => {
    setLocationError('');
    setConfirmShare(false);
    setCopiedMsg('');
    if (!navigator.geolocation) {
      setLocationError('Geolocation is not supported in this browser. Please enter your address manually below.');
      return;
    }
    setLocLoading(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocationPreview({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setLocLoading(false);
      },
      () => {
        setLocationError('Location permission denied or unavailable. Use the manual address field below as a fallback.');
        setLocLoading(false);
      }
    );
  };

  const mapsLink = locationPreview
    ? `https://www.google.com/maps?q=${locationPreview.lat.toFixed(6)},${locationPreview.lng.toFixed(6)}`
    : '';

  const shareMessage = locationPreview
    ? `Emergency! I need help. My current location: ${mapsLink}${profile?.bloodGroup ? ` | Blood Group: ${profile.bloodGroup}` : ''}`
    : manualAddress.trim()
      ? `Emergency! I need help. My location: ${manualAddress.trim()}${profile?.bloodGroup ? ` | Blood Group: ${profile.bloodGroup}` : ''}`
      : '';

  const handleCopyShareMessage = async () => {
    if (!shareMessage) return;
    try {
      await navigator.clipboard.writeText(shareMessage);
      setCopiedMsg('Emergency message copied to clipboard. You can paste and send it in SMS or WhatsApp.');
      setConfirmShare(false);
    } catch {
      setCopiedMsg('Could not copy automatically. Please select and copy the message shown above.');
    }
  };

  const handleSaveContact = async (e: React.FormEvent) => {
    e.preventDefault();
    setContactErr('');
    if (!contactForm.name.trim() || !contactForm.phone.trim()) {
      setContactErr('Please enter both name and phone number.');
      return;
    }
    if (!/^[+\d\s\-()]{3,30}$/.test(contactForm.phone.trim())) {
      setContactErr('Please enter a valid phone number.');
      return;
    }
    setContactSaving(true);
    try {
      if (editingId) {
        await updateEmergencyContact(editingId, contactForm);
      } else {
        await addEmergencyContact(contactForm);
      }
      setContactForm({ name: '', relationship: '', phone: '', isPrimary: false });
      setEditingId(null);
    } catch (err) {
      setContactErr(getUserFriendlyError(err, 'Could not save this emergency contact. Please try again.'));
    } finally {
      setContactSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Sub-navigation */}
      <div className="flex flex-wrap justify-center gap-2 bg-white/80 border border-slate-200 p-1.5 rounded-2xl w-fit mx-auto shadow-xs">
        {[
          { id: 'sos', label: 'Emergency SOS', icon: ShieldAlert },
          { id: 'contacts', label: 'Emergency Contacts', icon: Phone },
          { id: 'firstaid', label: 'First Aid', icon: HeartHandshake },
          { id: 'hospitals', label: 'Nearby Hospitals', icon: Hospital },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              onClick={() => onSubTabChange(item.id as EmergencySubTab)}
              className={`flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl transition-all cursor-pointer ${
                subTab === item.id ? 'bg-rose-600 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {item.label}
            </button>
          );
        })}
      </div>

      {subTab === 'sos' && (
        <div className="space-y-6">
          {/* SOS Direct Calling Banner */}
          <div className="bg-slate-900 text-white rounded-3xl p-6 md:p-8 shadow-xl relative overflow-hidden space-y-6">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
              <div className="space-y-2 max-w-xl">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-500/20 text-rose-300 border border-rose-500/30 text-xs font-semibold">
                  <ShieldAlert className="w-3.5 h-3.5" />
                  Emergency Center
                </span>
                <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight">Direct Emergency Calling</h2>
                <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                  Tapping a button below opens your device's phone dialer directly. This app does <strong>not</strong> place calls or send alerts automatically.
                </p>
              </div>
              <a
                href="tel:112"
                className="flex flex-col items-center justify-center w-36 h-36 rounded-full bg-rose-600 hover:bg-rose-500 shadow-lg shadow-rose-600/40 transition-all shrink-0 mx-auto md:mx-0"
              >
                <Phone className="w-8 h-8 mb-1" />
                <span className="text-xl font-extrabold tracking-wide">SOS 112</span>
                <span className="text-[10px] opacity-90">Tap to dial</span>
              </a>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <a
                href="tel:112"
                className="bg-white/10 hover:bg-white/15 border border-white/15 rounded-2xl p-4 transition-all"
              >
                <p className="text-lg font-extrabold">112</p>
                <p className="text-xs font-semibold text-rose-300">National Emergency (India)</p>
                <p className="text-[11px] text-slate-300 mt-1">Police, Fire & Ambulance (ERSS)</p>
              </a>
              <a
                href="tel:108"
                className="bg-white/10 hover:bg-white/15 border border-white/15 rounded-2xl p-4 transition-all"
              >
                <p className="text-lg font-extrabold">108</p>
                <p className="text-xs font-semibold text-emerald-300">Ambulance Service (India)</p>
                <p className="text-[11px] text-slate-300 mt-1">Emergency medical transport where available</p>
              </a>
              <a
                href="tel:911"
                className="bg-white/10 hover:bg-white/15 border border-white/15 rounded-2xl p-4 transition-all"
              >
                <p className="text-lg font-extrabold">911</p>
                <p className="text-xs font-semibold text-sky-300">Emergency (US / Canada)</p>
                <p className="text-[11px] text-slate-300 mt-1">Immediate emergency response</p>
              </a>
            </div>
          </div>

          {/* Personal Emergency Contact Quick Dial */}
          {(profile?.emergencyContactPhone || emergencyContacts.length > 0) && (
            <div className="glass-card rounded-3xl p-6 shadow-md space-y-3">
              <h3 className="text-sm font-bold text-slate-900">Your Emergency Contact Shortcuts</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {profile?.emergencyContactPhone && (
                  <a
                    href={`tel:${profile.emergencyContactPhone}`}
                    className="bg-rose-50/70 hover:bg-rose-50 border border-rose-200 rounded-2xl p-4 flex items-center justify-between gap-3 transition-all"
                  >
                    <div>
                      <p className="text-sm font-bold text-slate-900">{profile.emergencyContactName || 'Profile Contact'}</p>
                      <p className="text-xs text-rose-700 font-semibold">{profile.emergencyContactPhone}</p>
                    </div>
                    <Phone className="w-5 h-5 text-rose-600 shrink-0" />
                  </a>
                )}
                {emergencyContacts.map((c) => (
                  <a
                    key={c.id}
                    href={`tel:${c.phone}`}
                    className="bg-white/85 hover:bg-rose-50 border border-slate-200 hover:border-rose-200 rounded-2xl p-4 flex items-center justify-between gap-3 transition-all"
                  >
                    <div>
                      <p className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                        {c.isPrimary && <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-400" />}
                        {c.name}
                      </p>
                      <p className="text-xs text-slate-600">{c.relationship ? `${c.relationship} · ` : ''}{c.phone}</p>
                    </div>
                    <Phone className="w-5 h-5 text-rose-600 shrink-0" />
                  </a>
                ))}
              </div>
            </div>
          )}

          {/* Optional Location Sharing (explicit preview + confirmation required) */}
          <div className="glass-card rounded-3xl p-6 md:p-8 shadow-md space-y-5">
            <div>
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <MapPin className="w-4 h-4 text-rose-600" />
                Prepare Location Message (Optional)
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                We will ask for browser permission before reading your coordinates, show your location for review first, and never send anything silently.
              </p>
            </div>

            <div className="flex flex-wrap gap-3">
              <button
                onClick={handleRequestLocation}
                disabled={locLoading}
                className="inline-flex items-center gap-2 px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-xl cursor-pointer disabled:opacity-60"
              >
                <MapPin className="w-4 h-4" />
                {locLoading ? 'Getting Location...' : 'Preview My Location'}
              </button>
              <button
                onClick={() => onSubTabChange('hospitals')}
                className="inline-flex items-center gap-2 px-4 py-2.5 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-xl cursor-pointer"
              >
                <Hospital className="w-4 h-4 text-rose-500" />
                Find Nearby Hospitals
              </button>
            </div>

            {locationError && (
              <div className="bg-amber-50 border border-amber-200 rounded-2xl p-3.5 flex items-center gap-2.5 text-xs text-amber-900">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                <span>{locationError}</span>
              </div>
            )}

            {locationPreview && (
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-2 text-xs text-slate-700">
                <p className="font-bold text-slate-900">Location Preview (only visible to you right now)</p>
                <p>
                  Coordinates: <strong>{locationPreview.lat.toFixed(6)}, {locationPreview.lng.toFixed(6)}</strong>
                </p>
                <a href={mapsLink} target="_blank" rel="noopener noreferrer" className="text-indigo-600 font-semibold hover:underline">
                  Verify on Google Maps
                </a>
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="manual-loc" className="text-xs font-semibold text-slate-700">
                Manual Location Fallback (Address or Landmark)
              </label>
              <input
                id="manual-loc"
                type="text"
                value={manualAddress}
                onChange={(e) => setManualAddress(e.target.value)}
                placeholder="Type your street address or nearest landmark if GPS is unavailable"
                className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm"
              />
            </div>

            {shareMessage && !confirmShare && (
              <button
                onClick={() => setConfirmShare(true)}
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold rounded-xl cursor-pointer"
              >
                <Copy className="w-4 h-4" />
                Review & Copy Shareable Message
              </button>
            )}

            {confirmShare && (
              <div className="bg-rose-50 border border-rose-200 rounded-2xl p-4 space-y-3">
                <p className="text-xs font-bold text-rose-900">Confirm message before copying to clipboard:</p>
                <p className="text-xs text-slate-800 bg-white border border-rose-100 rounded-xl p-3 break-words">
                  {shareMessage}
                </p>
                <div className="flex gap-2">
                  <button
                    onClick={handleCopyShareMessage}
                    className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold rounded-xl cursor-pointer"
                  >
                    Yes, Copy Message
                  </button>
                  <button
                    onClick={() => setConfirmShare(false)}
                    className="px-4 py-2 bg-white border border-slate-200 text-slate-600 text-xs font-semibold rounded-xl cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            {copiedMsg && (
              <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 flex items-center gap-2 text-xs text-emerald-800">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{copiedMsg}</span>
              </div>
            )}
          </div>

          {/* Emergency Preparedness */}
          <div className="glass-card rounded-3xl p-6 shadow-md space-y-3">
            <h3 className="text-base font-bold text-slate-900">Emergency Preparedness Checklist</h3>
            <ul className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs text-slate-700 list-disc pl-5">
              <li>Save your blood group, known allergies, and active medications in My Health Profile.</li>
              <li>Keep at least two personal emergency contacts saved below.</li>
              <li>Know the nearest 24-hour emergency hospital from home and work.</li>
              <li>Keep printed copies of critical prescriptions and a basic first-aid kit handy.</li>
            </ul>
          </div>
        </div>
      )}

      {subTab === 'contacts' && authMode === 'unverified' && (
        <EmailVerificationGate />
      )}

      {subTab === 'contacts' && authMode !== 'unverified' && (
        <div className="space-y-6">
          <form onSubmit={handleSaveContact} className="glass-card rounded-3xl p-6 md:p-8 shadow-md space-y-4">
            <h3 className="text-base font-bold text-slate-900">
              {editingId ? 'Edit Emergency Contact' : 'Add Personal Emergency Contact'}
            </h3>
            {contactErr && <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-xl p-3">{contactErr}</p>}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <input
                type="text"
                required
                maxLength={120}
                value={contactForm.name}
                onChange={(e) => setContactForm({ ...contactForm, name: e.target.value })}
                placeholder="Full name *"
                className="px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm"
              />
              <input
                type="text"
                maxLength={80}
                value={contactForm.relationship}
                onChange={(e) => setContactForm({ ...contactForm, relationship: e.target.value })}
                placeholder="Relationship (e.g., Spouse, Parent)"
                className="px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm"
              />
              <input
                type="tel"
                required
                maxLength={30}
                value={contactForm.phone}
                onChange={(e) => setContactForm({ ...contactForm, phone: e.target.value })}
                placeholder="Phone number *"
                className="px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm"
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={contactForm.isPrimary}
                  onChange={(e) => setContactForm({ ...contactForm, isPrimary: e.target.checked })}
                  className="w-4 h-4 rounded accent-rose-600"
                />
                Mark as primary contact
              </label>
              <div className="flex gap-2">
                {editingId && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(null);
                      setContactForm({ name: '', relationship: '', phone: '', isPrimary: false });
                    }}
                    className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl cursor-pointer"
                  >
                    Cancel
                  </button>
                )}
                <button
                  type="submit"
                  disabled={contactSaving}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold rounded-xl cursor-pointer disabled:opacity-60"
                >
                  <Plus className="w-4 h-4" />
                  {contactSaving ? 'Saving...' : editingId ? 'Update Contact' : 'Save Contact'}
                </button>
              </div>
            </div>
          </form>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {emergencyContacts.length === 0 ? (
              <div className="sm:col-span-2 glass-card rounded-3xl p-8 text-center text-xs text-slate-500">
                No personal emergency contacts saved yet. Add a trusted family member, friend, or doctor above.
              </div>
            ) : (
              emergencyContacts.map((c) => (
                <div key={c.id} className="glass-card rounded-2xl p-5 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                      {c.isPrimary && <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-400" />}
                      {c.name}
                    </p>
                    <p className="text-xs text-slate-500">{c.relationship || 'Emergency Contact'}</p>
                    <a href={`tel:${c.phone}`} className="text-xs font-bold text-rose-600 hover:underline mt-1 inline-block">
                      {c.phone}
                    </a>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <a
                      href={`tel:${c.phone}`}
                      aria-label={`Call ${c.name}`}
                      className="p-2 bg-rose-50 text-rose-600 hover:bg-rose-100 rounded-lg"
                    >
                      <Phone className="w-4 h-4" />
                    </a>
                    <button
                      onClick={() => {
                        setEditingId(c.id);
                        setContactForm({
                          name: c.name,
                          relationship: c.relationship,
                          phone: c.phone,
                          isPrimary: c.isPrimary,
                        });
                      }}
                      aria-label="Edit contact"
                      className="p-2 text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg cursor-pointer"
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => setDeleteTarget(c)}
                      aria-label="Delete contact"
                      className="p-2 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {subTab === 'firstaid' && <FirstAidGuides />}
      {subTab === 'hospitals' && <NearbyServices defaultType="hospitals" />}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Emergency Contact"
        message={`Remove ${deleteTarget?.name || ''} from your emergency contacts?`}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (deleteTarget) {
            try {
              setContactErr('');
              await deleteEmergencyContact(deleteTarget.id);
            } catch (err) {
              setContactErr(getUserFriendlyError(err, 'Could not delete this emergency contact. Please try again.'));
            }
          }
          setDeleteTarget(null);
        }}
      />
    </div>
  );
}
