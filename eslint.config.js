import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';

// JSX の部品の名前（`<Foo />`）が定義されているか。ESLint 9 の no-undef は JSX の名前を数えないので、
// .jsx でいちばん起きやすい「部品の import 忘れ」が描いたときの ReferenceError まで分からなかった（監査23）。
// eslint-plugin-react の jsx-no-undef と同じことだけを、依存を足さずに行う
const jsxNoUndef = {
  meta: { type: 'problem', messages: { undef: "'{{name}}' is not defined (JSX)" } },
  create(context) {
    const defined = (scope, name) => {
      for (let s = scope; s; s = s.upper) if (s.set.has(name)) return true;
      return false;
    };
    return {
      JSXOpeningElement(node) {
        // <Foo> と <Foo.Bar> の頭だけを見る（<div> のような小文字の要素・<a:b> は見ない）
        let name = node.name;
        while (name.type === 'JSXMemberExpression') name = name.object;
        if (name.type !== 'JSXIdentifier' || !/^[A-Z]/.test(name.name)) return;
        const scope = context.sourceCode.getScope(node);
        if (!defined(scope, name.name) && !(name.name in globals.browser))
          context.report({ node: name, messageId: 'undef', data: { name: name.name } });
      },
    };
  },
};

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
    plugins: { local: { rules: { 'jsx-no-undef': jsxNoUndef } } },
    rules: { 'no-undef': 'error', 'local/jsx-no-undef': 'error' },
  },
];
