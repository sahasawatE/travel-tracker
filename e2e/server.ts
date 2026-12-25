import { createReadStream, readFileSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join, resolve, sep } from 'node:path'

/** Serves dist, or the folder named second, as Vercel would: the headers of vercel.json by the path asked for, files first, then its rewrites.
 * With an address third, the page may connect to that one instead of the hosted project. */
type Config = { headers: { source: string; headers: { key: string; value: string }[] }[]; rewrites: { source: string; destination: string }[] }
const config: Config = JSON.parse(readFileSync('vercel.json', 'utf8'))
const DIST = resolve(process.argv[3] ?? 'dist')
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json',
}

// shortcut: a source is read as a plain expression, as Vercel does for groups in brackets; named parts like /:id need path-to-regexp
function matcher(source: string): RegExp {
  if (/\/:/.test(source)) throw new Error(`not supported here: ${source}`)
  return new RegExp(`^${source}$`)
}
const project = process.argv[4]
const allow = (policy: string) => `${policy.replace(/; connect-src [^;]*/, '')}; connect-src ${project}`
const headers = config.headers.map(h => ({
  source: matcher(h.source),
  headers: h.headers.map(({ key, value }) => ({ key, value: project && key === 'Content-Security-Policy' ? allow(value) : value })),
}))
const rewrites = config.rewrites.map(r => ({ ...r, source: matcher(r.source) }))

function fileAt(path: string): string | undefined {
  const file = join(DIST, path === '/' ? 'index.html' : decodeURIComponent(path))
  return file.startsWith(DIST + sep) && statSync(file, { throwIfNoEntry: false })?.isFile() ? file : undefined
}

createServer((req, res) => {
  const { pathname } = new URL(req.url!, 'http://localhost')
  res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate') // Vercel's default
  for (const h of headers) if (h.source.test(pathname)) for (const { key, value } of h.headers) res.setHeader(key, value)
  const rewrite = rewrites.find(r => r.source.test(pathname)), file = fileAt(pathname) ?? (rewrite && fileAt(rewrite.destination))
  if (!file) return void res.writeHead(404, { 'Content-Type': 'text/plain' }).end('not found')
  res.setHeader('Content-Type', TYPES[extname(file)] ?? 'application/octet-stream')
  createReadStream(file).pipe(res)
}).listen(Number(process.argv[2]))
