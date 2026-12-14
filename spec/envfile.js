import { test } from 'node:test'
import assert from 'node:assert'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createExistClient } from '../index.js'

const methods = ['dest', 'query', 'newer', 'install']

function assertIsClient (client) {
  for (const method of methods) {
    assert.strictEqual(typeof client[method], 'function', `${method} is bound`)
  }
}

test('createExistClient is exported', () => {
  assert.strictEqual(typeof createExistClient, 'function')
})

test('createExistClient works without a file to load', () => {
  const dir = mkdtempSync(join(tmpdir(), 'gulp-exist-'))
  try {
    assertIsClient(createExistClient(join(dir, 'missing.env')))
  } finally {
    rmSync(dir, { recursive: true })
  }
})

test('createExistClient loads variables from the given file', () => {
  const dir = mkdtempSync(join(tmpdir(), 'gulp-exist-'))
  const envFile = join(dir, 'test.env')
  writeFileSync(envFile, [
    'GULP_EXIST_ENV_FILE_LOADED=yes',
    'GULP_EXIST_ENV_FILE_KEPT=from file'
  ].join('\n'))
  process.env.GULP_EXIST_ENV_FILE_KEPT = 'from environment'

  try {
    assertIsClient(createExistClient(envFile))
    assert.strictEqual(process.env.GULP_EXIST_ENV_FILE_LOADED, 'yes')
    assert.strictEqual(process.env.GULP_EXIST_ENV_FILE_KEPT, 'from environment', 'the environment wins over the file')
  } finally {
    delete process.env.GULP_EXIST_ENV_FILE_LOADED
    delete process.env.GULP_EXIST_ENV_FILE_KEPT
    rmSync(dir, { recursive: true })
  }
})

test('createExistClient fails if the file cannot be read', () => {
  const dir = mkdtempSync(join(tmpdir(), 'gulp-exist-'))
  try {
    // the error differs between versions of Node.js
    assert.throws(() => createExistClient(dir))
  } finally {
    rmSync(dir, { recursive: true })
  }
})
