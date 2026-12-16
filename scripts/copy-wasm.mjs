// Copies the MediaPipe wasm files into public/wasm so the app works offline.
import { cpSync, existsSync, mkdirSync } from 'node:fs'
const src = 'node_modules/@mediapipe/tasks-vision/wasm'
if (existsSync(src)) {
  mkdirSync('public/wasm', { recursive: true })
  cpSync(src, 'public/wasm', { recursive: true })
  console.log('copied mediapipe wasm -> public/wasm')
}
