const { chromium } = require('@playwright/test')
const [,, base, outDir, ...paths] = process.argv
;(async () => {
  const b = await chromium.launch({ channel: process.env.PW_CHANNEL || 'msedge' })
  for (const w of [390, 1440]) {
    const p = await b.newPage({ viewport: { width: w, height: 900 } })
    const errs = []
    p.on('console', m => m.type() === 'error' && errs.push(m.text()))
    for (const path of paths) {
      await p.goto(base + path, { waitUntil: 'networkidle' })
      const name = path.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '') || 'inicio'
      await p.screenshot({ path: `${outDir}/${name}-${w}.png`, fullPage: true })
      const overflow = await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
      console.log(w, path, overflow ? 'TRANSBORDA' : 'ok')
    }
    if (errs.length) console.log('console errors', w, errs)
    await p.close()
  }
  await b.close()
})()
