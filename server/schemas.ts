import { z } from "zod";

export const ALLOWED_REPORT_MIME_TYPES = [
  "application/pdf",
  "image/jpeg",
  "image/jpg",
  "image/png",
] as const;

export const MAX_REPORT_BYTES = 6 * 1024 * 1024; // 6 MB
export const MAX_REPORT_BASE64_LEN = 8_500_000;
export const MAX_CHAT_TOTAL_CHARS = 20_000;

/**
 * Strips ASCII control characters to keep prompt text clean.
 */
export function stripControlChars(input: string, allowNewlines = false): string {
  if (allowNewlines) {
    return input.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim();
  }
  return input.replace(/[\u0000-\u001F\u007F]/g, " ").replace(/\s+/g, " ").trim();
}

/**
 * Neutralizes closing XML-like tags so untrusted text cannot break out of a prompt data boundary.
 */
export function wrapUntrustedData(tag: string, value: string): string {
  const safeValue = value.replaceAll("<", "‹").replaceAll(">", "›");
  return `<${tag}>\n${safeValue}\n</${tag}>`;
}

export function safeHttpUrl(raw: unknown): string | null {
  if (typeof raw !== "string" || !raw.trim()) return null;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.href;
    }
    return null;
  } catch {
    return null;
  }
}

export const profileContextSchema = z
  .object({
    age: z.number().finite().min(0).max(130).nullable().optional(),
    gender: z
      .enum(["", "female", "male", "non_binary", "prefer_not_to_say"])
      .optional(),
    bloodGroup: z
      .enum(["", "A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-", "Unknown"])
      .optional(),
    allergies: z.string().max(600).optional(),
    conditions: z.string().max(800).optional(),
    currentMedications: z.string().max(800).optional(),
  })
  .strict();

export type ProfileContextInput = z.infer<typeof profileContextSchema>;

export const symptomsBodySchema = z
  .object({
    symptoms: z.string().trim().min(1, "Please provide symptoms to analyze.").max(2000),
    profileContext: profileContextSchema.nullable().optional(),
  })
  .strict();

export const medicineBodySchema = z
  .object({
    medicineName: z.string().trim().min(1, "Please provide a medicine name.").max(200),
  })
  .strict();

const chatPartSchema = z
  .object({
    text: z.string().max(4000),
  })
  .strict();

const chatEntrySchema = z
  .object({
    role: z.enum(["user", "model"]),
    parts: z.array(chatPartSchema).min(1).max(10),
  })
  .strict();

export const chatBodySchema = z
  .object({
    contents: z.array(chatEntrySchema).min(1, "Conversation contents are required.").max(30),
    language: z.enum(["en", "hi", "mr"]).optional().default("en"),
    profileContext: profileContextSchema.nullable().optional(),
  })
  .strict();

export const reportAnalyzeBodySchema = z
  .object({
    fileName: z.string().trim().min(1).max(200).optional().default("report"),
    mimeType: z.enum(ALLOWED_REPORT_MIME_TYPES),
    base64Data: z
      .string()
      .trim()
      .min(100, "The uploaded file appears empty or invalid.")
      .max(MAX_REPORT_BASE64_LEN, "File is too large. Please upload a report smaller than 6 MB."),
  })
  .strict();

const moodEnum = z.enum(["happy", "calm", "neutral", "sad", "stressed", "anxious", "tired"]);

export const insightsBodySchema = z
  .object({
    stats: z
      .object({
        water: z
          .object({
            daysLogged: z.number().int().min(0).max(31),
            avgMl: z.number().finite().min(0).max(20000).nullable(),
            todayMl: z.number().finite().min(0).max(20000),
            targetMl: z.number().finite().min(500).max(10000),
          })
          .strict(),
        sleep: z
          .object({
            daysLogged: z.number().int().min(0).max(31),
            avgHours: z.number().finite().min(0).max(24).nullable(),
          })
          .strict(),
        medication: z
          .object({
            scheduledToday: z.number().int().min(0).max(200),
            takenToday: z.number().int().min(0).max(200),
          })
          .strict(),
        mood: z
          .object({
            totalLogged: z.number().int().min(0).max(10000),
            latestMood: moodEnum.nullable(),
            latestStressLevel: z.number().int().min(1).max(5).nullable(),
          })
          .strict(),
        upcomingAppointments: z.number().int().min(0).max(5000),
      })
      .strict(),
  })
  .strict();

export const nearbyBodySchema = z
  .object({
    serviceType: z.enum(["doctors", "pharmacies", "hospitals", "clinics"]),
    latitude: z.number().finite().min(-90).max(90),
    longitude: z.number().finite().min(-180).max(180),
  })
  .strict();

const BASE64_RE = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;

export function validateUploadedFileBytes(
  mimeType: (typeof ALLOWED_REPORT_MIME_TYPES)[number],
  base64Data: string
): { ok: true; normalizedMime: "application/pdf" | "image/jpeg" | "image/png"; error?: undefined } | { ok: false; error: string; normalizedMime?: undefined } {
  const compact = base64Data.replace(/\s+/g, "");
  if (!compact || !BASE64_RE.test(compact)) {
    return { ok: false, error: "Invalid file encoding. Please re-select the PDF or image file." };
  }

  let bytes: Buffer;
  try {
    bytes = Buffer.from(compact, "base64");
  } catch {
    return { ok: false, error: "Unable to decode the uploaded file." };
  }

  if (bytes.length < 16) {
    return { ok: false, error: "The uploaded file appears empty or corrupted." };
  }
  if (bytes.length > MAX_REPORT_BYTES) {
    return { ok: false, error: "File is too large. Please upload a report smaller than 6 MB." };
  }

  const normalizedMime = mimeType === "image/jpg" ? "image/jpeg" : mimeType;

  if (normalizedMime === "application/pdf") {
    const header = bytes.subarray(0, 5).toString("ascii");
    if (header !== "%PDF-") {
      return { ok: false, error: "The uploaded file does not appear to be a valid PDF document." };
    }
  } else if (normalizedMime === "image/jpeg") {
    if (!(bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff)) {
      return { ok: false, error: "The uploaded file does not appear to be a valid JPEG image." };
    }
  } else if (normalizedMime === "image/png") {
    const pngSig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    if (!bytes.subarray(0, 8).equals(pngSig)) {
      return { ok: false, error: "The uploaded file does not appear to be a valid PNG image." };
    }
  }

  return { ok: true, normalizedMime };
}

export function formatZodError(error: z.ZodError): string {
  const first = error.issues[0];
  if (!first) return "Invalid request payload.";
  const path = first.path.length > 0 ? `${first.path.join(".")}: ` : "";
  return `${path}${first.message}`.slice(0, 200);
}
