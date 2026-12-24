import fs from 'node:fs';
const bundle = fs.readFileSync('dist/bundle.js', 'utf8');
const glue = fs.readFileSync('glue.js', 'utf8');
const rules = [
  { key: '360zy-decl', title: '360zy直连', host: 'https://360zy.com', code: fs.readFileSync('rules/rule-decl.js', 'utf8') },
  { key: 'huyazy-js', title: 'huyazy(js片段)', host: 'https://huyazy.com', code: fs.readFileSync('rules/rule-js.js', 'utf8') },
  { key: 'rttks', title: '人人影视', host: 'https://www.rttks.com', code: fs.readFileSync('rules/rule-360-await.js', 'utf8') }
];
// 官方静态校验要求：文件开头是 WidgetMetadata 字面量（可含注释）→ 把 meta 块提到最前面
const metaStart = glue.indexOf('var WidgetMetadata');
const metaEnd = glue.indexOf('\n};', metaStart) + 3;
const metaBlock = glue.slice(metaStart, metaEnd);
const glueRest = glue.slice(0, metaStart) + glue.slice(metaEnd);
const out = '/* rex-drpy3 prototype: drpy3 engine bundle + Rex glue. built ' + new Date().toISOString() + ' */\n'
  + metaBlock + '\n' + bundle + '\n' + glueRest.replace('/*__RULES__*/', JSON.stringify(rules));
fs.writeFileSync('dist/rex-drpy3.js', out);
console.log('dist/rex-drpy3.js', out.length, 'bytes; rules', rules.map(r => r.title).join(', '));
