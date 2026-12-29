import React, { useState, useEffect } from 'react';
import {
  MapPin,
  Pill,
  Loader2,
  AlertTriangle,
  ExternalLink,
  Star,
  Stethoscope,
  Hospital,
  Building2,
} from 'lucide-react';
import Markdown from 'react-markdown';
import { motion, AnimatePresence } from 'motion/react';
import { PlaceLink } from '../types';
import { apiPostJson } from '../lib/api';

export type NearbyServiceType = 'doctors' | 'pharmacies' | 'hospitals' | 'clinics';

interface NearbyServicesProps {
  defaultType?: NearbyServiceType;
}

const SERVICE_CONFIG: Record<
  NearbyServiceType,
  {
    label: string;
    heading: string;
    description: string;
    buttonLabel: string;
    activeTabClass: string;
    iconBgClass: string;
    buttonClass: string;
    proseClass: string;
    cardHoverClass: string;
    titleHoverClass: string;
    Icon: React.ComponentType<{ className?: string }>;
  }
> = {
  doctors: {
    label: 'Doctors',
    heading: 'Find Nearby Doctors',
    description: 'Discover nearby doctors and medical specialists in your area using Google Maps.',
    buttonLabel: 'Find Doctors Near Me',
    activeTabClass: 'bg-white text-indigo-600 shadow-sm',
    iconBgClass: 'bg-indigo-50 text-indigo-600 border-indigo-100',
    buttonClass: 'bg-indigo-600 hover:bg-indigo-700',
    proseClass: 'prose-indigo',
    cardHoverClass: 'hover:border-indigo-300',
    titleHoverClass: 'group-hover:text-indigo-600',
    Icon: Stethoscope,
  },
  hospitals: {
    label: 'Hospitals',
    heading: 'Find Nearby Hospitals',
    description: 'Locate hospitals and 24-hour emergency centers near your current location.',
    buttonLabel: 'Find Hospitals Near Me',
    activeTabClass: 'bg-white text-rose-600 shadow-sm',
    iconBgClass: 'bg-rose-50 text-rose-600 border-rose-100',
    buttonClass: 'bg-rose-600 hover:bg-rose-700',
    proseClass: 'prose-rose',
    cardHoverClass: 'hover:border-rose-300',
    titleHoverClass: 'group-hover:text-rose-600',
    Icon: Hospital,
  },
  clinics: {
    label: 'Clinics',
    heading: 'Find Nearby Clinics',
    description: 'Find outpatient clinics, urgent care centers, and primary care offices nearby.',
    buttonLabel: 'Find Clinics Near Me',
    activeTabClass: 'bg-white text-teal-600 shadow-sm',
    iconBgClass: 'bg-teal-50 text-teal-600 border-teal-100',
    buttonClass: 'bg-teal-600 hover:bg-teal-700',
    proseClass: 'prose-teal',
    cardHoverClass: 'hover:border-teal-300',
    titleHoverClass: 'group-hover:text-teal-600',
    Icon: Building2,
  },
  pharmacies: {
    label: 'Pharmacies',
    heading: 'Find Nearby Pharmacies',
    description: 'Discover pharmacies and medical stores in your immediate area using Google Maps.',
    buttonLabel: 'Find Pharmacies Near Me',
    activeTabClass: 'bg-white text-emerald-600 shadow-sm',
    iconBgClass: 'bg-emerald-50 text-emerald-600 border-emerald-100',
    buttonClass: 'bg-emerald-600 hover:bg-emerald-700',
    proseClass: 'prose-emerald',
    cardHoverClass: 'hover:border-emerald-300',
    titleHoverClass: 'group-hover:text-emerald-600',
    Icon: Pill,
  },
};

export function NearbyServices({ defaultType = 'doctors' }: NearbyServicesProps) {
  const [activeSubTab, setActiveSubTab] = useState<NearbyServiceType>(defaultType);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [responseMarkdown, setResponseMarkdown] = useState<string>('');
  const [places, setPlaces] = useState<PlaceLink[]>([]);

  useEffect(() => {
    setActiveSubTab(defaultType);
    setResponseMarkdown('');
    setPlaces([]);
    setError(null);
  }, [defaultType]);

  const current = SERVICE_CONFIG[activeSubTab];
  const ActiveIcon = current.Icon;

  const handleSelectTab = (serviceType: NearbyServiceType) => {
    setActiveSubTab(serviceType);
    setResponseMarkdown('');
    setPlaces([]);
    setError(null);
  };

  const handleSearch = async (serviceType: NearbyServiceType) => {
    setIsLoading(true);
    setError(null);
    setResponseMarkdown('');
    setPlaces([]);

    if (!navigator.geolocation) {
      setError('Geolocation is not supported by your browser.');
      setIsLoading(false);
      return;
    }

    navigator.geolocation.getCurrentPosition(
      async (position) => {
        try {
          const { latitude, longitude } = position.coords;

          const data = await apiPostJson<{ text?: string; places?: PlaceLink[] }>('/api/nearby', {
            serviceType,
            latitude,
            longitude,
          });

          setResponseMarkdown(data?.text || 'No information found.');
          setPlaces(Array.isArray(data?.places) ? data.places : []);
        } catch (err: any) {
          setError(
            err.message || `An error occurred while fetching nearby ${serviceType}.`
          );
          console.error(err);
        } finally {
          setIsLoading(false);
        }
      },
      (geoError) => {
        if (geoError.code === geoError.TIMEOUT) {
          setError(
            'Location request timed out after 10 seconds. Please check your device GPS or browser location settings and try again.'
          );
        } else if (geoError.code === geoError.PERMISSION_DENIED) {
          setError(
            'Location permission was denied. Please allow location access in your browser and try again.'
          );
        } else {
          setError(
            'Unable to retrieve your location. Please ensure location permissions are granted in your browser.'
          );
        }
        console.error(geoError);
        setIsLoading(false);
      },
      {
        enableHighAccuracy: false,
        timeout: 10_000,
        maximumAge: 60_000,
      }
    );
  };

  const safeHref = (uri?: string) => {
    if (!uri) return undefined;
    try {
      const parsed = new URL(uri);
      return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.href : undefined;
    } catch {
      return undefined;
    }
  };

  return (
    <div className="space-y-6">
      {/* Sub-tab Selection */}
      <div className="flex flex-wrap justify-center bg-slate-100 p-1 rounded-2xl w-fit mx-auto border border-slate-200 shadow-sm gap-1">
        {(Object.keys(SERVICE_CONFIG) as NearbyServiceType[]).map((key) => {
          const cfg = SERVICE_CONFIG[key];
          const Icon = cfg.Icon;
          return (
            <button
              key={key}
              onClick={() => handleSelectTab(key)}
              className={`flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl transition-all cursor-pointer ${
                activeSubTab === key ? cfg.activeTabClass : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {cfg.label}
            </button>
          );
        })}
      </div>

      <div className="bg-white/80 backdrop-blur-sm rounded-3xl shadow-sm border border-white p-6 md:p-8">
        <div className="flex flex-col items-center text-center space-y-4">
          <div className={`w-14 h-14 rounded-2xl flex items-center justify-center shadow-sm border ${current.iconBgClass}`}>
            <ActiveIcon className="w-7 h-7" />
          </div>
          <div>
            <h2 className="text-2xl font-semibold text-slate-900 tracking-tight">{current.heading}</h2>
            <p className="text-slate-600 mt-2 max-w-md mx-auto text-sm">{current.description}</p>
            <p className="text-[11px] text-slate-400 mt-2">
              Location access is requested only when you press the search button. Always confirm hours and availability directly with the provider.
            </p>
          </div>
          <button
            onClick={() => handleSearch(activeSubTab)}
            disabled={isLoading}
            className={`mt-2 inline-flex items-center justify-center gap-2 px-6 py-3 text-white font-medium rounded-xl transition-all disabled:opacity-70 disabled:cursor-not-allowed shadow-sm hover:shadow-md cursor-pointer ${current.buttonClass}`}
          >
            {isLoading ? (
              <>
                <Loader2 className="w-5 h-5 animate-spin" />
                Searching...
              </>
            ) : (
              <>
                <MapPin className="w-5 h-5" />
                {current.buttonLabel}
              </>
            )}
          </button>
        </div>
      </div>

      <AnimatePresence>
        {error && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="bg-red-50/90 backdrop-blur-sm border border-red-200 rounded-2xl p-4 flex items-center gap-3 text-red-800 shadow-sm"
          >
            <AlertTriangle className="w-5 h-5 shrink-0" />
            <p className="text-sm">{error}</p>
          </motion.div>
        )}
      </AnimatePresence>

      {(responseMarkdown || places.length > 0) && (
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="grid grid-cols-1 lg:grid-cols-3 gap-8"
        >
          <div className="lg:col-span-2 space-y-6">
            <div className="bg-white/80 backdrop-blur-sm rounded-3xl shadow-sm border border-white p-6 md:p-8">
              <h3 className="text-xl font-semibold text-slate-900 mb-4 tracking-tight">Overview</h3>
              <div className={`prose prose-slate max-w-none ${current.proseClass}`}>
                <Markdown>{responseMarkdown}</Markdown>
              </div>
            </div>
          </div>

          <div className="space-y-4">
            <h3 className="text-xl font-semibold text-slate-900 tracking-tight">Locations Found</h3>
            {places.length > 0 ? (
              <div className="space-y-3">
                {places.map((place, index) => {
                  const href = safeHref(place.uri);
                  const cardContent = (
                    <>
                      <div className="flex justify-between items-start gap-2">
                        <h4 className={`font-medium text-slate-900 transition-colors ${current.titleHoverClass}`}>
                          {place.title || 'Healthcare Location'}
                        </h4>
                        {href && <ExternalLink className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />}
                      </div>
                      {place.reviewSnippets && place.reviewSnippets.length > 0 && (
                        <div className="mt-3 space-y-2">
                          {place.reviewSnippets.slice(0, 2).map((snippet, i) => (
                            <div key={i} className="flex gap-2 text-xs text-slate-600 bg-slate-50 p-2 rounded-lg">
                              <Star className="w-3 h-3 text-amber-400 shrink-0 mt-0.5" />
                              <span className="italic">&ldquo;{snippet}&rdquo;</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </>
                  );

                  return href ? (
                    <a
                      key={index}
                      href={href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`block bg-white/80 backdrop-blur-sm rounded-2xl border border-white shadow-sm p-5 hover:shadow-md hover:-translate-y-1 transition-all duration-300 group ${current.cardHoverClass}`}
                    >
                      {cardContent}
                    </a>
                  ) : (
                    <div
                      key={index}
                      className="block bg-white/80 backdrop-blur-sm rounded-2xl border border-white shadow-sm p-5"
                    >
                      {cardContent}
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-sm text-slate-500 text-center">
                No specific map locations were returned.
              </div>
            )}
          </div>
        </motion.div>
      )}
    </div>
  );
}
