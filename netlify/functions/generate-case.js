// Netlify funkcija — živi na serveru, posetioci je ne vide.
// Prima naslov i autora knjige od stranice, dodaje TAJNI API ključ
// (iz Netlify podešavanja, promenljiva ANTHROPIC_API_KEY) i pita
// Anthropic AI za dosije. Ključ nikad ne stiže do pregledača.

exports.handler = async (event) => {
  if (event.httpMethod !== "POST") {
    return { statusCode: 405, body: JSON.stringify({ error: "Samo POST." }) };
  }

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    return {
      statusCode: 500,
      body: JSON.stringify({ error: "ANTHROPIC_API_KEY nije podešen u Netlify podešavanjima." })
    };
  }

  let payload;
  try {
    payload = JSON.parse(event.body || "{}");
  } catch {
    return { statusCode: 400, body: JSON.stringify({ error: "Neispravan zahtev." }) };
  }

  const { systemPrompt, userPrompt } = payload;
  if (!systemPrompt || !userPrompt) {
    return { statusCode: 400, body: JSON.stringify({ error: "Nedostaju podaci o knjizi." }) };
  }

  try {
    const response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01"
      },
      body: JSON.stringify({
        model: "claude-sonnet-4-6",
        max_tokens: 1600,
        system: systemPrompt,
        messages: [{ role: "user", content: userPrompt }]
      })
    });

    if (!response.ok) {
      const errText = await response.text();
      return { statusCode: 502, body: JSON.stringify({ error: "AI poziv nije uspeo.", detail: errText }) };
    }

    const raw = await response.json();
    const text = (raw.content || [])
      .filter((b) => b.type === "text")
      .map((b) => b.text)
      .join("\n")
      .replace(/```json|```/g, "")
      .trim();

    // Vraćamo parsiran JSON dosije stranici
    const parsed = JSON.parse(text);
    return {
      statusCode: 200,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(parsed)
    };
  } catch (err) {
    return { statusCode: 500, body: JSON.stringify({ error: "Greška pri obradi dosijea." }) };
  }
};
