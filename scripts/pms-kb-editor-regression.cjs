const assert = require('node:assert/strict')
const test = require('node:test')
const fs = require('node:fs')
const path = require('node:path')
const Module = require('node:module')
const ts = require('typescript')

function loadTs(name) {
  const filename = path.resolve(__dirname, '../src/views/kb/space', name)
  const instance = new Module(filename, module)
  instance.filename = filename
  instance.paths = Module._nodeModulePaths(path.dirname(filename))
  const compiled = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true }
  })
  instance._compile(compiled.outputText, filename)
  return instance.exports
}

const { renderKnowledgeMarkdown, isLegacyKnowledgeHtml } = loadTs('knowledgeMarkdown.ts')

test('Markdown 预览支持清单、嵌套列表、表格、代码并阻止危险链接', () => {
  const output = renderKnowledgeMarkdown('- [x] 完成\n- [ ] 待办\n  - 子项\n\n[x] 普通段落\n\n|甲|乙|\n|--|--|\n|1|2|\n\n```html\n<script>alert(1)</script>\n```\n\n[不安全](javascript:alert(1))')
  assert.equal((output.match(/kb-task-checkbox/g) || []).length, 2)
  assert.match(output, /已完成/)
  assert.match(output, /未完成/)
  assert.match(output, /<table>/)
  assert.match(output, /&lt;script&gt;/)
  assert.doesNotMatch(output, /href="javascript:/)
  assert.match(renderKnowledgeMarkdown('[正常](https://example.com)'), /rel="noopener noreferrer"/)
})

test('旧富文本保留结构交由 DOMPurify 清洗，Markdown 代码块不误判为旧正文', () => {
  const html = '<p>旧正文<strong>加粗</strong></p>'
  assert.equal(isLegacyKnowledgeHtml(html), true)
  assert.equal(renderKnowledgeMarkdown(html), html)
  assert.equal(isLegacyKnowledgeHtml('```html\n<p>例子</p>\n```'), false)
  assert.match(renderKnowledgeMarkdown('   '), /暂无内容/)
})
