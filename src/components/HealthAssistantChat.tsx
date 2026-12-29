import React, { useState, useRef, useEffect } from 'react';
import {
  Send,
  Bot,
  User,
  Loader2,
  Sparkles,
  MessageSquare,
  RefreshCw,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  Globe,
  AlertTriangle,
  ShieldCheck,
} from 'lucide-react';
import Markdown from 'react-markdown';
import { motion, AnimatePresence } from 'motion/react';
import { useHealthData } from '../context/HealthDataContext';
import { apiPostJson } from '../lib/api';
import { calculateAge, LanguageCode } from '../types';

interface Message {
  id: string;
  role: 'user' | 'model';
  text: string;
  timestamp: Date;
  emergencyAlert?: string;
}

const LANGUAGE_META: Record<LanguageCode, { label: string; speechLang: string; welcome: string; placeholder: string }> = {
  en: {
    label: 'English',
    speechLang: 'en-IN',
    welcome:
      "Hello! I am your AI Virtual Health Assistant. You can describe your symptoms, ask questions about common conditions, or request general wellness tips.\n\n*Please remember: I am an AI, not a doctor. In case of a medical emergency, contact local emergency services (112 / 108 in India, 911 in the US) immediately.*",
    placeholder: 'Type or speak your health concern...',
  },
  hi: {
    label: 'हिन्दी (Hindi)',
    speechLang: 'hi-IN',
    welcome:
      "नमस्ते! मैं आपका एआई वर्चुअल हेल्थ असिस्टेंट हूँ। आप अपने लक्षण बता सकते हैं, सामान्य बीमारियों के बारे में पूछ सकते हैं, या स्वास्थ्य सुझाव ले सकते हैं।\n\n*कृपया याद रखें: मैं एक एआई हूँ, डॉक्टर नहीं। आपात स्थिति में तुरंत 112 या 108 पर कॉल करें।*",
    placeholder: 'अपना स्वास्थ्य प्रश्न लिखें या बोलें...',
  },
  mr: {
    label: 'मराठी (Marathi)',
    speechLang: 'mr-IN',
    welcome:
      "नमस्कार! मी तुमचा एआय व्हर्च्युअल हेल्थ असिस्टंट आहे. तुम्ही तुमची लक्षणे सांगू शकता, सामान्य आजारांबद्दल विचारू शकता किंवा आरोग्य सल्ला घेऊ शकता.\n\n*कृपया लक्षात ठेवा: मी एक एआय आहे, डॉक्टर नाही. आपत्कालीन परिस्थितीत त्वरित 112 किंवा 108 वर कॉल करा.*",
    placeholder: 'तुमचा आरोग्य प्रश्न लिहा किंवा बोला...',
  },
};

const SUGGESTIONS_BY_LANG: Record<LanguageCode, string[]> = {
  en: [
    "I've had a sore throat for two days with a mild dry cough.",
    'How can I tell the difference between cold and flu?',
    'What is the best way to stay hydrated during mild fever?',
    'What are common triggers for acid reflux?',
  ],
  hi: [
    'मुझे दो दिन से गले में खराश और हल्की सूखी खांसी है।',
    'सामान्य सर्दी और फ्लू में क्या अंतर होता है?',
    'हल्के बुखार में शरीर को हाइड्रेटेड कैसे रखें?',
  ],
  mr: [
    'मला दोन दिवसांपासून घसा खवखवत आहे आणि हलका कोरडा खोकला आहे.',
    'साधी सर्दी आणि फ्लू यात काय फरक आहे?',
    'हलक्या तापात शरीरातील पाणी कसे टिकवून ठेवावे?',
  ],
};

function stripMarkdownForSpeech(text: string): string {
  return text.replace(/[#*_`>]/g, '').replace(/\s+/g, ' ').trim();
}

export function HealthAssistantChat() {
  const { authMode, profile, preferredLanguage, setPreferredLanguage } = useHealthData();
  const [language, setLanguage] = useState<LanguageCode>(preferredLanguage);
  const [useProfileContext, setUseProfileContext] = useState(true);
  const [messages, setMessages] = useState<Message[]>([
    {
      id: 'welcome',
      role: 'model',
      text: LANGUAGE_META[preferredLanguage].welcome,
      timestamp: new Date(),
    },
  ]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);
  const [voiceError, setVoiceError] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<any>(null);

  const speechRecSupported =
    typeof window !== 'undefined' && Boolean((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition);
  const speechSynthSupported = typeof window !== 'undefined' && 'speechSynthesis' in window;

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isLoading]);

  // Keep chat language synced when an authenticated user's profile loads asynchronously.
  useEffect(() => {
    setLanguage(preferredLanguage);
    setMessages((prev) => {
      if (prev.length === 1 && prev[0].id === 'welcome') {
        return [
          {
            id: 'welcome',
            role: 'model',
            text: LANGUAGE_META[preferredLanguage].welcome,
            timestamp: new Date(),
          },
        ];
      }
      return prev;
    });
  }, [preferredLanguage]);

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore
      }
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const handleLanguageChange = (nextLang: LanguageCode) => {
    setLanguage(nextLang);
    setVoiceError(null);
    stopSpeaking();
    setPreferredLanguage(nextLang).catch(() => {});
    if (messages.length === 1 && messages[0].id === 'welcome') {
      setMessages([
        {
          id: 'welcome',
          role: 'model',
          text: LANGUAGE_META[nextLang].welcome,
          timestamp: new Date(),
        },
      ]);
    }
  };

  const stopSpeaking = () => {
    if (speechSynthSupported) {
      window.speechSynthesis.cancel();
    }
    setSpeakingMsgId(null);
  };

  const handleSpeak = (msg: Message) => {
    if (!speechSynthSupported) {
      setVoiceError('Text-to-speech is not supported in this browser.');
      return;
    }
    if (speakingMsgId === msg.id) {
      stopSpeaking();
      return;
    }
    setVoiceError(null);
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(stripMarkdownForSpeech(msg.text));
    utterance.lang = LANGUAGE_META[language].speechLang;
    utterance.rate = 0.95;
    utterance.onend = () => setSpeakingMsgId(null);
    utterance.onerror = () => {
      setSpeakingMsgId(null);
      setVoiceError('Could not play voice audio for this language in your browser.');
    };
    setSpeakingMsgId(msg.id);
    window.speechSynthesis.speak(utterance);
  };

  const toggleListening = () => {
    if (!speechRecSupported) {
      setVoiceError('Speech-to-text is not supported in this browser. Please type your message instead.');
      return;
    }
    setVoiceError(null);

    if (isListening) {
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore
      }
      setIsListening(false);
      return;
    }

    const SpeechRecognitionCtor = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    const recognition = new SpeechRecognitionCtor();
    recognition.lang = LANGUAGE_META[language].speechLang;
    recognition.interimResults = true;
    recognition.continuous = false;

    recognition.onstart = () => setIsListening(true);
    recognition.onresult = (event: any) => {
      let transcript = '';
      for (let i = 0; i < event.results.length; i += 1) {
        transcript += event.results[i][0].transcript;
      }
      setInput(transcript);
    };
    recognition.onerror = (event: any) => {
      setIsListening(false);
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        setVoiceError('Microphone permission was denied. Please enable it in your browser or type your question.');
      } else {
        setVoiceError('Could not capture voice clearly. Please try again or type your message.');
      }
    };
    recognition.onend = () => setIsListening(false);

    recognitionRef.current = recognition;
    try {
      recognition.start();
    } catch {
      setIsListening(false);
      setVoiceError('Could not start microphone input. Please type your question.');
    }
  };

  const handleSendMessage = async (textToSend: string) => {
    if (!textToSend.trim() || isLoading) return;

    const userMessage: Message = {
      id: Math.random().toString(36).substring(2, 10),
      role: 'user',
      text: textToSend.trim(),
      timestamp: new Date(),
    };

    const nextMessages = [...messages, userMessage];
    setMessages(nextMessages);
    setInput('');
    setIsLoading(true);
    setVoiceError(null);

    const profileContext =
      authMode === 'authenticated' && useProfileContext && profile
        ? {
            age: calculateAge(profile.dateOfBirth),
            gender: profile.gender,
            bloodGroup: profile.bloodGroup,
            allergies: profile.allergies,
            conditions: profile.conditions,
            currentMedications: profile.currentMedications,
          }
        : undefined;

    try {
      const conversationHistory = nextMessages.map((msg) => ({
        role: msg.role,
        parts: [{ text: msg.text }],
      }));

      const data = await apiPostJson<{ text?: string; emergencyAlert?: string }>('/api/chat', {
        contents: conversationHistory,
        language,
        profileContext,
      });

      const assistantMessage: Message = {
        id: Math.random().toString(36).substring(2, 10),
        role: 'model',
        text: data?.text || "I apologize, but I'm unable to process that request right now.",
        timestamp: new Date(),
        emergencyAlert: data?.emergencyAlert || undefined,
      };

      setMessages((prev) => [...prev, assistantMessage]);
    } catch (err: any) {
      console.error(err);
      setMessages((prev) => [
        ...prev,
        {
          id: Math.random().toString(36).substring(2, 10),
          role: 'model',
          text: err?.message || 'I apologize, but I encountered an error while responding. Please try again.',
          timestamp: new Date(),
        },
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleResetChat = () => {
    stopSpeaking();
    setMessages([
      {
        id: 'welcome',
        role: 'model',
        text: LANGUAGE_META[language].welcome,
        timestamp: new Date(),
      },
    ]);
    setVoiceError(null);
  };

  return (
    <div className="flex flex-col h-[660px] glass-card rounded-3xl shadow-lg overflow-hidden">
      {/* Chat Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-slate-100 bg-white/60">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-indigo-50 rounded-xl flex items-center justify-center text-indigo-600 border border-indigo-100/50">
            <Bot className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-bold text-slate-900 flex items-center gap-1.5 text-sm sm:text-base">
              Virtual Health Assistant
              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-indigo-50 text-indigo-600 border border-indigo-100/50">
                <Sparkles className="w-2.5 h-2.5" /> Multilingual
              </span>
            </h3>
            <p className="text-[11px] text-slate-500">Voice & text guidance in English, Hindi & Marathi</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-xl px-2.5 py-1.5">
            <Globe className="w-3.5 h-3.5 text-indigo-500" />
            <select
              aria-label="Select assistant language"
              value={language}
              onChange={(e) => handleLanguageChange(e.target.value as LanguageCode)}
              className="text-xs font-semibold text-slate-700 bg-transparent focus:outline-none cursor-pointer"
            >
              <option value="en">English</option>
              <option value="hi">हिन्दी (Hindi)</option>
              <option value="mr">मराठी (Marathi)</option>
            </select>
          </div>

          {speakingMsgId && (
            <button
              onClick={stopSpeaking}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-rose-50 text-rose-700 border border-rose-200 rounded-xl text-xs font-semibold cursor-pointer"
            >
              <VolumeX className="w-3.5 h-3.5" />
              Stop Voice
            </button>
          )}

          <button
            onClick={handleResetChat}
            className="p-2 hover:bg-slate-100 rounded-lg text-slate-500 hover:text-slate-700 transition-colors cursor-pointer"
            title="Reset conversation"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Optional profile context toggle */}
      {profile && (
        <div className="px-5 py-2 bg-indigo-50/40 border-b border-slate-100 flex items-center justify-between text-[11px] text-slate-600">
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={useProfileContext}
              onChange={(e) => setUseProfileContext(e.target.checked)}
              className="accent-indigo-600 rounded"
            />
            <ShieldCheck className="w-3.5 h-3.5 text-indigo-600" />
            Include non-identifying health context (age, allergies, conditions) — never your name or phone.
          </label>
        </div>
      )}

      {/* Messages */}
      <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-4 bg-slate-50/30">
        <AnimatePresence initial={false}>
          {messages.map((message) => (
            <motion.div
              key={message.id}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className={`flex gap-3 max-w-[90%] sm:max-w-[82%] ${
                message.role === 'user' ? 'ml-auto flex-row-reverse' : ''
              }`}
            >
              <div
                className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 border ${
                  message.role === 'user'
                    ? 'bg-slate-100 border-slate-200 text-slate-600'
                    : 'bg-indigo-50 border-indigo-100 text-indigo-600'
                }`}
              >
                {message.role === 'user' ? <User className="w-4 h-4" /> : <Bot className="w-4 h-4" />}
              </div>
              <div className="space-y-2 min-w-0">
                {message.emergencyAlert && (
                  <div className="bg-rose-50 border border-rose-200 rounded-2xl p-3 flex items-start gap-2 text-xs text-rose-900 font-medium">
                    <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                    <span>{message.emergencyAlert}</span>
                  </div>
                )}
                <div
                  className={`rounded-2xl p-4 shadow-sm border text-sm leading-relaxed ${
                    message.role === 'user'
                      ? 'bg-indigo-600 text-white border-indigo-700 rounded-tr-none'
                      : 'bg-white text-slate-800 border-slate-100 rounded-tl-none'
                  }`}
                >
                  {message.role === 'user' ? (
                    <p className="whitespace-pre-wrap">{message.text}</p>
                  ) : (
                    <div className="prose prose-slate prose-indigo max-w-none prose-sm">
                      <Markdown>{message.text}</Markdown>
                    </div>
                  )}
                  <div
                    className={`flex items-center justify-between gap-3 mt-2 text-[10px] ${
                      message.role === 'user' ? 'text-indigo-200' : 'text-slate-400'
                    }`}
                  >
                    <span>{message.timestamp.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                    {message.role === 'model' && speechSynthSupported && (
                      <button
                        type="button"
                        onClick={() => handleSpeak(message)}
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg font-semibold transition-colors cursor-pointer ${
                          speakingMsgId === message.id
                            ? 'bg-rose-50 text-rose-600'
                            : 'hover:bg-slate-100 text-slate-500'
                        }`}
                      >
                        {speakingMsgId === message.id ? (
                          <>
                            <VolumeX className="w-3 h-3" /> Stop
                          </>
                        ) : (
                          <>
                            <Volume2 className="w-3 h-3" /> Listen
                          </>
                        )}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </motion.div>
          ))}
        </AnimatePresence>

        {isLoading && (
          <div className="flex gap-3 max-w-[80%]">
            <div className="w-8 h-8 rounded-full flex items-center justify-center shrink-0 border bg-indigo-50 border-indigo-100 text-indigo-600">
              <Bot className="w-4 h-4" />
            </div>
            <div className="rounded-2xl p-4 bg-white text-slate-800 border border-slate-100 rounded-tl-none shadow-sm flex items-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
              <span className="text-xs text-slate-500">Thinking in {LANGUAGE_META[language].label}...</span>
            </div>
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Suggested Prompts */}
      {messages.length === 1 && (
        <div className="px-5 py-3 border-t border-slate-100 bg-white/50">
          <p className="text-[11px] font-medium text-slate-500 mb-2 flex items-center gap-1">
            <MessageSquare className="w-3 h-3 text-indigo-500" /> Try asking:
          </p>
          <div className="flex flex-wrap gap-2">
            {SUGGESTIONS_BY_LANG[language].map((suggestion, idx) => (
              <button
                key={idx}
                onClick={() => handleSendMessage(suggestion)}
                className="text-left text-xs bg-indigo-50/70 hover:bg-indigo-100/70 text-indigo-700 border border-indigo-100 px-3 py-1.5 rounded-xl transition-all cursor-pointer"
              >
                {suggestion}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Voice status / error */}
      {(isListening || voiceError) && (
        <div
          className={`px-5 py-2 text-xs flex items-center gap-2 border-t ${
            isListening
              ? 'bg-rose-50 border-rose-100 text-rose-700 font-semibold'
              : 'bg-amber-50 border-amber-100 text-amber-800'
          }`}
        >
          {isListening ? (
            <>
              <span className="w-2 h-2 rounded-full bg-rose-600 animate-pulse" />
              Listening in {LANGUAGE_META[language].label}... Tap the microphone again to stop.
            </>
          ) : (
            <span>{voiceError}</span>
          )}
        </div>
      )}

      {/* Input */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleSendMessage(input);
        }}
        className="p-4 border-t border-slate-100 bg-white/85"
      >
        <div className="flex gap-2">
          <button
            type="button"
            onClick={toggleListening}
            aria-label={isListening ? 'Stop voice input' : 'Start voice input'}
            className={`px-3.5 py-3 rounded-xl border transition-all flex items-center justify-center shrink-0 cursor-pointer ${
              isListening
                ? 'bg-rose-600 text-white border-rose-600 animate-pulse'
                : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-indigo-50 hover:text-indigo-600'
            }`}
            title={speechRecSupported ? 'Speak your question' : 'Voice input unavailable in this browser'}
          >
            {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
          </button>
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={isLoading}
            placeholder={LANGUAGE_META[language].placeholder}
            className="flex-1 px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:bg-white transition-all text-sm text-slate-900 placeholder:text-slate-400"
          />
          <button
            type="submit"
            disabled={isLoading || !input.trim()}
            aria-label="Send message"
            className="px-4 py-3 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center shrink-0 shadow-sm cursor-pointer"
          >
            <Send className="w-4 h-4" />
          </button>
        </div>
      </form>
    </div>
  );
}
