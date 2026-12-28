import ZAI from 'z-ai-web-dev-sdk';

async function main() {
  try {
    const zai = await ZAI.create();
    const response = await zai.chat.completions.create({
      messages: [
        { role: 'user', content: 'Reply with exactly: GLM_OK' }
      ],
      thinking: { type: 'disabled' }
    });
    console.log('GLM response:', response.choices[0]?.message?.content);
  } catch (e) {
    console.error('GLM error:', e);
  }
}
main();
