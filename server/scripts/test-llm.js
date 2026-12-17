/* Uji cepat sambungan keluar ke penyedia LLM tanpa membuka browser.
   Jalankan: npm run test:llm */
const config = require('../config');
const llm = require('../services/llm');

(async () => {
  if (!config.llmProviders.length) {
    console.error('Tidak ada penyedia LLM yang lengkap di .env. Lihat .env.example.');
    process.exit(1);
  }
  console.log(`Mencoba ${config.llmProviders.length} penyedia: ${config.llmProviders.map((p) => p.label).join(' → ')}`);

  const result = await llm.chat({
    messages: [{ role: 'user', content: 'Balas dengan satu kata: siap' }],
    maxTokens: 200,
  });

  if (!result.ok) {
    console.error('GAGAL. Rincian tiap penyedia:');
    result.attempts.forEach((a) => console.error(`- ${a.provider} (${a.model}): ${a.status || 'jaringan'} — ${a.error}`));
    process.exit(1);
  }

  console.log(`OK lewat ${result.provider} (${result.model}) dalam ${result.ms} ms.`);
  console.log(`Balasan: ${result.text.trim()}`);
  if (result.usage) {
    console.log(`Token: ${result.usage.prompt_tokens} masuk, ${result.usage.completion_tokens} keluar.`);
  }
})();
