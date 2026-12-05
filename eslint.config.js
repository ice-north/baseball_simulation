import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';

export default [
  {
    files: ['src/**/*.{js,jsx}'],
    languageOptions: { parserOptions: { ecmaFeatures: { jsx: true } } },
    plugins: { 'react-hooks': reactHooks },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
    },
  },
  // 名前の打ち間違い・import の忘れ（実行して初めて ReferenceError になる）を機械で拾う。
  // サーバー・道具は lint していなかった（監査22）。使っていない変数（no-unused-vars）はいま966件あるので、まだ入れない
  {
    files: ['src/**/*.{js,jsx}', 'server/**/*.mjs', 'api/**/*.mjs', 'tools/**/*.mjs'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: { ...globals.browser, ...globals.node },
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
    rules: { 'no-undef': 'error' },
  },
  // 乱数を返す比較関数での並べ替え（`arr.sort(() => Math.random() - 0.5)`）は、ブラウザでは同じ乱数列でも
  // 回すたびに並びが変わることがあった（2026-12-05、開幕日の早送りが揺れた）。混ぜるときは
  // src/game/rng.js の shuffleInPlace（Node の並べ替えと同じ結果をどこでも同じに出す）を使う。
  // 検査の道具（tools/）は Node で回すだけなので対象外
  {
    files: ['src/**/*.{js,jsx}', 'server/**/*.mjs', 'api/**/*.mjs'],
    rules: {
      'no-restricted-syntax': ['error', {
        selector: "CallExpression[callee.property.name='sort'] > :function CallExpression[callee.object.name='Math'][callee.property.name='random']",
        message: '乱数で並べ替えて混ぜない。src/game/rng.js の shuffleInPlace を使う',
      }],
    },
  },
];
