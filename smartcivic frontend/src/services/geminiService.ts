import { GoogleGenAI, Type } from "@google/genai";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || '' });

export interface DetectionResult {
  damageType: 'Pothole' | 'Crack' | 'Waste Management' | 'Street Light' | 'Water Leakage' | 'Public Safety' | 'None';
  severity: 'Low' | 'Medium' | 'High';
  description: string;
  confidence: number;
  usedCustomModel?: boolean;
}

export const geminiService = {
  async detectPothole(base64Image: string): Promise<DetectionResult> {
    // Check if custom model URL is provided
    const customUrl = import.meta.env.VITE_CUSTOM_MODEL_URL;
    if (customUrl) {
      try {
        const response = await fetch(customUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ image: base64Image })
        });
        if (response.ok) {
          const data = await response.json();
          // Assuming the custom model returns a structure compatible with DetectionResult
          // or we map it here.
          return {
            damageType: data.isPothole ? 'Pothole' : 'None',
            severity: data.severity || 'Medium',
            description: data.description || (data.isPothole ? 'Pothole detected by custom AI model.' : 'No pothole detected.'),
            confidence: data.confidence || 0.9,
            usedCustomModel: true
          };
        }
      } catch (error) {
        console.error("Custom model detection error, falling back to Gemini:", error);
      }
    }

    try {
      const model = "gemini-3-flash-preview";
      
      // Remove data:image/jpeg;base64, prefix if present
      const base64Data = base64Image.split(',')[1] || base64Image;

      const prompt = `Analyze this image of a road or civic infrastructure. 
      Identify if there is a pothole, crack, waste/garbage issue, street light issue, water leakage, or other public safety concern.
      
      As a Civic Infrastructure Expert, provide:
      - damageType: one of ["Pothole", "Crack", "Waste Management", "Street Light", "Water Leakage", "Public Safety", "None"]
      - severity: one of ["Low", "Medium", "High"]
      - description: a technical assessment of the damage and potential impact on traffic/safety.
      - confidence: a number between 0 and 1.
      
      If it's a Pothole, specifically look for depth and edge sharpness to determine severity.
      Return the result in JSON format.`;

      const response = await ai.models.generateContent({
        model,
        contents: [
          {
            parts: [
              { text: prompt },
              {
                inlineData: {
                  mimeType: "image/jpeg",
                  data: base64Data,
                },
              },
            ],
          },
        ],
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              damageType: { type: Type.STRING, enum: ["Pothole", "Crack", "Waste Management", "Street Light", "Water Leakage", "Public Safety", "None"] },
              severity: { type: Type.STRING, enum: ["Low", "Medium", "High"] },
              description: { type: Type.STRING },
              confidence: { type: Type.NUMBER }
            },
            required: ["damageType", "severity", "description", "confidence"]
          }
        }
      });

      const result = JSON.parse(response.text || '{}');
      return { ...result, usedCustomModel: false } as DetectionResult;
    } catch (error) {
      console.error("Gemini detection error:", error);
      return {
        damageType: 'None',
        severity: 'Low',
        description: 'Failed to analyze image.',
        confidence: 0
      };
    }
  }
};
