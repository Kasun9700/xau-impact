import { spawn } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const androidDir = path.join(root, 'android')
const sdk = process.env.ANDROID_HOME || path.join(process.env.LOCALAPPDATA || '', 'Android', 'Sdk')
const jbr = 'D:\\Android Studio\\jbr'
const javaHome = existsSync(path.join(jbr, 'bin', 'java.exe'))
  ? jbr
  : process.env.JAVA_HOME || ''

const localProps = path.join(androidDir, 'local.properties')
if (!existsSync(localProps)) {
  const escaped = sdk.replace(/\\/g, '\\\\')
  writeFileSync(localProps, `sdk.dir=${escaped}\n`)
}

const gradle = path.join(androidDir, 'gradlew.bat')
const child = spawn(gradle, ['assembleDebug'], {
  cwd: androidDir,
  stdio: 'inherit',
  env: {
    ...process.env,
    ANDROID_HOME: sdk,
    ANDROID_SDK_ROOT: sdk,
    JAVA_HOME: javaHome
  },
  windowsHide: true
})

child.on('exit', (code) => {
  if (code !== 0) process.exit(code || 1)
  const built = path.join(androidDir, 'app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk')
  if (!existsSync(built)) {
    console.error('Gradle finished but app-debug.apk was not found')
    process.exit(1)
  }
  const outDir = path.join(root, 'apk')
  mkdirSync(outDir, { recursive: true })
  const dest = path.join(outDir, 'XAU-Impact-debug.apk')
  copyFileSync(built, dest)
  console.log('APK ready: ' + dest)
})
