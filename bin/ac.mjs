#!/usr/bin/env node
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'

const root = new URL('..', import.meta.url)
if (process.argv[2] === 'start' && !fs.existsSync(new URL('node_modules', root))) execFileSync('npm', ['ci', '--silent'], { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' })
await import('./activity-center.mjs')
