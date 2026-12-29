import reactHooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';

// React Compiler and hooks rules only. Oxlint covers the rest through `vp check`.
export default [
    {
        ignores: ['resources/js/{actions,routes,wayfinder}/**'],
    },
    {
        files: ['resources/js/**/*.{ts,tsx}'],
        languageOptions: { parser: tseslint.parser },
        linterOptions: { reportUnusedDisableDirectives: 'off' },
        ...reactHooks.configs.flat['recommended-latest'],
    },
];
