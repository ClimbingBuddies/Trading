import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import ts from 'typescript'
import * as jsx from 'react/jsx-runtime'
import { renderToStaticMarkup } from 'react-dom/server'

const story = { category: 'regulatory', headline: 'Quarterly results', summary: 'Revenue grew',
  rationale: 'New contracts', source_url: 'https://example.org/report',
  published_at: '2026-11-02T10:00Z', observed_at: '2026-11-03T10:00Z' }
const source = readFileSync('components/CompanyUpdates.tsx','utf8')
const js = ts.transpileModule(source, { compilerOptions: {
  module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022,
} }).outputText

async function show(data, { viewer='signed', change=false, switchViewer=false, error=null }={}) {
  const state = [viewer,0,undefined], effects = [], calls = []
  let i = 0
  const modules = {
    react: {
      useState() { const slot=i++; return [state[slot], v=>{ state[slot]=v }] },
      useEffect(cb) { effects.push(cb) },
    },
    'react/jsx-runtime': jsx,
    'next/link': { default: 'a' },
    './CompanyUpdates.module.css': { default: {} },
    '@/lib/supabase-browser': { getBrowserSupabase: () => ({
      async rpc(name,args) { calls.push([name,args.p_instrument_id]); return {data,error} },
    }) },
  }
  const exports = {}
  vm.runInNewContext(js, { exports, URL, require: name=>modules[name] })
  function render(instrumentId) {
    i=0
    return renderToStaticMarkup(jsx.jsx(exports.default,{instrumentId,symbol:'ABC'}))
  }
  render('first')
  effects[1]()
  await new Promise(resolve=>setImmediate(resolve))
  assert.deepEqual(calls,viewer ? [['company_research_updates_v1','first']] : [])
  if (switchViewer) state[0]='someone-else'
  return render(change ? 'second' : 'first')
}

test('company updates show dated evidence and source without a price or recommendation', async()=>{
  const html=await show([story,{...story,headline:'Earlier release'}])
  for(const label of ['Quarterly results','New contracts','example.org/report','Published','Checked','More updates (1)']) assert.ok(html.includes(label))
  assert.match(await show([]),/No recent verified/)
})
test('company updates fail closed for invalid links, dates, errors and viewer changes',async()=>{
  for(const bad of [{source_url:'javascript:bad'},{source_url:'https://a@b.com'},{observed_at:'2020-01-01'},{category:'private'}]) {
    assert.match(await show([{...story,...bad}]),/Retry/)
  }
  assert.match(await show([story],{error:'denied'}),/Retry/)
  assert.match(await show([story],{viewer:null}),/Sign in/)
  assert.match(await show([story],{switchViewer:true}),/Checking saved sources/)
  assert.match(await show([story],{change:true}),/Checking saved sources/)
})
