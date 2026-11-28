import { readFileSync } from 'node:fs'
const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
console.log(`Roy Zhao Website v${pkg.version}\nPackage: ${pkg.name}\nAstro: ${pkg.dependencies.astro}\nNode.js: ${process.version}`)
