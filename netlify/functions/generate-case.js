// Netlify funkcija — živi na serveru, posetioci je ne vide.
// Prima naslov i autora knjige od stranice, dodaje TAJNI API ključ
// (iz Netlify podešavanja, promenljiva ANTHROPIC_API_KEY) i pita
// Anthropic AI za dosije. Ključ nikad ne stiže do pregledača.
//
// NAPOMENA O BRZINI: besplatni serverless servisi (uklj. Netlify)
// automatski prekidaju poziv posle ~30 sekundi. Zato ovde tražimo
// od AI-ja kraći, sažetiji odgovor (manje max_tokens) i eksplicitno
// prekidamo poziv na 22s da dobijemo jasnu grešku umesto da nas
// platforma tiho ubije bez odgovora.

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

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 22000);

  try {
    const response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01"
      },
      body: JSON.stringify({
        model: "claude-haiku-4-5-20251001",
        max_tokens: 2000,
        system: systemPrompt,
        messages: [{ role: "user", content: userPrompt }]
      })
    });
    clearTimeout(timeoutId);

    if (!response.ok) {
      const errText = await response.text();
      console.error("Anthropic API greška:", response.status, errText);
      return { statusCode: 502, body: JSON.stringify({ error: "AI poziv nije uspeo.", detail: errText }) };
    }

    const raw = await response.json();
    const text = (raw.content || [])
      .filter((b) => b.type === "text")
      .map((b) => b.text)
      .join("\n")
      .replace(/```json|```/g, "")
      .trim();

    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch (parseErr) {
      console.error("JSON parsiranje nije uspelo. Sirovi tekst:", text.slice(0, 500));
      return { statusCode: 502, body: JSON.stringify({ error: "AI odgovor nije bio ispravan JSON." }) };
    }

    return {
      statusCode: 200,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(parsed)
    };
  } catch (err) {
    clearTimeout(timeoutId);
    if (err.name === "AbortError") {
      console.error("Poziv je predugo trajao (preko 22s) i prekinut je.");
      return { statusCode: 504, body: JSON.stringify({ error: "AI je predugo odgovarao. Pokušaj ponovo." }) };
    }
    console.error("Neočekivana greška:", err.message);
    return { statusCode: 500, body: JSON.stringify({ error: "Greška pri obradi dosijea.", detail: err.message }) };
  }
};
