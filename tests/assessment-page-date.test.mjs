import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import ts from 'typescript'
import * as jsx from 'react/jsx-runtime'
import { renderToStaticMarkup } from 'react-dom/server'
import { olderAssessment } from '../lib/watchlist-recommendations.mjs'

const source = readFileSync('app/assessments/[symbol]/page.tsx','utf8')
const js = ts.transpileModule(source, { compilerOptions: {
  module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022,
} }).outputText

test('render an actual session date and a timestamp crossing midnight in Perth together', async()=>{
  const detail = {
    instrument: { symbol:'ABC', instrument_name:'Example' },
    assessment: { assessment_date:'2026-11-02', rating:'Hold', confidence:55, score:50 },
    sourceCutoff:'2026-11-02T18:19:20.000+00:00', convergence:null, evidence:[],
  }
  const modules = {
    'react/jsx-runtime': jsx, 'next/link': {default:'a'}, 'next/navigation': {},
    '@/lib/dashboard': { getAssessmentDetail: async()=>detail },
    '@/lib/watchlist-recommendations.mjs': { olderAssessment },
  }
  const exports = {}
  vm.runInNewContext(js, {exports,require:name=>modules[name]})
  const html=renderToStaticMarkup(await exports.default({params:Promise.resolve({symbol:'abc'})}))
  assert.doesNotMatch(html,/Invalid time|not available yet/)
  assert.match(html,/Independent AI research through 03 Nov 2026/)
  assert.match(html,/02 Nov 2026/)
  assert.match(html,/AI Supporting Evidence/)
})
