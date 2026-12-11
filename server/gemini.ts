import { GoogleGenAI, Type } from '@google/genai';
import crypto from 'crypto';
import JSZip from 'jszip';
import type {
  DifficultyLevel,
  LanguageCode,
  Question,
  QuestionBankItem,
  QuestionType,
} from '../src/types/quizverse.ts';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY belum dikonfigurasi di server. Silakan atur GEMINI_API_KEY di panel Settings > Secrets.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

const QUESTION_BATCH_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    questions: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          text: { type: Type.STRING, description: 'Clear question stem.' },
          type: { type: Type.STRING, description: 'Either multiple_choice or true_false' },
          category: { type: Type.STRING, description: 'Concise topic sub-category.' },
          difficulty: { type: Type.STRING, description: 'easy, medium, hard, or expert' },
          explanation: { type: Type.STRING, description: 'Concise factual explanation of the correct answer.' },
          options: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                text: { type: Type.STRING },
                isCorrect: { type: Type.BOOLEAN },
              },
              required: ['text', 'isCorrect'],
            },
          },
          aiQc: {
            type: Type.OBJECT,
            properties: {
              sourceRelevance: { type: Type.STRING, description: 'pass or review' },
              answerKeyValid: { type: Type.BOOLEAN },
              ambiguityCheck: { type: Type.STRING, description: 'clear or possible_ambiguity' },
              explanationConsistent: { type: Type.BOOLEAN },
              difficultyMatch: { type: Type.BOOLEAN },
              notes: { type: Type.STRING, description: 'Short QC note for host review.' },
            },
            required: [
              'sourceRelevance',
              'answerKeyValid',
              'ambiguityCheck',
              'explanationConsistent',
              'difficultyMatch',
              'notes',
            ],
          },
        },
        required: ['text', 'type', 'category', 'difficulty', 'explanation', 'options', 'aiQc'],
      },
    },
  },
  required: ['questions'],
};

interface RawGeneratedQuestion {
  text: string;
  type: string;
  category: string;
  difficulty: string;
  explanation: string;
  options: Array<{ text: string; isCorrect: boolean }>;
  aiQc: {
    sourceRelevance: string;
    answerKeyValid: boolean;
    ambiguityCheck: string;
    explanationConsistent: boolean;
    difficultyMatch: boolean;
    notes: string;
  };
}

function normalizeGeneratedQuestions(
  rawList: RawGeneratedQuestion[],
  config: {
    difficulty: DifficultyLevel;
    questionType: QuestionType | 'mixed';
    optionCount: number;
    durationSec: number;
    basePoints: number;
    maxSpeedBonus: number;
    source: 'ai_topic' | 'ai_document' | 'question_bank';
  }
): Question[] {
  return rawList.map((raw) => {
    const qType: QuestionType =
      raw.type === 'true_false' || raw.options.length === 2 ? 'true_false' : 'multiple_choice';
    let opts = (raw.options || []).slice(0, qType === 'true_false' ? 2 : Math.max(2, Math.min(5, config.optionCount)));
    // Guarantee exactly 1 correct answer
    const correctIndex = opts.findIndex((o) => o.isCorrect);
    if (correctIndex === -1 && opts.length > 0) {
      opts[0].isCorrect = true;
    } else {
      opts = opts.map((o, idx) => ({ ...o, isCorrect: idx === correctIndex }));
    }

    const diffValues: DifficultyLevel[] = ['easy', 'medium', 'hard', 'expert'];
    const normalizedDiff = diffValues.includes(raw.difficulty as DifficultyLevel)
      ? (raw.difficulty as DifficultyLevel)
      : config.difficulty;

    return {
      id: `q_ai_${crypto.randomBytes(5).toString('hex')}`,
      text: raw.text,
      type: qType,
      difficulty: normalizedDiff,
      category: raw.category || 'General',
      durationSec: config.durationSec,
      basePoints: config.basePoints,
      maxSpeedBonus: config.maxSpeedBonus,
      explanation: raw.explanation,
      source: config.source,
      approved: false,
      options: opts.map((o, i) => ({
        id: `opt_${crypto.randomBytes(4).toString('hex')}_${i}`,
        text: o.text,
        isCorrect: Boolean(o.isCorrect),
      })),
      aiQc: {
        sourceRelevance: raw.aiQc?.sourceRelevance === 'review' ? 'review' : 'pass',
        answerKeyValid: raw.aiQc?.answerKeyValid ?? true,
        ambiguityCheck: raw.aiQc?.ambiguityCheck === 'possible_ambiguity' ? 'possible_ambiguity' : 'clear',
        explanationConsistent: raw.aiQc?.explanationConsistent ?? true,
        difficultyMatch: raw.aiQc?.difficultyMatch ?? true,
        notes: raw.aiQc?.notes || 'Verified against prompt & quality rubric.',
      },
    };
  });
}

export async function generateQuizFromTopic(params: {
  topic: string;
  language: LanguageCode;
  count: number;
  difficulty: DifficultyLevel;
  questionType: QuestionType | 'mixed';
  optionCount: number;
  durationSec: number;
  basePoints: number;
  maxSpeedBonus: number;
}): Promise<Question[]> {
  const ai = getGeminiClient();
  const langLabel = params.language === 'id' ? 'Indonesian (Bahasa Indonesia)' : 'English';
  const typeInstruction =
    params.questionType === 'mixed'
      ? `Mix multiple_choice (with ${params.optionCount} options) and true_false (2 options: ${params.language === 'id' ? 'Benar / Salah' : 'True / False'}).`
      : params.questionType === 'true_false'
        ? `All questions must be true_false with exactly 2 options (${params.language === 'id' ? 'Benar / Salah' : 'True / False'}).`
        : `All questions must be multiple_choice with exactly ${params.optionCount} options.`;

  const prompt = `Generate exactly ${params.count} distinct, non-duplicate quiz questions on the topic: "${params.topic}".
Language: ${langLabel}.
Target difficulty: ${params.difficulty}.
Format rule: ${typeInstruction}
Strict Quality Control requirements:
- Exactly ONE option per question must have isCorrect: true.
- Avoid ambiguous phrasing, "all of the above", or overlapping distractors.
- Provide a clear factual explanation matching the correct option.
- Populate aiQc verifying sourceRelevance, answerKeyValid, ambiguityCheck, explanationConsistent, difficultyMatch, and concise notes.`;

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: prompt,
    config: {
      systemInstruction:
        'You are the QUIZVERSE AI Quiz Studio engine. Output strictly valid JSON matching the schema, with zero markdown wrappers.',
      responseMimeType: 'application/json',
      responseSchema: QUESTION_BATCH_SCHEMA,
    },
  });

  const parsed = JSON.parse((response.text || '{"questions":[]}').trim()) as {
    questions: RawGeneratedQuestion[];
  };
  return normalizeGeneratedQuestions(parsed.questions || [], {
    ...params,
    source: 'ai_topic',
  });
}

export async function extractDocumentText(params: {
  filename: string;
  mimeType: string;
  base64Data: string;
}): Promise<{ extractedText: string; isPdf: boolean }> {
  const lower = params.filename.toLowerCase();
  if (params.mimeType === 'application/pdf' || lower.endsWith('.pdf')) {
    return { extractedText: '[PDF Binary Document]', isPdf: true };
  }

  const buf = Buffer.from(params.base64Data, 'base64');

  if (lower.endsWith('.docx')) {
    const zip = await JSZip.loadAsync(buf);
    const docXml = await zip.file('word/document.xml')?.async('string');
    if (!docXml) throw new Error('File DOCX tidak memiliki word/document.xml yang valid.');
    const text = docXml
      .replace(/<w:p[^>]*>/g, '\n')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    return { extractedText: text, isPdf: false };
  }

  if (lower.endsWith('.pptx')) {
    const zip = await JSZip.loadAsync(buf);
    const slideFiles = Object.keys(zip.files)
      .filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name))
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    if (slideFiles.length === 0) throw new Error('File PPTX tidak memiliki slide XML yang dapat diekstrak.');
    const chunks: string[] = [];
    for (const sf of slideFiles) {
      const xml = await zip.file(sf)?.async('string');
      if (xml) {
        const clean = xml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
        if (clean) chunks.push(clean);
      }
    }
    return { extractedText: chunks.join('\n\n'), isPdf: false };
  }

  // Plain text / Markdown / CSV
  return { extractedText: buf.toString('utf-8'), isPdf: false };
}

export async function generateQuizFromDocument(params: {
  filename: string;
  mimeType: string;
  base64Data?: string;
  rawText?: string;
  language: LanguageCode;
  count: number;
  difficulty: DifficultyLevel;
  questionType: QuestionType | 'mixed';
  optionCount: number;
  durationSec: number;
  basePoints: number;
  maxSpeedBonus: number;
}): Promise<{ questions: Question[]; extractedPreview: string; wordCount: number }> {
  const ai = getGeminiClient();
  const langLabel = params.language === 'id' ? 'Indonesian (Bahasa Indonesia)' : 'English';
  const typeInstruction =
    params.questionType === 'mixed'
      ? `Mix multiple_choice (${params.optionCount} options) and true_false (2 options).`
      : params.questionType === 'true_false'
        ? 'All questions must be true_false with 2 options.'
        : `All questions must be multiple_choice with ${params.optionCount} options.`;

  const instructionPrompt = `Analyze the attached source material ("${params.filename}") and generate exactly ${params.count} accurate quiz questions strictly grounded in its content.
Language: ${langLabel}.
Target difficulty: ${params.difficulty}.
Format: ${typeInstruction}
Ensure every question has exactly one correct option (isCorrect: true), clear explanation referencing the material, and complete aiQc evaluation.`;

  let contents: Parameters<typeof ai.models.generateContent>[0]['contents'];
  let preview = '';
  let wordCount = 0;

  if (params.rawText && params.rawText.trim().length > 0) {
    const clipped = params.rawText.trim().slice(0, 45000);
    preview = clipped.slice(0, 320);
    wordCount = clipped.split(/\s+/).length;
    contents = `${instructionPrompt}\n\n--- SOURCE MATERIAL ---\n${clipped}`;
  } else if (params.base64Data) {
    const extracted = await extractDocumentText({
      filename: params.filename,
      mimeType: params.mimeType,
      base64Data: params.base64Data,
    });
    if (extracted.isPdf) {
      preview = `PDF Document: ${params.filename} (${Math.round((params.base64Data.length * 0.75) / 1024)} KB)`;
      wordCount = 0;
      contents = {
        parts: [
          {
            inlineData: {
              mimeType: 'application/pdf',
              data: params.base64Data,
            },
          },
          { text: instructionPrompt },
        ],
      };
    } else {
      const clipped = extracted.extractedText.slice(0, 45000);
      if (!clipped) throw new Error('Tidak ada teks yang dapat diekstrak dari dokumen.');
      preview = clipped.slice(0, 320);
      wordCount = clipped.split(/\s+/).length;
      contents = `${instructionPrompt}\n\n--- EXTRACTED DOCUMENT (${params.filename}) ---\n${clipped}`;
    }
  } else {
    throw new Error('Dokumen atau teks sumber harus disediakan.');
  }

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents,
    config: {
      systemInstruction:
        'You are the QUIZVERSE Document-to-Quiz extraction engine. Ground every question in the provided material and output valid JSON matching the schema.',
      responseMimeType: 'application/json',
      responseSchema: QUESTION_BATCH_SCHEMA,
    },
  });

  const parsed = JSON.parse((response.text || '{"questions":[]}').trim()) as {
    questions: RawGeneratedQuestion[];
  };
  const questions = normalizeGeneratedQuestions(parsed.questions || [], {
    ...params,
    source: 'ai_document',
  });

  return { questions, extractedPreview: preview, wordCount };
}

export async function generateVariationsFromBank(params: {
  sourceItems: QuestionBankItem[];
  language: LanguageCode;
  count: number;
  difficulty: DifficultyLevel;
  optionCount: number;
  durationSec: number;
  basePoints: number;
  maxSpeedBonus: number;
}): Promise<Question[]> {
  const ai = getGeminiClient();
  const langLabel = params.language === 'id' ? 'Indonesian (Bahasa Indonesia)' : 'English';
  const seedSummary = params.sourceItems
    .map(
      (item, idx) =>
        `${idx + 1}. [${item.category} / ${item.difficulty}] ${item.text} (Answer: ${
          item.options.find((o) => o.isCorrect)?.text || ''
        })`
    )
    .join('\n');

  const prompt = `Using these Question Bank items as conceptual seeds, create ${params.count} fresh, non-duplicate variation questions testing related concepts at difficulty "${params.difficulty}" in ${langLabel}.
Each multiple_choice question should have ${params.optionCount} options and exactly one correct answer.
Seed Questions:
${seedSummary}`;

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: prompt,
    config: {
      systemInstruction:
        'You are the QUIZVERSE Question Bank variation generator. Output valid JSON matching the schema.',
      responseMimeType: 'application/json',
      responseSchema: QUESTION_BATCH_SCHEMA,
    },
  });

  const parsed = JSON.parse((response.text || '{"questions":[]}').trim()) as {
    questions: RawGeneratedQuestion[];
  };

  return normalizeGeneratedQuestions(parsed.questions || [], {
    difficulty: params.difficulty,
    questionType: 'multiple_choice',
    optionCount: params.optionCount,
    durationSec: params.durationSec,
    basePoints: params.basePoints,
    maxSpeedBonus: params.maxSpeedBonus,
    source: 'question_bank',
  });
}
