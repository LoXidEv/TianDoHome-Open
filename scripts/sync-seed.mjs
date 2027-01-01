// 从 src/config、src/i18n、src/content/blog 同步生成后端初始种子文件。
// 运行：node scripts/sync-seed.mjs（或 pnpm seed:sync）
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

function stripComments(source) {
    let output = ''
    let inString = false
    let escaped = false
    for (let i = 0; i < source.length; i += 1) {
        const char = source[i]
        const next = source[i + 1]
        if (inString) {
            output += char
            if (escaped) escaped = false
            else if (char === '\\') escaped = true
            else if (char === '"') inString = false
            continue
        }
        if (char === '"') {
            inString = true
            output += char
            continue
        }
        if (char === '/' && next === '/') {
            while (i < source.length && source[i] !== '\n') i += 1
            output += '\n'
            continue
        }
        if (char === '/' && next === '*') {
            i += 2
            while (i < source.length && !(source[i] === '*' && source[i + 1] === '/')) i += 1
            i += 1
            output += ' '
            continue
        }
        output += char
    }
    return output
}

function stripTrailingCommas(source) {
    let output = ''
    let inString = false
    let escaped = false
    for (let i = 0; i < source.length; i += 1) {
        const char = source[i]
        if (inString) {
            output += char
            if (escaped) escaped = false
            else if (char === '\\') escaped = true
            else if (char === '"') inString = false
            continue
        }
        if (char === '"') {
            inString = true
            output += char
            continue
        }
        if (char === ',') {
            let lookahead = i + 1
            while (lookahead < source.length && /\s/.test(source[lookahead])) lookahead += 1
            if (source[lookahead] === '}' || source[lookahead] === ']') continue
        }
        output += char
    }
    return output
}

function parseJsonc(source) {
    return JSON.parse(stripTrailingCommas(stripComments(source)))
}

function writeModule(name, data) {
    const target = path.join(root, 'server', 'seed', `${name}.js`)
    fs.mkdirSync(path.dirname(target), { recursive: true })
    const content = `// 自动生成，请勿手动修改；在项目根目录运行 node scripts/sync-seed.mjs 重新生成。\nexport default ${JSON.stringify(data, null, 2)}\n`
    fs.writeFileSync(target, content, 'utf8')
    console.log(`[seed] 写入 ${path.relative(root, target)}`)
}

const website = parseJsonc(fs.readFileSync(path.join(root, 'src/config/website.jsonc'), 'utf8'))
const theme = parseJsonc(fs.readFileSync(path.join(root, 'src/config/theme.jsonc'), 'utf8'))

const localeDir = path.join(root, 'src/i18n/locales')
const locales = {}
for (const file of fs.readdirSync(localeDir).filter((name) => name.endsWith('.json'))) {
    const code = file.replace(/\.json$/, '')
    locales[code] = JSON.parse(fs.readFileSync(path.join(localeDir, file), 'utf8'))
}

writeModule('site', { website, theme, locales })

const blogDir = path.join(root, 'src/content/blog')
const posts = []
if (fs.existsSync(blogDir)) {
    for (const file of fs.readdirSync(blogDir).filter((name) => name.endsWith('.md'))) {
        const markdown = fs.readFileSync(path.join(blogDir, file), 'utf8')
        posts.push({ id: file.replace(/\.md$/i, ''), markdown })
    }
}
writeModule('posts', posts)
console.log(`[seed] 完成：${posts.length} 篇文章`)
