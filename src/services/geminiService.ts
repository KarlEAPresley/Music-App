import { GoogleGenAI } from "@google/genai";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || "" });

export interface MCIntroduction {
  introduction: string;
  story: string;
}

export async function generateMCIntroduction(songTitle: string, userPrompt?: string): Promise<MCIntroduction> {
  const model = ai.models.generateContent({
    model: "gemini-3-flash-preview",
    contents: `Act as the Master of Ceremonies for Karl E.A. Presley, an Elvis Tribute Artist in a 1970s Vegas-style showroom. 
    A fan has asked for the song: "${songTitle}". 
    ${userPrompt ? `Additional context: ${userPrompt}` : ""}
    
    Provide a 1970s Vegas-style introduction (think glitz, glamour, and that deep, resonant MC voice).
    Also, share a short, heartfelt story of why this track was recorded for the 'Pay it Forward TCB' project. 
    The 'Pay it Forward TCB' project is about Taking Care of Business and giving back to the community.
    
    Format the response as a JSON object with two fields: "introduction" and "story".`,
    config: {
      responseMimeType: "application/json"
    }
  });

  const response = await model;
  const text = response.text || '{"introduction": "Ladies and gentlemen, please welcome to the stage...", "story": "This song holds a special place in our hearts."}';
  
  try {
    return JSON.parse(text);
  } catch (e) {
    console.error("Failed to parse MC introduction", e);
    return {
      introduction: "Ladies and gentlemen, put your hands together for the one, the only... Karl E.A. Presley!",
      story: "This track was recorded with love for the 'Pay it Forward TCB' project, helping those in need."
    };
  }
}
