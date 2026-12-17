import { defineConfig } from 'eslint/config'
import reactHooks from 'eslint-plugin-react-hooks'
import tseslint from 'typescript-eslint'

export default defineConfig([
  { ignores: ['dist/'] },
  {
    files: ['src/**/*.{ts,tsx}', 'dev/**/*.{ts,tsx,js,mjs}', 'scripts/**/*.{ts,mjs}', 'vite.config.ts'],
    languageOptions: { parser: tseslint.parser },
    // Registered so the `@typescript-eslint/no-explicit-any` disable comments name a known rule. The rule stays off
    // until the remaining `any` types are gone, and unused disable comments are reported once it is on, since ESLint
    // can only report them for every rule or none.
    plugins: { '@typescript-eslint': tseslint.plugin },
    linterOptions: { reportUnusedDisableDirectives: 'off' },
    extends: [reactHooks.configs.flat.recommended],
    rules: {
      // These React Compiler rules read the UI's deliberate patterns as mistakes: a ref holding the latest callback or
      // the last shown value, read or written during render; location.hash, Date.now(), and performance.now() in event
      // handlers; and objects handed out by a hook for an animation loop to read. The UI isn't built with the compiler.
      'react-hooks/refs': 'off',
      'react-hooks/immutability': 'off',
      'react-hooks/globals': 'off',
      'react-hooks/purity': 'off',
      'react-hooks/preserve-manual-memoization': 'off',
      // State reset or derived in an effect is adjusted during render instead. What this rule still finds is state set
      // as a read starts, by a timer or animation, or from the page, which belongs in an effect.
      'react-hooks/set-state-in-effect': 'off',
    },
  },
])
