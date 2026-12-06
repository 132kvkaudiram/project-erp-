// Flat-config equivalent of eslint-noundef.json (ESLint v10)
// Self-contained — no @eslint/js import needed for a pure no-undef scan.
// NOTE (04-Sep-2026): added explicit `files` patterns so .jsx sources
// are actually linted (flat-config default only matches .js/.mjs),
// and the `process` global for node test scripts.
export default [
  {
    files: ['src/**/*.{js,jsx}', 'scripts/**/*.{js,mjs}'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      parserOptions: { ecmaFeatures: { jsx: true } },
      globals: {
        // browser env
        window: 'readonly', document: 'readonly', console: 'readonly',
        __KAURIRAM_OCR_KEYS__: 'readonly',
        fetch: 'readonly', localStorage: 'readonly', Image: 'readonly',
        createImageBitmap: 'readonly', AbortController: 'readonly',
        setTimeout: 'readonly', clearTimeout: 'readonly', URL: 'readonly',
        CustomEvent: 'readonly', FormData: 'readonly',
        FileReader: 'readonly', navigator: 'readonly', alert: 'readonly',
        confirm: 'readonly', performance: 'readonly',
        Blob: 'readonly',
        // node (test scripts)
        process: 'readonly',
        // node globals reused by src modules (bytesToBase64 etc.)
        Buffer: 'readonly',
        // web encoders reused cross-environment
        btoa: 'readonly', atob: 'readonly',
        URLSearchParams: 'readonly',
        TextEncoder: 'readonly', TextDecoder: 'readonly',
        setInterval: 'readonly', clearInterval: 'readonly',
        // web APIs used by HTTP / fetch wrappers in tests + src
        Response: 'readonly', ReadableStream: 'readonly',
      },
    },
    rules: {
      'no-undef': 'error',
      // register the rule name so legacy /* eslint-disable … */
      // comments in sources don't raise "rule not found"
      'react-hooks/exhaustive-deps': 'off',
    },
  },
];
