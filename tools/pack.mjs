// Preserve Vite's hosted build and also emit a portable, file://-safe demonstration.
import { readFile, writeFile } from 'node:fs/promises'
import { resolve, sep } from 'node:path'

const dist = resolve('dist')
const asset = async (name) => {
  const path = resolve(dist, name)
  if (!path.startsWith(dist + sep)) throw Error('Unexpected dist path')
  return readFile(path, 'utf8')
}
let html = await asset('index.html')
const mark = 'data:image/svg+xml;base64,' + Buffer.from(await asset('mark.svg')).toString('base64')
const script = html.match(/<script type="module"[^>]* src="([^"]+)"><\/script>/)
const style = html.match(/<link rel="stylesheet"[^>]* href="([^"]+)"[^>]*>/)
if (!script || !style) throw Error('Expected one Vite JS and CSS entry')
const js = (await asset(script[1])).replaceAll('./mark.svg', mark).replace(/<\/script/gi, '<\\/script')
const css = await asset(style[1])
html = html
  .replace(script[0], '')
  .replace(style[0], () => '<style>' + css + '</style>')
  .replace(/href="[^"]*mark\.svg[^"]*"/, 'href="' + mark + '"')
  .replace('</body>', () => '<script type="module">' + js + '</script></body>')
await writeFile(resolve(dist, 'StoneLeaf.html'), html)
console.log('Created dist/StoneLeaf.html')
