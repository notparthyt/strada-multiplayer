import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,readFile,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {hostPage,makePass} from '../tools/host-access.mjs'

test('Host passes retain a GitHub Pages project path',()=>{
  const page=hostPage('https://example.github.io/strada-multiplayer/','A'.repeat(43),'')
  assert.match(page,/href="https:\/\/example\.github\.io\/strada-multiplayer\/#host=A{43}"/)
})

test('Generated launcher keeps the project path and returns only a host digest',async()=>{
  const directory=await mkdtemp(join(tmpdir(),'strada-host-test-'))
  const file=join(directory,'host.html')
  try{
    const digest=await makePass('https://example.github.io/strada-multiplayer/',file)
    assert.match(digest,/^[0-9a-f]{64}$/)
    const page=await readFile(file,'utf8')
    const match=page.match(/href="([^"]+#host=[A-Za-z0-9_-]{43})"/)
    assert.ok(match)
    const link=new URL(match[1])
    assert.equal(link.origin,'https://example.github.io')
    assert.equal(link.pathname,'/strada-multiplayer/')
  }finally{
    await rm(directory,{recursive:true,force:true})
  }
})
