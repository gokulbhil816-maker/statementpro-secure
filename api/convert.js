export const config = {
  api: {
    bodyParser: {
      sizeLimit: '10mb',
    },
  },
};

export default async function handler(req, res) {
  // CORS headers
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  // API key from Vercel Environment Variable - never exposed to frontend
  const GEMINI_API_KEY = process.env.GEMINI_API_KEY;

  if (!GEMINI_API_KEY) {
    return res.status(500).json({ error: 'Server configuration error' });
  }

  try {
    const { pdfBase64, mimeType } = req.body;

    if (!pdfBase64) {
      return res.status(400).json({ error: 'PDF data required' });
    }

    const prompt = `You are a bank statement parser. Extract ALL transactions from this PDF bank statement.
Return ONLY valid JSON, no markdown, no explanation:
{
  "bank_name": "bank name here",
  "period": "statement period e.g. Jan 2024 - Mar 2024",
  "account_holder": "name or null",
  "currency": "INR",
  "opening_balance": "amount or null",
  "closing_balance": "amount or null",
  "transactions": [
    {
      "date": "DD/MM/YYYY",
      "description": "transaction description",
      "debit": "amount or null",
      "credit": "amount or null",
      "balance": "amount or null",
      "type": "debit or credit"
    }
  ]
}
Extract every single transaction row. If not a bank statement return {"error":"Not a bank statement"}.`;

    const geminiRes = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${GEMINI_API_KEY}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{
            parts: [
              {
                inline_data: {
                  mime_type: mimeType || 'application/pdf',
                  data: pdfBase64
                }
              },
              { text: prompt }
            ]
          }],
          generationConfig: {
            temperature: 0.1,
            maxOutputTokens: 4000
          }
        })
      }
    );

    const geminiData = await geminiRes.json();

    if (geminiData.error) {
      return res.status(400).json({ error: geminiData.error.message });
    }

    const text = geminiData.candidates?.[0]?.content?.parts
      ?.map(p => p.text || '')
      .join('') || '';

    const clean = text.replace(/```json|```/g, '').trim();
    const parsed = JSON.parse(clean);

    return res.status(200).json(parsed);

  } catch (err) {
    console.error('Convert error:', err);
    return res.status(500).json({ error: 'Processing failed: ' + err.message });
  }
}
