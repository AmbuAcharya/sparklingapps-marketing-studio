export async function callGeminiJson<T>(
  systemPrompt: string,
  userPrompt: string
): Promise<{ data: T | null; mode: "live" | "demo"; error?: string }> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return { data: null, mode: "demo" };
  }

  const model = process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite";

  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: "user", parts: [{ text: userPrompt }] }],
          generationConfig: { responseMimeType: "application/json" }
        })
      }
    );

    if (!res.ok) {
      const errText = await res.text();
      return { data: null, mode: "demo", error: `Gemini API ${res.status}: ${errText.slice(0, 200)}` };
    }

    const json = await res.json();
    const rawText = json?.candidates?.[0]?.content?.parts?.[0]?.text || "{}";
    return { data: JSON.parse(rawText) as T, mode: "live" };
  } catch (err) {
    return {
      data: null,
      mode: "demo",
      error: err instanceof Error ? err.message : "Unknown Gemini error"
    };
  }
}
