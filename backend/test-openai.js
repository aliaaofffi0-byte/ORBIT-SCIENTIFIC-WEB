require('dotenv').config();

const OpenAI = require('openai');

async function main() {
  const client = new OpenAI({
    apiKey: process.env.OPENAI_API_KEY,
  });

  const response = await client.responses.create({
    model: process.env.OPENAI_MODEL || "gpt-5.6",
    input: "جاوب باللهجة العراقية: شنو تأثير المعادن الثقيلة على كبد الأسماك؟"
  });

  console.log(response.output_text);
}

main().catch(console.error);
