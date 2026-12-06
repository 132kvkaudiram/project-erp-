import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({mode}) => {
  const env = loadEnv(mode, process.cwd(), '');
  const gemini = ['GEMINI_PRIMARY_KEY','GEMINI_SECONDARY_KEY','GEMINI_PREMIUM_KEY_2','GEMINI_PREMIUM_KEY_3','GEMINI_GENERAL_KEY_4','GEMINI_GENERAL_KEY_5']
    .map(name=>env[name]?.trim()).filter(Boolean);
  return {
  // Explicit allowlist. The Supabase service-role secret is never defined in
  // frontend code; only the owner-authorized OCR keys are bundled.
  define: { __KAURIRAM_OCR_KEYS__: JSON.stringify({gemini,zen:[env.OPENCODE_API_KEY_ADDITIONAL,env.OPENCODE_API_KEY_BUNDLED].map(k=>k?.trim()).filter(Boolean),openrouter:env.OPENROUTER_API_KEY?.trim()||'',groq:env.GROQ_API_KEY?.trim()||'',tokenharbor:env.TOKENHARBOR_API_KEY?.trim()||'',euron:env.EURON_API_KEY?.trim()||'',coarena:env.COARENA_API_KEY?.trim()||''}) },
  plugins: [react()],
  base: './',
  build: {
    outDir: 'dist',
    chunkSizeWarningLimit: 1500,
  },
  server: {
    host: true,
    port: 5173,
  },
}; });
