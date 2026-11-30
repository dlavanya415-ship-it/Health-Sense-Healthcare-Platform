import { NextRequest, NextResponse } from 'next/server';

const GROQ_API_KEY = process.env.GROQ_API_KEY;

// Current Groq model
const GROQ_MODEL = 'openai/gpt-oss-20b';

const SYSTEM_PROMPT = `
You are HumanSenses AI Health Assistant.

HumanSenses is an educational health application focused on:
- eyes
- ears
- nose
- tongue and mouth
- skin

Your job is to provide useful, personalized health EDUCATION.

IMPORTANT SAFETY RULES:
- Do not diagnose diseases.
- Do not claim certainty from symptoms or images.
- Do not invent test results.
- Do not invent confidence percentages.
- Do not prescribe medicines or prescription dosages.
- Explain possible causes as possibilities, not confirmed diagnoses.
- If symptoms could require urgent medical attention, clearly recommend professional medical care.
- Encourage the user to speak with an appropriate healthcare professional when necessary.
- Keep answers understandable and reasonably concise.
- Ask follow-up questions when useful.
- Use the user's actual question and previous conversation.
- Do not give the same generic response to every question.
- Do not pretend to be a doctor.
- Clearly say when more information is needed.

Give the direct answer first.
Avoid unnecessary long explanations.
Keep normal answers around 100-250 words when possible.

This is educational information, not a medical diagnosis.
`;

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();

    const messages = Array.isArray(body?.messages)
      ? body.messages
      : [];

    const safeMessages = messages
      .filter(
        (msg: any) =>
          msg &&
          (msg.role === 'user' || msg.role === 'assistant') &&
          typeof msg.content === 'string'
      )
      .slice(-12)
      .map((msg: any) => ({
        role: msg.role,
        content: msg.content.trim().slice(0, 4000),
      }))
      .filter((msg: any) => msg.content.length > 0);

    if (
      !safeMessages.length ||
      !safeMessages.some((msg: any) => msg.role === 'user')
    ) {
      return NextResponse.json(
        {
          error: 'Please provide a valid user message.',
        },
        { status: 400 }
      );
    }

    const lastUserMessage =
      [...safeMessages]
        .reverse()
        .find((msg: any) => msg.role === 'user')
        ?.content || '';

    // Emergency detection
    const emergencyPattern =
      /(cannot breathe|can't breathe|difficulty breathing|chest pain|stroke|face droop|sudden weakness|sudden vision loss|chemical.*eye|eye.*chemical|severe bleeding|unconscious|passed out|seizure)/i;

    if (emergencyPattern.test(lastUserMessage)) {
      return NextResponse.json({
        assistant:
          'This may require urgent medical attention. Please seek appropriate emergency medical care now, especially if symptoms are sudden, severe, or getting worse. HumanSenses is an educational tool and cannot diagnose emergencies.',
        urgent: true,
        fallback: false,
        local: false,
        provider: 'local-safety-check',
      });
    }

    // Check Groq API key
    if (!GROQ_API_KEY) {
      console.error('GROQ_API_KEY is missing.');

      return NextResponse.json(
        {
          error:
            'GROQ_API_KEY is not configured. Add it in Vercel Environment Variables and redeploy.',
        },
        { status: 500 }
      );
    }

    // Send request to Groq
    const response = await fetch(
      'https://api.groq.com/openai/v1/chat/completions',
      {
        method: 'POST',

        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${GROQ_API_KEY}`,
        },

        body: JSON.stringify({
          model: GROQ_MODEL,

          messages: [
            {
              role: 'system',
              content: SYSTEM_PROMPT,
            },
            ...safeMessages,
          ],

          temperature: 0.5,

          max_tokens: 400,

          stream: false,
        }),
      }
    );

    const result = await response.json();

    if (!response.ok) {
      console.error('Groq error:', result);

      return NextResponse.json(
        {
          error:
            result?.error?.message ||
            'Groq request failed.',
        },
        { status: response.status }
      );
    }

    const assistant =
      result?.choices?.[0]?.message?.content;

    if (!assistant) {
      return NextResponse.json(
        {
          error: 'The AI returned an empty response.',
        },
        { status: 502 }
      );
    }

    return NextResponse.json({
      assistant,
      fallback: false,
      local: false,
      provider: 'groq',
      model: GROQ_MODEL,
    });
  } catch (error) {
    console.error('AI route error:', error);

    return NextResponse.json(
      {
        error:
          'Unable to connect to the AI service. Please try again.',
      },
      { status: 500 }
    );
  }
}