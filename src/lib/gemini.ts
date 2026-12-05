import type {
  UserRoutine,
  AIRoutineOptimization,
  RawInboxMessage,
  CalendarEventCategory,
} from './types';

const DEFAULT_GEMINI_KEY = import.meta.env.VITE_GEMINI_API_KEY || '';

export function getGeminiApiKey(): string {
  if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined' && window.localStorage) {
    try {
      const customKey = window.localStorage.getItem('meridian_gemini_api_key');
      if (customKey && customKey.trim().length > 0) {
        return customKey.trim();
      }
    } catch {
      // safe fallback
    }
  }
  return DEFAULT_GEMINI_KEY;
}

export function setGeminiApiKey(key: string): void {
  if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined' && window.localStorage) {
    try {
      if (key.trim()) {
        window.localStorage.setItem('meridian_gemini_api_key', key.trim());
      } else {
        window.localStorage.removeItem('meridian_gemini_api_key');
      }
    } catch {
      // safe fallback
    }
  }
}

interface GeminiContentResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{
        text?: string;
      }>;
    };
  }>;
  error?: {
    code: number;
    message: string;
    status: string;
  };
}

async function callGemini(
  prompt: string,
  options?: {
    systemInstruction?: string;
    jsonMode?: boolean;
    model?: string;
  }
): Promise<string> {
  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    throw new Error('Gemini API key is not configured.');
  }

  const model = options?.model || 'gemini-2.5-flash';
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;

  const body: Record<string, unknown> = {
    contents: [
      {
        parts: [{ text: prompt }],
      },
    ],
  };

  if (options?.systemInstruction) {
    body.systemInstruction = {
      parts: [{ text: options.systemInstruction }],
    };
  }

  if (options?.jsonMode) {
    body.generationConfig = {
      responseMimeType: 'application/json',
      temperature: 0.2,
    };
  }

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const errText = await response.text();
    // If 2.5-flash failed with 404/unsupported, try falling back to 1.5-flash once
    if (model === 'gemini-2.5-flash') {
      try {
        return await callGemini(prompt, { ...options, model: 'gemini-1.5-flash' });
      } catch {
        // Fall through to throw original error
      }
    }
    throw new Error(`Gemini API error (${response.status}): ${errText}`);
  }

  const json: GeminiContentResponse = await response.json();
  if (json.error) {
    throw new Error(`Gemini Error: ${json.error.message}`);
  }

  const text = json.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) {
    throw new Error('Gemini returned an empty response.');
  }

  return text;
}

function cleanJsonString(str: string): string {
  // Strip markdown code fences if present (```json ... ```)
  const trimmed = str.trim();
  const fenceMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenceMatch ? fenceMatch[1].trim() : trimmed;
}

/**
 * 1. AI Notes Generation:
 * Generates comprehensive, educational study notes on a topic or prompt.
 */
export async function geminiGenerateNotes(params: {
  topic: string;
  subject?: string;
  focusAreas?: string;
  depth?: 'concise' | 'standard' | 'comprehensive';
}): Promise<{ title: string; body: string; key_takeaways: string[] }> {
  const depthInstruction =
    params.depth === 'concise'
      ? 'Keep it high-yield and concise (approx 250-400 words).'
      : params.depth === 'comprehensive'
      ? 'Provide a deep, thorough explanation with examples, edge cases, and best practices (approx 800-1200 words).'
      : 'Provide a clear, balanced explanation with core concepts, practical examples, and pitfalls (approx 500-700 words).';

  const system = `You are Meridian's expert AI Academic Tutor and CS Professor.
Your job is to generate well-structured, clear, engaging, and memorable study notes in Markdown format.
Respond with pure JSON matching this exact structure:
{
  "title": "Clear Topic Title",
  "body": "Full Markdown text with headings (#, ##), bullet points, code blocks (if applicable), and clear explanations",
  "key_takeaways": ["Takeaway 1", "Takeaway 2", "Takeaway 3"]
}`;

  const prompt = `Generate structured study notes on:
Topic: "${params.topic}"
${params.subject ? `Subject: ${params.subject}` : ''}
${params.focusAreas ? `Specific Focus / Questions: ${params.focusAreas}` : ''}
Depth: ${depthInstruction}

Format requirements:
- Use clean Markdown with # for main sections, bullet points, and code snippets or step-by-step logic if relevant.
- Make it crystal clear for university exam preparation and real-world mastery.`;

  try {
    const raw = await callGemini(prompt, { systemInstruction: system, jsonMode: true });
    const parsed = JSON.parse(cleanJsonString(raw));
    if (parsed.title && parsed.body) {
      return {
        title: String(parsed.title),
        body: String(parsed.body),
        key_takeaways: Array.isArray(parsed.key_takeaways)
          ? parsed.key_takeaways.map(String)
          : [],
      };
    }
  } catch (err) {
    console.warn('Gemini note generation fallback engaged:', err);
  }

  // Graceful deterministic fallback if network is unreachable
  return {
    title: params.topic,
    body: `# ${params.topic}

## Overview
${params.topic} is a foundational concept${params.subject ? ` in ${params.subject}` : ''}.

## Core Concepts
- **Definition & Purpose**: Core principles and operational mechanics of ${params.topic}.
- **Key Characteristics**: Performance trade-offs, time/space complexity, and architecture.
- **Common Applications**: Real-world systems, exam questions, and interview problems.

## Summary & Study Plan
- Review key definitions and practice 3-5 variations.
- Solidify active recall through flashcards and self-quizzing.`,
    key_takeaways: [
      `Master the core mechanics of ${params.topic}`,
      'Understand trade-offs and real-world constraints',
      'Test retention using spaced review flashcards',
    ],
  };
}

/**
 * 2. AI Summaries:
 * Generates concise bullet summaries and key terms from notes.
 */
export async function geminiSummarizeNote(
  noteText: string
): Promise<{ bullets: string[]; key_terms: string[] }> {
  const system = `You are an academic summarization engine. Analyze the given study notes and extract the most critical insights.
Respond with pure JSON matching:
{
  "bullets": ["Insight 1", "Insight 2", "Insight 3", "Insight 4"],
  "key_terms": ["Term1", "Term2", "Term3", "Term4"]
}`;

  const prompt = `Summarize these study notes into 3 to 5 high-impact bullet points and extract 3 to 6 key technical terms:

"""
${noteText.slice(0, 15000)}
"""`;

  try {
    const raw = await callGemini(prompt, { systemInstruction: system, jsonMode: true });
    const parsed = JSON.parse(cleanJsonString(raw));
    if (Array.isArray(parsed.bullets) && Array.isArray(parsed.key_terms)) {
      return {
        bullets: parsed.bullets.slice(0, 5).map(String),
        key_terms: parsed.key_terms.slice(0, 6).map(String),
      };
    }
  } catch (err) {
    console.warn('Gemini summarizeNote fallback engaged:', err);
  }

  // Fallback
  const sentences = (noteText.replace(/\s+/g, ' ').match(/[^.!?]+[.!?]/g) || [noteText])
    .map((s) => s.trim())
    .filter((s) => s.length > 25);
  const words = (x: string) => x.toLowerCase().match(/[a-z]{4,}/g) || [];
  const freq: Record<string, number> = {};
  words(noteText).forEach((w) => (freq[w] = (freq[w] || 0) + 1));

  return {
    bullets: sentences.slice(0, 4),
    key_terms: Object.entries(freq)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([w]) => w),
  };
}

/**
 * 3. AI Flashcard Generation:
 * Generates active-recall flashcard pairs from study notes.
 */
export async function geminiGenerateCards(
  noteText: string,
  topicTitle?: string
): Promise<Array<{ question: string; answer: string }>> {
  const system = `You are a spaced-repetition flashcard generator following SuperMemo/Anki principles.
Generate concise, atomic flashcards (3 to 6 cards).
Each card must test a single, unambiguous fact or concept.
Respond with pure JSON:
{
  "cards": [
    { "question": "Clear, direct question?", "answer": "Concise, precise answer (1-2 sentences)" }
  ]
}`;

  const prompt = `Create high-yield active recall flashcards from this note${topicTitle ? ` about ${topicTitle}` : ''}:

"""
${noteText.slice(0, 15000)}
"""`;

  try {
    const raw = await callGemini(prompt, { systemInstruction: system, jsonMode: true });
    const parsed = JSON.parse(cleanJsonString(raw));
    if (Array.isArray(parsed.cards) && parsed.cards.length > 0) {
      return parsed.cards.map((c: { question?: unknown; answer?: unknown }) => ({
        question: String(c.question || 'Concept Question'),
        answer: String(c.answer || 'Concept Answer'),
      }));
    }
  } catch (err) {
    console.warn('Gemini generateCards fallback engaged:', err);
  }

  return [
    {
      question: `What is the core premise of ${topicTitle || 'this topic'}?`,
      answer: noteText.slice(0, 120).trim() + '...',
    },
    {
      question: 'Key trade-off or pitfall to remember?',
      answer: 'Ensure careful handling of edge cases and memory/complexity constraints.',
    },
  ];
}

/**
 * 4. AI Quiz Generation:
 * Generates multiple choice questions with explanations.
 */
export async function geminiGenerateQuiz(
  noteText: string,
  topicTitle?: string
): Promise<
  Array<{
    question: string;
    options: string[];
    correct_index: number;
    explanation: string;
  }>
> {
  const system = `You are an academic examination author creating multiple-choice questions for university students.
Generate 3 to 5 realistic multiple-choice questions with 4 distinct options each.
Respond with pure JSON:
{
  "questions": [
    {
      "question": "Question text here?",
      "options": ["Option A", "Option B", "Option C", "Option D"],
      "correct_index": 0,
      "explanation": "Detailed explanation of why this answer is correct and others are wrong."
    }
  ]
}`;

  const prompt = `Generate a rigorous diagnostic quiz based on these study notes${topicTitle ? ` for ${topicTitle}` : ''}:

"""
${noteText.slice(0, 15000)}
"""`;

  try {
    const raw = await callGemini(prompt, { systemInstruction: system, jsonMode: true });
    const parsed = JSON.parse(cleanJsonString(raw));
    if (Array.isArray(parsed.questions) && parsed.questions.length > 0) {
      return parsed.questions.map((q: {
        question?: unknown;
        options?: unknown[];
        correct_index?: unknown;
        explanation?: unknown;
      }) => ({
        question: String(q.question || 'Diagnostic Question'),
        options: Array.isArray(q.options) && q.options.length === 4
          ? q.options.map(String)
          : ['True', 'False', 'Partially True', 'Cannot be determined'],
        correct_index:
          typeof q.correct_index === 'number' && q.correct_index >= 0 && q.correct_index <= 3
            ? q.correct_index
            : 0,
        explanation: String(q.explanation || 'Verified from core notes principles.'),
      }));
    }
  } catch (err) {
    console.warn('Gemini generateQuiz fallback engaged:', err);
  }

  return [
    {
      question: `Which statement best captures the primary concept of ${topicTitle || 'this subject'}?`,
      options: [
        'It optimizes execution speed while balancing system constraints.',
        'It guarantees infinite scalability without trade-offs.',
        'It is strictly limited to legacy architectures.',
        'It completely replaces standard indexing and caches.',
      ],
      correct_index: 0,
      explanation: 'System designs always operate within efficiency and memory resource trade-offs.',
    },
  ];
}

/**
 * 5. AI Syllabus Parser:
 * Transforms unstructured course outlines into structured topics.
 */
export async function geminiParseSyllabus(
  syllabusText: string
): Promise<
  Array<{
    name: string;
    subject: string;
    difficulty: 1 | 2 | 3;
    est_minutes: number;
  }>
> {
  const system = `You are a university academic advisor and curriculum planner.
Given a raw syllabus text, extract clean, distinct study topics.
Assign each topic:
- name: concise topic name (under 40 chars)
- subject: subject/course name (e.g., "Computer Science", "Algorithms", "Physics")
- difficulty: 1 (introductory), 2 (intermediate), or 3 (advanced/hard)
- est_minutes: realistic estimated initial study time (between 30 and 180 minutes, multiples of 15)

Respond with pure JSON:
{
  "topics": [
    { "name": "Topic Name", "subject": "Subject", "difficulty": 2, "est_minutes": 60 }
  ]
}`;

  const prompt = `Parse this syllabus into individual study topics:

"""
${syllabusText.slice(0, 15000)}
"""`;

  try {
    const raw = await callGemini(prompt, { systemInstruction: system, jsonMode: true });
    const parsed = JSON.parse(cleanJsonString(raw));
    if (Array.isArray(parsed.topics) && parsed.topics.length > 0) {
      return parsed.topics.map((t: {
        name?: unknown;
        subject?: unknown;
        difficulty?: unknown;
        est_minutes?: unknown;
      }) => {
        const diff = Number(t.difficulty);
        const difficulty = diff === 1 || diff === 2 || diff === 3 ? (diff as 1 | 2 | 3) : 2;
        const est = Math.max(30, Math.min(240, Number(t.est_minutes) || 60));
        return {
          name: String(t.name || 'Untitled Topic').slice(0, 45),
          subject: String(t.subject || 'General Study').slice(0, 35),
          difficulty,
          est_minutes: est,
        };
      });
    }
  } catch (err) {
    console.warn('Gemini parseSyllabus fallback engaged:', err);
  }

  // Fallback to simple line-based extraction
  const lines = syllabusText
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 3 && !l.startsWith('#'));
  return lines.slice(0, 8).map((line, idx) => ({
    name: line.replace(/^[\d.-]+\s*/, '').slice(0, 40),
    subject: 'Core Curriculum',
    difficulty: (idx % 3 === 0 ? 3 : idx % 2 === 0 ? 2 : 1) as 1 | 2 | 3,
    est_minutes: 60,
  }));
}

/**
 * 6. AI Routine & Burnout Guard Optimizer:
 * Analyzes the user's explicit routine inputs and context without any predefined 9-5 assumptions.
 */
export async function geminiOptimizeRoutine(
  routine: UserRoutine,
  examDate?: string | null,
  totalTopicsCount = 16
): Promise<AIRoutineOptimization> {
  const commitmentDesc = routine.has_commitments
    ? `${routine.commitment_label || 'Commitment'} from ${routine.commitment_start || '09:00'} to ${routine.commitment_end || '17:00'} on ${routine.commitment_days.map((d) => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d]).join(', ')}`
    : 'No fixed daily job or class commitments (flexible open schedule)';

  const system = `You are Meridian's adaptive study planner.
You do not make any predefined assumptions about standard 9-to-5 schedules.
Instead, you strictly evaluate the user's specific input: their commitment hours, days active, wake and sleep times, screen time, energy peaks, and personal fatigue notes.

Evaluate their context to:
1. Identify true available study hours outside their commitments, meals, and sleep.
2. Prevent burnout by recommending a daily study target that respects their personal sustainable threshold and workload.
3. Suggest study windows tailored to when they are actually free and alert.
4. Give actionable, non-generic advice.

Respond with pure JSON:
{
  "analysis": "2-3 concise sentences directly addressing the user's specific routine and schedule realities",
  "burnout_risk": "low" | "moderate" | "high" | "critical",
  "recommended_weekday_hours": number,
  "recommended_weekend_hours": number,
  "study_windows": [
    { "start": "HH:MM", "end": "HH:MM", "label": "Clear focus window label", "intensity": "light" | "moderate" | "deep" }
  ],
  "tips": [
    "Context-specific pacing tip 1",
    "Context-specific pacing tip 2"
  ]
}`;

  const prompt = `User Routine Context:
- Daily Commitments: ${commitmentDesc}
- Wake Time: ${routine.wake_time}
- Sleep Time: ${routine.sleep_time}
- Peak Focus Time: ${routine.peak_focus_time}
- Typical Daily Screen Time: ${routine.daily_screen_time_hours ? `${routine.daily_screen_time_hours} hours` : 'Not specified'}
- User Stated Sustainable Study Limit: ${routine.sustainable_daily_hours ? `${routine.sustainable_daily_hours} hours per day` : 'Not specified'}
- Personal Fatigue & Lifestyle Notes: ${routine.fatigue_notes || 'None provided'}
- Exam Target Date: ${examDate || 'Self-paced'}
- Total Topics: ${totalTopicsCount}
- Burnout Protection: ${routine.burnout_guard_enabled ? 'Active' : 'Disabled'}

Create a personalized, fatigue-safe schedule plan based strictly on their input.`;

  try {
    const raw = await callGemini(prompt, { systemInstruction: system, jsonMode: true });
    const parsed = JSON.parse(cleanJsonString(raw));
    if (parsed.analysis && parsed.recommended_weekday_hours) {
      return {
        analysis: String(parsed.analysis),
        burnout_risk: parsed.burnout_risk || 'moderate',
        recommended_weekday_hours: Math.max(
          0.5,
          Math.min(8, Number(parsed.recommended_weekday_hours) || 2)
        ),
        recommended_weekend_hours: Math.max(
          1,
          Math.min(8, Number(parsed.recommended_weekend_hours) || 3.5)
        ),
        study_windows: Array.isArray(parsed.study_windows) && parsed.study_windows.length > 0
          ? parsed.study_windows
          : [
              {
                start: '19:00',
                end: '20:30',
                label: 'Evening Focus Block',
                intensity: 'moderate',
              },
            ],
        tips: Array.isArray(parsed.tips) ? parsed.tips.slice(0, 4).map(String) : [],
      };
    }
  } catch (err) {
    console.warn('Gemini optimizeRoutine fallback engaged:', err);
  }

  // Pure dynamic calculation based on user's input
  const userPreferred = routine.sustainable_daily_hours || 3;
  const weekdayTarget = routine.has_commitments ? Math.min(userPreferred, 2.5) : userPreferred;
  const weekendTarget = Math.min(6, Math.max(weekdayTarget, userPreferred + 1));

  return {
    analysis: routine.has_commitments
      ? `Based on your schedule (${commitmentDesc}), your weekday study allocation is calibrated to ${weekdayTarget}h to protect against cognitive fatigue, reserving deeper blocks for non-commitment days.`
      : `With a flexible schedule, steady ${weekdayTarget}h daily sessions aligned with your ${routine.peak_focus_time.toLowerCase()} focus window will maintain progress without exhaustion.`,
    burnout_risk: routine.has_commitments ? 'moderate' : 'low',
    recommended_weekday_hours: weekdayTarget,
    recommended_weekend_hours: weekendTarget,
    study_windows: [
      {
        start: routine.has_commitments && routine.commitment_end ? routine.commitment_end : '10:00',
        end: '20:30',
        label: `${routine.peak_focus_time} Focus Session`,
        intensity: 'moderate',
      },
    ],
    tips: [
      'Take regular 5-minute movement breaks to reset focus.',
      routine.fatigue_notes ? `Take into account: "${routine.fatigue_notes}"` : 'Ensure consistent sleep and wake timing for memory retention.',
    ],
  };
}

export interface ExtractedCalendarItem {
  title: string;
  category: CalendarEventCategory;
  date: string; // YYYY-MM-DD
  time: string | null; // HH:MM or null
  end_time: string | null;
  location: string | null;
  priority: 'high' | 'medium' | 'low';
  source_type: 'email' | 'message';
  source_sender: string;
  summary: string;
}

function toIsoDateLocal(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function parseTimeFromText(text: string): string | null {
  // Match 12h like 2:30 PM, 9 AM, 11:00am
  const match12 = text.match(/\b(1[0-2]|0?[1-9])(?::([0-5]\d))?\s*(am|pm)\b/i);
  if (match12) {
    let hour = parseInt(match12[1], 10);
    const min = match12[2] ? parseInt(match12[2], 10) : 0;
    const mer = match12[3].toLowerCase();
    if (mer === 'pm' && hour < 12) hour += 12;
    if (mer === 'am' && hour === 12) hour = 0;
    return `${String(hour).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
  }
  // Match 24h like 14:30 or 09:00
  const match24 = text.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/);
  if (match24) {
    return `${String(parseInt(match24[1], 10)).padStart(2, '0')}:${match24[2]}`;
  }
  return null;
}

function parseDateFromText(text: string, refDateStr: string): string {
  const ref = new Date(`${refDateStr}T12:00:00`);
  const lower = text.toLowerCase();

  const isoMatch = text.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  if (isoMatch) return isoMatch[1];

  const months: Record<string, number> = {
    jan: 0, january: 0, feb: 1, february: 1, mar: 2, march: 2,
    apr: 3, april: 3, may: 4, jun: 5, june: 5, jul: 6, july: 6,
    aug: 7, august: 7, sep: 8, sept: 8, september: 8, oct: 9, october: 9,
    nov: 10, november: 10, dec: 11, december: 11,
  };
  const monthMatch = text.match(
    /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+(\d{1,2})(?:,?\s*(\d{4}))?\b/i
  );
  if (monthMatch) {
    const mIdx = months[monthMatch[1].toLowerCase()];
    const dayNum = parseInt(monthMatch[2], 10);
    const yearNum = monthMatch[3] ? parseInt(monthMatch[3], 10) : ref.getFullYear();
    if (mIdx !== undefined && dayNum >= 1 && dayNum <= 31) {
      return toIsoDateLocal(new Date(yearNum, mIdx, dayNum));
    }
  }

  if (lower.includes('tomorrow')) {
    const d = new Date(ref);
    d.setDate(d.getDate() + 1);
    return toIsoDateLocal(d);
  }
  if (lower.includes('today') || lower.includes('tonight')) {
    return refDateStr;
  }

  const weekdays = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  for (let i = 0; i < weekdays.length; i++) {
    if (lower.includes(weekdays[i])) {
      const d = new Date(ref);
      const diff = (i - d.getDay() + 7) % 7 || 7;
      d.setDate(d.getDate() + diff);
      return toIsoDateLocal(d);
    }
  }

  const fallback = new Date(ref);
  fallback.setDate(fallback.getDate() + 1);
  return toIsoDateLocal(fallback);
}

function detectCategory(text: string): CalendarEventCategory {
  const lower = text.toLowerCase();
  if (/\b(lecture|class|lab|seminar|tutorial|prof|course|syllabus)\b/.test(lower)) return 'lecture';
  if (/\b(meeting|sync|standup|call|zoom|google meet|teams|1:1|interview|huddle)\b/.test(lower)) return 'meeting';
  if (/\b(event|workshop|webinar|conference|hackathon|ceremony|session|talk)\b/.test(lower)) return 'event';
  return 'task';
}

function detectLocation(text: string): string | null {
  const roomMatch = text.match(/\b(Room\s+[A-Z0-9-]+|Hall\s+[A-Z0-9-]+|Lab\s+[A-Z0-9-]+|Auditorium\s*[A-Z0-9-]*)\b/i);
  if (roomMatch) return roomMatch[1];
  if (/\bzoom\b/i.test(text)) return 'Zoom';
  if (/\bgoogle\s*meet\b/i.test(text)) return 'Google Meet';
  if (/\bmicrosoft\s*teams\b|\bteams\s+call\b/i.test(text)) return 'Microsoft Teams';
  return null;
}

export function fallbackExtractCalendarEvents(
  messages: RawInboxMessage[],
  referenceDate?: string
): ExtractedCalendarItem[] {
  const refDate = referenceDate || toIsoDateLocal(new Date());
  const items: ExtractedCalendarItem[] = [];

  for (const msg of messages) {
    const combined = `${msg.subject ? msg.subject + '. ' : ''}${msg.body}`;
    // Skip clearly non-actionable promotional noise if any
    if (/\b(unsubscribe|newsletter only|no action needed)\b/i.test(combined) && !/\b(meeting|lecture|deadline|due|tomorrow|event)\b/i.test(combined)) {
      continue;
    }

    const titleSource = (msg.subject && msg.subject.trim()) || msg.body.split(/[.!?\n]/)[0].trim();
    const title = titleSource.length > 72 ? `${titleSource.slice(0, 69)}...` : titleSource || 'Upcoming Item';
    const category = detectCategory(combined);
    const date = parseDateFromText(combined, refDate);
    const time = parseTimeFromText(combined);
    const location = detectLocation(combined);
    const isHigh = /\b(urgent|asap|mandatory|important|deadline|exam|final|due)\b/i.test(combined);

    items.push({
      title,
      category,
      date,
      time,
      end_time: null,
      location,
      priority: isHigh ? 'high' : 'medium',
      source_type: msg.source,
      source_sender: msg.sender,
      summary: msg.body.trim().slice(0, 140),
    });
  }

  return items;
}

/**
 * 7. AI Inbox & Message Extraction:
 * Scans permitted emails and messages for upcoming meetings, lectures, events, and important tasks,
 * extracting exact dates and times (when mentioned) for the inbuilt calendar and inbox notifications.
 */
export async function geminiExtractCalendarEvents(
  messages: RawInboxMessage[],
  referenceDate?: string
): Promise<{ items: ExtractedCalendarItem[]; source: 'gemini' | 'fallback' }> {
  if (messages.length === 0) {
    return { items: [], source: 'fallback' };
  }

  const refDate = referenceDate || toIsoDateLocal(new Date());
  const system = `You are Meridian's AI Calendar & Inbox Assistant.
Analyze the user's permitted emails and messages and extract ONLY genuine upcoming meetings, lectures, events, and important tasks/deadlines.
Today's reference date is ${refDate}. Resolve relative dates (e.g., "today", "tomorrow", "this Friday", "next Monday") into exact YYYY-MM-DD dates based on ${refDate}.
If a specific time is mentioned, format it in 24-hour "HH:MM" (e.g., "14:30"). If NO time is mentioned in the message, set "time": null (do NOT invent a time).

Respond with pure JSON matching this exact structure:
{
  "items": [
    {
      "title": "Concise event or task title",
      "category": "meeting" | "lecture" | "event" | "task",
      "date": "YYYY-MM-DD",
      "time": "HH:MM" or null,
      "end_time": "HH:MM" or null,
      "location": "Room/Zoom/Link or null",
      "priority": "high" | "medium" | "low",
      "source_index": 0,
      "summary": "1-sentence actionable summary"
    }
  ]
}`;

  const formattedMessages = messages
    .map(
      (m, idx) =>
        `[${idx}] Source: ${m.source.toUpperCase()} | From: ${m.sender} | Subject: ${m.subject || '(none)'} | Received: ${m.received_at}\nBody: ${m.body}`
    )
    .join('\n\n---\n\n');

  const prompt = `Reference Date: ${refDate}\n\nMessages to analyze:\n${formattedMessages}`;

  try {
    const raw = await callGemini(prompt, { systemInstruction: system, jsonMode: true });
    const parsed = JSON.parse(cleanJsonString(raw));
    if (Array.isArray(parsed.items)) {
      const validCategories: CalendarEventCategory[] = ['meeting', 'lecture', 'event', 'task'];
      const validPriorities = ['high', 'medium', 'low'] as const;

      const items: ExtractedCalendarItem[] = parsed.items
        .filter((it: Record<string, unknown>) => it && typeof it.title === 'string' && typeof it.date === 'string')
        .map((it: Record<string, unknown>) => {
          const srcIdx = typeof it.source_index === 'number' && messages[it.source_index] ? it.source_index : 0;
          const srcMsg = messages[srcIdx];
          const cat = validCategories.includes(it.category as CalendarEventCategory)
            ? (it.category as CalendarEventCategory)
            : 'task';
          const prio = validPriorities.includes(it.priority as 'high' | 'medium' | 'low')
            ? (it.priority as 'high' | 'medium' | 'low')
            : 'medium';

          return {
            title: String(it.title).trim(),
            category: cat,
            date: /^\d{4}-\d{2}-\d{2}$/.test(String(it.date)) ? String(it.date) : refDate,
            time: typeof it.time === 'string' && /^\d{2}:\d{2}$/.test(it.time) ? it.time : null,
            end_time: typeof it.end_time === 'string' && /^\d{2}:\d{2}$/.test(it.end_time) ? it.end_time : null,
            location: typeof it.location === 'string' && it.location.trim() ? it.location.trim() : null,
            priority: prio,
            source_type: srcMsg.source,
            source_sender: srcMsg.sender,
            summary: typeof it.summary === 'string' ? it.summary.trim() : srcMsg.body.slice(0, 120),
          };
        });

      return { items, source: 'gemini' };
    }
  } catch (err) {
    console.warn('Gemini extractCalendarEvents fallback engaged:', err);
  }

  return {
    items: fallbackExtractCalendarEvents(messages, refDate),
    source: 'fallback',
  };
}
