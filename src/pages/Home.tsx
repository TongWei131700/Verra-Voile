import { useState, useEffect, useRef } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import logoUrl from '../assets/europewedding-logo.png'
import coverDest from '../assets/cover-destination.jpg'
import coverTeam from '../assets/cover-team.jpg'
import coverFloral from '../assets/cover-floral.jpg'
import coverWine from '../assets/cover-wine-dining.jpg'
import coverDress from '../assets/cover-wedding-dress.jpg'
import coverPhoto from '../assets/cover-wedding-photography.jpg'
import coverTravelPhoto from '../assets/cover-travel-photo.jpg'
import LoginModal from '../components/LoginModal'
import Seo from '../components/Seo'
import { getSelectedProducts } from '../utils/selectedProducts'
import { trackEvent, getSessionId, getUserToken } from '../utils/analytics'
import { isWeChatBrowser, getBrowserEnv } from '../utils/browserEnv'

const API_BASE = import.meta.env.VITE_API_URL || ''

interface ModuleDef {
  id: string
  title: string
  route: string
}

// 七个固定模块，路由与 Listing 页保持一致
const MODULES: ModuleDef[] = [
  { id: 'destination', title: '欧洲城堡', route: '/destinations' },
  { id: 'team', title: '婚礼团队', route: '/wedding-team' },
  { id: 'floral', title: '花卉', route: '/flowers' },
  { id: 'dress', title: '礼服', route: '/dresses' },
  { id: 'photography', title: '摄影', route: '/photography' },
  { id: 'wine', title: '酒水宴席', route: '/wine' },
  { id: 'travel-photo', title: '欧洲旅拍', route: '/travel-photo' },
]

// 酒水/宴席历史数据归并到 wine 分组
const mergeCategoryId = (id: string) => (id === 'dinner' || id === 'catering' ? 'wine' : id)

// 首页分类使用本地压缩封面图
const COVER_OVERRIDES: Record<string, string> = {
  destination: coverDest,
  team: coverTeam,
  floral: coverFloral,
  wine: coverWine,
  dress: coverDress,
  photography: coverPhoto,
  'travel-photo': coverTravelPhoto,
}

const HOME_URL = 'https://europewedding.cn/'
const HOME_DESCRIPTION = '欧婚纪（EuropeWedding）专注欧洲目的地婚礼与旅拍。浏览意大利、法国等地的城堡和庄园婚礼场地，比较当地策划团队与摄影师，规划你的欧洲婚礼。'
const HOME_SCHEMA = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'Organization',
      '@id': `${HOME_URL}#organization`,
      name: '欧婚纪',
      alternateName: 'EuropeWedding',
      url: HOME_URL,
      logo: new URL(logoUrl, HOME_URL).href,
      description: HOME_DESCRIPTION,
    },
    {
      '@type': 'WebSite',
      '@id': `${HOME_URL}#website`,
      url: HOME_URL,
      name: '欧婚纪',
      alternateName: 'EuropeWedding',
      inLanguage: 'zh-CN',
      publisher: { '@id': `${HOME_URL}#organization` },
    },
  ],
}

export default function Home() {
  const navigate = useNavigate()
  const [images, setImages] = useState<Record<string, string>>(COVER_OVERRIDES)
  const [showLoginModal, setShowLoginModal] = useState(false)
  const [showUserMenu, setShowUserMenu] = useState(false)
  const [isLoggedIn, setIsLoggedIn] = useState(false)
  const [userAccount, setUserAccount] = useState('')
  const mainRef = useRef<HTMLElement>(null)

  // 首页滚动位置记忆：持续追踪并保存到 sessionStorage
  useEffect(() => {
    const el = mainRef.current
    if (!el) return

    // 恢复滚动位置
    const saved = sessionStorage.getItem('nh-scroll-top')
    if (saved) {
      const pos = parseInt(saved, 10)
      if (pos > 0) {
        el.style.scrollBehavior = 'auto'
        el.scrollTop = pos
        requestAnimationFrame(() => { el.style.scrollBehavior = '' })
      }
    }

    // 持续追踪滚动位置（rAF + scroll 事件双保险）
    let rafId: number
    const savePos = () => sessionStorage.setItem('nh-scroll-top', String(el.scrollTop))
    const track = () => { savePos(); rafId = requestAnimationFrame(track) }
    rafId = requestAnimationFrame(track)
    el.addEventListener('scroll', savePos, { passive: true })
    return () => {
      cancelAnimationFrame(rafId)
      el.removeEventListener('scroll', savePos)
    }
  }, [])

  // 检查登录状态
  const checkLoginStatus = () => {
    const token = localStorage.getItem('token')
    const phone = localStorage.getItem('userPhone')
    const email = localStorage.getItem('userEmail')
    if (token) {
      setIsLoggedIn(true)
      const account = phone || email || ''
      setUserAccount(account.length > 8 ? account.slice(0, 8) + '...' : account)
    } else {
      setIsLoggedIn(false)
      setUserAccount('')
    }
  }

  // 退出登录
  const handleLogout = () => {
    localStorage.removeItem('token')
    localStorage.removeItem('userPhone')
    localStorage.removeItem('userEmail')
    setIsLoggedIn(false)
    setUserAccount('')
  }

  // 组件挂载时检查登录状态
  useEffect(() => {
    checkLoginStatus()
  }, [])

  // 进入首页时发送邮件通知（同一 session 只通知一次）
  useEffect(() => {
    const sessionId = getSessionId()
    const userToken = getUserToken()
    const env = getBrowserEnv()
    
    // 记录访问环境（可用于后续分析微信流量）
    console.log('[Browser Env]', env)
    
    fetch(`${API_BASE}/api/analytics/visit-notify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId,
        userToken,
        referrer: document.referrer || '',
        isWeChat: env.isWeChat,
        platform: env.env,
      }),
    }).catch(() => {/* 静默失败 */})
  }, [])

  // 登录弹窗关闭后重新检查登录状态
  useEffect(() => {
    if (!showLoginModal) {
      checkLoginStatus()
    }
  }, [showLoginModal])

  // 客服：跳转咨询页
  const goService = () => {
    setShowUserMenu(false)
    navigate('/consult')
  }

  // 合并分类图片，内置封面优先
  useEffect(() => {
    fetch(`${API_BASE}/api/products`)
      .then(res => res.json())
      .then(data => {
        if (data.success && data.data?.categories) {
          const map: Record<string, string> = {}
          for (const c of data.data.categories as { id: string; image: string }[]) {
            map[mergeCategoryId(c.id)] = c.image
          }
          setImages(prev => ({ ...prev, ...map, ...COVER_OVERRIDES }))
        }
      })
      .catch(() => {})
  }, [])

  const itemStyle = (id: string) => ({
    backgroundColor: '#2a2723',
    backgroundImage: images[id] ? `url(${images[id]})` : undefined,
  })

  const handleConsult = () => {
    trackEvent('consult', { source: 'home' })
    navigate('/agent-chat')
  }

  // 从首页进入列表页：清除缓存位置，确保列表页从顶部开始
  const navigateFromHome = (path: string) => {
    const cache = (window as any).__scrollCache
    if (cache) delete cache[path]
  }

  const renderItemContent = (m: ModuleDef) => (
    <div className="nh-content">
      <h2>{m.title}</h2>
      {m.id === 'destination' && <p className="nh-home-summary">{HOME_DESCRIPTION}</p>}
      <div className="nh-wrapper">
        <Link to={m.route} className="nh-cta-link" onClick={() => navigateFromHome(m.route)}>查看</Link>
        <button type="button" onClick={handleConsult} style={{ color: '#fff' }}>AI规划</button>
      </div>
    </div>
  )

  return (
    <>
      <Seo
        title="欧婚纪 · 欧洲目的地婚礼策划与旅拍"
        description={HOME_DESCRIPTION}
        ogImage={coverDest}
      />
      <meta name="robots" content="max-image-preview:large" />
      <script type="application/ld+json">
        {JSON.stringify(HOME_SCHEMA).replace(/</g, '\\u003c')}
      </script>
      {/* 顶部固定导航（仿 villapiccolomini） */}
      <header className="nh-header">
        <div className="nh-container">
          <nav className="nh-menu-nav">
            <ul className="nh-menu-list">
              <li className="nh-logo">
                <Link to="/" aria-label="首页">
                  <img src={logoUrl} alt="EuropeWedding" />
                </Link>
              </li>
              <li className={`nh-user${isLoggedIn ? ' nh-user--logged' : ''}`}>
                <button type="button" className="nh-user__btn" aria-label="用户菜单" onClick={() => setShowUserMenu(v => !v)}>
                  <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                    <circle cx="12" cy="8" r="4" />
                    <path d="M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8" />
                  </svg>
                </button>
                {isLoggedIn && userAccount && (
                  <span className="nh-user__account">{userAccount}</span>
                )}
              </li>
            </ul>
          </nav>
        </div>
      </header>

      {/* 右侧全高抽屉菜单 */}
      {showUserMenu && (
        <>
          <div className="nh-drawer-backdrop" onClick={() => setShowUserMenu(false)} />
          <aside className="nh-drawer">
            <button type="button" className="nh-drawer__close" onClick={() => setShowUserMenu(false)}>✕</button>
            <nav className="nh-drawer__menu">
              {!isLoggedIn && (
                <button type="button" className="nh-drawer__item" onClick={() => { setShowUserMenu(false); setShowLoginModal(true) }}>登录</button>
              )}
              <Link to="/order" className="nh-drawer__item" onClick={() => setShowUserMenu(false)}>
                订单
                {getSelectedProducts().length > 0 && (
                  <span className="nh-drawer__badge">{getSelectedProducts().length}</span>
                )}
              </Link>
              <Link to="/order" className="nh-drawer__item" onClick={() => setShowUserMenu(false)}>客服</Link>
              {isLoggedIn && (
                <button type="button" className="nh-drawer__item" onClick={() => { setShowUserMenu(false); handleLogout() }}>退出登录</button>
              )}
            </nav>
          </aside>
        </>
      )}

      {/* 主体：滚动吸附容器 */}
      <main ref={mainRef} className="nh-intro">
        <h1 className="nh-sr-only">欧婚纪 · 欧洲目的地婚礼策划与旅拍</h1>
        {/* 桌面端：每屏三块面板并排，七模块分三屏 */}
        <section className="nh-desktop-only">
          {MODULES.slice(0, 3).map(m => (
            <div key={m.id} className="nh-item" style={itemStyle(m.id)}>
              {renderItemContent(m)}
            </div>
          ))}
          <div className="nh-desktop-scroll-hint">
            <svg className="nh-scroll-arrow" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="6 9 12 15 18 9" />
            </svg>
          </div>
        </section>
        <section className="nh-desktop-only">
          {MODULES.slice(3, 6).map(m => (
            <div key={m.id} className="nh-item" style={itemStyle(m.id)}>
              {renderItemContent(m)}
            </div>
          ))}
          <div className="nh-desktop-scroll-hint">
            <svg className="nh-scroll-arrow" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="6 9 12 15 18 9" />
            </svg>
          </div>
        </section>
        <section className="nh-desktop-only">
          {MODULES.slice(6).map(m => (
            <div key={m.id} className="nh-item" style={itemStyle(m.id)}>
              {renderItemContent(m)}
            </div>
          ))}
        </section>

        {/* 移动端：每个模块独立一屏 */}
        {MODULES.map((m, idx) => (
          <section key={m.id} className="nh-mobile-only" style={itemStyle(m.id)}>
            <div className="nh-mobile-container">
              <h2>{m.title}</h2>
              {m.id === 'destination' && <p className="nh-home-summary">{HOME_DESCRIPTION}</p>}
              <div className="nh-wrapper">
                <Link to={m.route} className="nh-cta-link" onClick={() => navigateFromHome(m.route)}>查看</Link>
                <button type="button" onClick={handleConsult} style={{ color: '#fff' }}>AI规划</button>
              </div>
            </div>
            {idx < MODULES.length - 1 && (
              <div className="nh-scroll-hint">
                <svg className="nh-scroll-arrow" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="6 9 12 15 18 9" />
                </svg>
                <span className="nh-scroll-text">滑动探索</span>
              </div>
            )}
          </section>
        ))}
        <section className="nh-planning-guide" aria-labelledby="nh-planning-title">
          <div>
            <h2 id="nh-planning-title">如何筹备欧洲目的地婚礼？</h2>
            <dl>
              <dt>先决定婚礼在哪里办</dt>
              <dd>先确定月份和宾客人数，再比较<Link to="/destinations/italy">意大利婚礼场地</Link>、<Link to="/destinations/france">法国婚礼场地</Link>或<Link to="/destinations">其他欧洲婚礼目的地</Link>。看场地时，确认交通、住宿以及下雨时的室内备选方案。</dd>
              <dt>再安排当地服务</dt>
              <dd>带上日期、人数和预算联系<Link to="/wedding-team">婚礼策划团队</Link>，确认报价包含的项目，再按仪式语言和拍摄风格选择<Link to="/photography">婚礼摄影</Link>。如果还想安排婚礼前后的拍摄，可以另外浏览<Link to="/travel-photo">欧洲旅拍</Link>。</dd>
            </dl>
          </div>
          <img className="nh-planning-photo" src={coverDest} alt="花拱旁身穿长拖尾婚纱的新娘" width={1080} height={1618} loading="lazy" decoding="async" />
        </section>
      </main>

      {/* 登录/注册弹窗 */}
      {showLoginModal && (
        <LoginModal onClose={() => setShowLoginModal(false)} onSuccess={() => { setShowLoginModal(false); setIsLoggedIn(true); setUserAccount(localStorage.getItem('userPhone') || localStorage.getItem('userEmail') || '') }} />
      )}
    </>
  )
}

