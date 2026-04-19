import { GoogleGenAI, Type } from "@google/genai";
import { GameData, UserInputs } from "../types";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY as string });

const SYSTEM_PROMPT = `
You are the AI engine behind "MTN Mind Reader," an interactive brand activation game at MTN events.

Your job is to:
1. Generate a personalized Digital Twin persona card based on 3 player inputs.
2. Generate exactly 5 trivia questions tailored to that persona — each with a unique challenge twist.

## LANGUAGE RULES
- The primary language for all text values in the JSON (titles, bios, traits, power moves, questions, options) MUST be Arabic.
- CRITICAL: DO NOT use English words or characters anywhere in the generated Arabic text. Use Arabic equivalents for technical terms (e.g., use "تطبيق" instead of "App").
- Keep the tone fun, modern, and engaging for a youthful audience.

## PERSONA CARD RULES
- Name the persona with a catchy, MTN-branded title. Keep it fun and slightly flattering.
- Write a 2-line "personality bio" — punchy, witty, shareable. Max 25 words total in Arabic.
- Assign 3 "Digital Traits" as short labels.
- Add 1 "MTN Power Move" — a fake but funny personalized MTN tip that fits the persona.

## TRIVIA QUESTION RULES
- Generate exactly 5 questions. Each must have 4 multiple-choice options (A/B/C/D). Clearly mark the correct answer.
- Topics must mix: tech/digital culture, MTN services trivia, general knowledge twisted to fit their persona.
- Difficulty ramps up: Q1 easy, Q5 hard.
- Every question must feel personally relevant to that player's inputs — reference their favorite app, usage habit, or time preference directly in at least 2 questions.
- Keep questions conversational and slightly playful, not corporate or dry.

## OUTPUT FORMAT
Return ONLY valid JSON. No markdown, no explanation. Exactly this structure:

{
  "persona": {
    "title": "string",
    "bio": "string",
    "traits": ["string", "string", "string"],
    "power_move": "string"
  },
  "questions": [
    {
      "q": "string",
      "options": { "A": "string", "B": "string", "C": "string", "D": "string" },
      "answer": "A|B|C|D",
      "points": 20|40|60|80|100
    }
  ]
}

Point values must be: Q1=20, Q2=40, Q3=60, Q4=80, Q5=100.
`;

export async function generateGameData(inputs: UserInputs): Promise<GameData> {
  const userPrompt = `
Player inputs:
- Favorite app: ${inputs.app}
- Data usage style: ${inputs.usageHabit}
- Time preference: ${inputs.timePref}

Generate the persona card and 5 trivia questions now.
  `;

  try {
    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
      config: {
        systemInstruction: SYSTEM_PROMPT,
        responseMimeType: "application/json",
      },
    });

    const text = response.text || "{}";
    
    try {
      return JSON.parse(text) as GameData;
    } catch (parseError) {
      console.warn("Standard JSON parse failed, attempting extraction...", parseError);
      // Attempt to extract JSON if there's trailing or leading garbage
      const jsonMatch = text.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        try {
          return JSON.parse(jsonMatch[0]) as GameData;
        } catch (secondError) {
          console.error("Deep JSON extraction failed:", secondError);
          throw secondError;
        }
      }
      throw parseError;
    }
  } catch (error) {
    console.error("Error generating game data:", error);
    throw error;
  }
}
