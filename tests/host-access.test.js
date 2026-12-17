import test from 'node:test'
import assert from 'node:assert/strict'
import {hostPage} from '../tools/host-access.mjs'

test('Host passes retain a GitHub Pages project path',()=>{
  const page=hostPage('https://example.github.io/strada-multiplayer/','A'.repeat(43),'')
  assert.match(page,/href="https:\/\/example\.github\.io\/strada-multiplayer\/#host=A{43}"/)
})
