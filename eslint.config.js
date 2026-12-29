import reactHooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';

// These may give different last digits in different browsers.
const inexactMath = [
    'sin',
    'cos',
    'tan',
    'asin',
    'acos',
    'atan',
    'atan2',
    'sinh',
    'cosh',
    'tanh',
    'asinh',
    'acosh',
    'atanh',
    'exp',
    'expm1',
    'log',
    'log1p',
    'log2',
    'log10',
    'pow',
    'hypot',
    'cbrt',
];

// React Compiler and hooks rules, and the engine's own rules. Oxlint covers the
// rest through `vp check`.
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
    {
        // The engine must give the same answer on every computer.
        files: ['resources/js/game/sim/**'],
        rules: {
            'no-restricted-imports': [
                'error',
                {
                    patterns: [
                        {
                            group: ['three', 'three/**'],
                            message: 'The engine never draws.',
                        },
                    ],
                },
            ],
            'no-restricted-globals': [
                'error',
                ...[
                    'Date',
                    'performance',
                    'crypto',
                    'setTimeout',
                    'setInterval',
                    'requestAnimationFrame',
                    'window',
                    'document',
                    'navigator',
                    'self',
                    'globalThis',
                ].map((name) => ({
                    name,
                    message: 'The engine knows no clock and no page.',
                })),
            ],
            'no-restricted-properties': [
                'error',
                {
                    object: 'Math',
                    property: 'random',
                    message: 'Use the seeded generator in random.ts.',
                },
                ...inexactMath.map((property) => ({
                    object: 'Math',
                    property,
                    message: 'Browsers may differ. Use whole numbers.',
                })),
            ],
            'no-restricted-syntax': [
                'error',
                {
                    selector:
                        ":matches(BinaryExpression[operator='**'], AssignmentExpression[operator='**='])",
                    message: 'Browsers may differ. Multiply instead.',
                },
                {
                    selector: 'ImportExpression',
                    message: 'The engine loads everything up front.',
                },
            ],
        },
    },
];
