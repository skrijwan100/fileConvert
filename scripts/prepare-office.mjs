import { createHash } from 'node:crypto'
import { createWriteStream } from 'node:fs'
import { access, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { Readable, Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { createGunzip } from 'node:zlib'

const version = 'v0.2.0'
const source = `https://raw.githubusercontent.com/eze-paz/libreoffice-wasm/${version}/`
const release = `https://github.com/eze-paz/libreoffice-wasm/releases/download/${version}/`
const directory = new URL('../public/converter-assets/office/', import.meta.url)
const marker = new URL('.version', directory)

const sourceFiles = {
  'engine.html': 'fa9a8c2e3f26ecb815a337f0960cc9b188831bf6a8f2ffda7d67abc1e0012450',
  'coop.js': 'a7ed1badf4b3d5bf7d2c4117e097d0aaa724e0f26cf6f216fe5e9fae9f110a2b',
  'libreoffice.js': '6b4fbfffbbe41f39d345a3aaa544c78e4840951d4e94d0ed5345963505560d09',
  LICENSE: '5dbbc09136fa6cbb2b010dbdac08ad6a75c042eeb33fde81dfe82bb3eb819c46',
  'licenses/LibreOffice-LICENSE.txt': '0a56584865fa7fb441cbb230810445d2f5a14fc29be7860c4943f4e3be5d254e',
  'licenses/LibreOffice-NOTICE.txt': '8d34210ebbfaee4ba258ef7b30c3044170f356ab82c8259c81b53860bcdeef7b',
}

const releaseFiles = {
  'soffice.js': 'edac977a054d0368bcb888dde14dd0316dd7b3239b893f1477996d8f44ea1fb6',
  'soffice.wasm': 'e1c64d5c9b6064165c5db990f4ec7906c33808dab7e1e54a77e1f77d7f4b91d4',
  'soffice.data': '853808776c063a5a9d3268edeef8b935c2e8642cb1b39f69136b1c75f72876eb',
  'soffice.data.js.metadata': '3fd87295c32661396afe619810b604761520c1c56061f7a90d1690546c587c30',
}

const files = [
  ...Object.entries(sourceFiles).map(([name, checksum]) => ({ name, checksum, url: source + name })),
  ...Object.entries(releaseFiles).map(([name, checksum]) => ({
    name: `bin/${name}`, checksum, url: `${release}${name}.gz`, compressed: true,
  })),
]

async function download({ name, checksum, url, compressed }) {
  const destination = new URL(name, directory)
  const temporary = new URL(`${name}.${process.pid}.partial`, directory)
  const hash = createHash('sha256')
  const hashStream = new Transform({
    transform(chunk, _, callback) {
      hash.update(chunk)
      callback(null, chunk)
    },
  })

  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(300_000) })
    if (!response.ok || !response.body) throw new Error(`HTTP ${response.status}`)
    const streams = [Readable.fromWeb(response.body), hashStream]
    if (compressed) streams.push(createGunzip())
    await pipeline(...streams, createWriteStream(temporary))
    if (hash.digest('hex') !== checksum) throw new Error('Checksum mismatch')
    await rename(temporary, destination)
  } catch (error) {
    await rm(temporary, { force: true })
    throw new Error(`Could not install Office asset ${name}: ${error.message}`, { cause: error })
  }
}

async function installed() {
  try {
    if (await readFile(marker, 'utf8') !== version) return false
    await Promise.all(files.map(({ name }) => access(new URL(name, directory))))
    return true
  } catch {
    return false
  }
}

if (!await installed()) {
  console.log('Downloading the browser Office converter…')
  await Promise.all([
    mkdir(new URL('bin/', directory), { recursive: true }),
    mkdir(new URL('licenses/', directory), { recursive: true }),
  ])
  await Promise.all(files.map(download))
  await writeFile(marker, version)
}
