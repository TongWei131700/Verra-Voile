const assert = require('node:assert/strict')
const { once } = require('node:events')
const { readFileSync } = require('node:fs')
const { createServer } = require('node:http')
const path = require('node:path')
const test = require('node:test')
const puppeteer = require('puppeteer')
const sirv = require('sirv')

const dist = path.resolve(process.env.SSG_DIST_DIR || 'dist')

test('预渲染首页在客户端启动及封面失败时保持分类可用', async () => {
  const html = readFileSync(path.join(dist, 'index.html'), 'utf8')
  assert.match(html, /class="nh-intro"/)
  assert.match(html, /href="\/destinations"/)

  const assets = sirv(dist, { dev: true, single: true })
  const server = createServer((req, res) => assets(req, res))
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  try {
    const browser = await puppeteer.launch({ headless: true })
    try {
      const staticPage = await browser.newPage()
      try {
        await staticPage.setJavaScriptEnabled(false)
        await staticPage.goto(`http://127.0.0.1:${server.address().port}/`, { waitUntil: 'domcontentloaded' })
        assert.match(await staticPage.title(), /欧洲目的地婚礼策划与旅拍/)
        const readMeta = selector => staticPage.$eval(selector, tag => tag.content)
        const summary = await readMeta('meta[name="description"]')
        assert.match(summary, /专注欧洲目的地婚礼与旅拍/)
        const preview = await readMeta('meta[property="og:image"]')
        assert.match(preview, /^https:\/\/europewedding\.cn\/assets\/cover-destination-/)
        assert.equal(await readMeta('meta[name="robots"]'), 'max-image-preview:large')
        const photo = await staticPage.$eval('.nh-planning-photo', image => ({
          src: image.getAttribute('src'), alt: image.alt, loading: image.loading,
        }))
        assert.equal(new URL(photo.src, 'https://europewedding.cn/').href, preview)
        assert.ok(photo.alt)
        assert.equal(photo.loading, 'lazy')
        for (const viewport of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
          await staticPage.setViewport(viewport)
          const aboveFold = await staticPage.$$eval('.nh-home-summary', summaries => summaries
            .filter(text => text.getClientRects().length && text.getBoundingClientRect().bottom <= innerHeight)
            .map(text => text.textContent))
          assert.deepEqual(aboveFold, [summary])
        }
        const canonical = await staticPage.$eval('link[rel="canonical"]', tag => tag.href)
        assert.equal(canonical, 'https://europewedding.cn/')
        const entities = await staticPage.$$eval('script[type="application/ld+json"]', scripts =>
          scripts.flatMap(script => JSON.parse(script.textContent)['@graph'] ?? []))
        const organization = entities.find(entity => entity['@type'] === 'Organization')
        const site = entities.find(entity => entity['@type'] === 'WebSite')
        assert.equal(organization?.url, canonical)
        assert.equal(site?.url, canonical)
        assert.equal(site.publisher['@id'], organization['@id'])
        const guide = await staticPage.$eval('section.nh-planning-guide', section => ({
          title: section.querySelector('h2').textContent,
          visible: section.getClientRects().length > 0,
          links: Array.from(section.querySelectorAll('a'), link => link.getAttribute('href')),
        }))
        assert.equal(guide.title, '如何筹备欧洲目的地婚礼？')
        assert.ok(guide.visible)
        assert.deepEqual(guide.links, ['/destinations/italy', '/destinations/france', '/destinations', '/wedding-team', '/photography', '/travel-photo'])
      } finally {
        await staticPage.close()
      }
      for (const viewport of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
        const page = await browser.newPage()
        try {
          await page.setViewport(viewport)
          await page.setCacheEnabled(false)
          await page.evaluateOnNewDocument(() => {
            window.sawLoader = false
            const check = () => {
              if (document.querySelector('.nh-skeleton-overlay, [style*="spin"]')) window.sawLoader = true
            }
            new MutationObserver(check).observe(document, { childList: true, subtree: true })
          })
          await page.setRequestInterception(true)
          let slowCover
          let otherCoverLoaded = false
          page.on('response', response => {
            if (response.ok() && /cover-team-/.test(response.url())) otherCoverLoaded = true
          })
          page.on('request', request => {
            if (/cover-destination-/.test(request.url()) && !slowCover) {
              slowCover = request
              return
            }
            const url = new URL(request.url())
            const shouldFail = url.hostname !== '127.0.0.1' || url.pathname.startsWith('/api/') || /cover-destination-/.test(url.pathname)
            void (shouldFail ? request.abort() : request.continue()).catch(() => {})
          })
          await page.goto(`http://127.0.0.1:${server.address().port}/`, { waitUntil: 'domcontentloaded' })
          await page.waitForFunction(() => document.querySelector('link[rel="canonical"]') && performance.getEntriesByType("resource").some(entry => /\/assets\/main-.*\.js$/.test(entry.name)))
          await page.waitForFunction(() => [...document.querySelectorAll('.nh-intro a[href="/destinations"]')].some(link => link.getClientRects().length))
          await page.waitForNetworkIdle({ concurrency: 1, timeout: 10000 })
          await page.waitForFunction(() => {
            const link = [...document.querySelectorAll('.nh-intro a[href="/destinations"]')]
              .find(element => element.getClientRects().length)
            const card = link?.closest('.nh-item, .nh-mobile-only')
            return card && document.documentElement.style.getPropertyValue('--vh') === `${innerHeight * 0.01}px`
              && !card.getAnimations().some(animation => animation.playState === 'running')
          })
          assert.ok(slowCover, '目的地封面请求应仍在等待')
          assert.ok(otherCoverLoaded, '其它封面应已成功加载')
          const card = () => page.evaluate(() => {
            const link = [...document.querySelectorAll('.nh-intro a[href="/destinations"]')].find(el => el.getClientRects().length)
            const el = link.closest('.nh-item, .nh-mobile-only')
            return { height: el.offsetHeight, width: el.offsetWidth, color: getComputedStyle(el).backgroundColor }
          })
          const pending = await card()
          assert.equal(pending.color, 'rgb(42, 39, 35)')
          await slowCover.abort()
          await page.waitForNetworkIdle({ timeout: 5000 })
          assert.deepEqual(await card(), pending)
          assert.equal(await page.evaluate(() => window.sawLoader), false)

          await page.evaluate(() => {
            const link = [...document.querySelectorAll('.nh-intro a[href="/destinations"]')].find(el => el.getClientRects().length)
            link.click()
          })
          await page.waitForSelector('.cd-page')
          await page.evaluate(() => {
            window.sawLoader = false
            sessionStorage.setItem('nh-scroll-top', String(window.innerHeight))
          })
          await page.evaluate(() => history.back())
          await page.waitForFunction(() => document.querySelector('.nh-intro')?.scrollTop > 0)
          assert.equal(await page.evaluate(() => window.sawLoader), false)
        } finally {
          await page.close()
        }
      }
    } finally {
      await browser.close()
    }
  } finally {
    await new Promise(resolve => server.close(resolve))
  }
})
