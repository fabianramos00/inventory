import { useState, useEffect, useRef, useCallback } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { Menu } from 'lucide-react'
import Sidebar from './Sidebar'
import styles from './AppLayout.module.css'

export default function AppLayout() {
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false)
  const [isScrimClosing, setIsScrimClosing] = useState(false)
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false)
  const [isMediumRail, setIsMediumRail] = useState(() =>
    typeof window.matchMedia === 'function'
      && window.matchMedia('(min-width: 768px) and (max-width: 1023px)').matches,
  )
  const menuButtonRef = useRef<HTMLButtonElement>(null)
  const location = useLocation()

  const closeMobileMenu = useCallback((returnFocus = true) => {
    setIsScrimClosing(true)
    setIsMobileMenuOpen(false)
    if (returnFocus) menuButtonRef.current?.focus()
  }, [])

  useEffect(() => {
    const saved = localStorage.getItem('sidebarCollapsed')
    if (saved !== null) {
      try {
        // eslint-disable-next-line react-hooks/set-state-in-effect -- hydrate persisted sidebar state on mount
        setIsSidebarCollapsed(JSON.parse(saved))
      } catch { /* ignore corrupted value */ }
    }
  }, [])

  const lastPathnameRef = useRef(location.pathname)

  useEffect(() => {
    if (lastPathnameRef.current === location.pathname) return
    lastPathnameRef.current = location.pathname
    // Dismiss only an actually-open sheet; running unconditionally mounted the
    // scrim in its closing state on every load and navigation (visible flash).
    // eslint-disable-next-line react-hooks/set-state-in-effect -- navigation dismisses the open mobile sheet
    if (isMobileMenuOpen) closeMobileMenu(false)
  }, [location.pathname, isMobileMenuOpen, closeMobileMenu])

  useEffect(() => {
    if (!isMobileMenuOpen) return
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        closeMobileMenu()
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.body.style.overflow = previousOverflow
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [isMobileMenuOpen, closeMobileMenu])

  useEffect(() => {
    if (!isScrimClosing) return
    // Unmount the scrim when its fade-out ends; reading the token keeps the
    // timer in sync with the CSS. The animation itself cannot be relied on
    // because prefers-reduced-motion disables it. Chromium normalizes
    // `120ms` to `.12s`, so the suffix decides the unit.
    const raw = getComputedStyle(document.documentElement)
      .getPropertyValue('--motion-base')
      .trim()
    const parsed = raw.endsWith('ms') ? Number.parseFloat(raw) : Number.parseFloat(raw) * 1000
    const duration = Math.ceil(Number.isFinite(parsed) ? parsed : 0)
    const timer = setTimeout(() => setIsScrimClosing(false), duration)
    return () => clearTimeout(timer)
  }, [isScrimClosing])

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return
    const media = window.matchMedia('(min-width: 768px)')
    let wasPersistent = media.matches
    const handleBreakpointChange = (event: MediaQueryListEvent) => {
      const activeElement = document.activeElement
      const focusIsInSidebar = activeElement instanceof HTMLElement
        && activeElement.closest('#app-sidebar') !== null

      if (event.matches) {
        setIsMobileMenuOpen(false)
        setIsScrimClosing(false)
        if (!wasPersistent && focusIsInSidebar) {
          document.querySelector<HTMLButtonElement>('[data-sidebar-toggle]')?.focus()
        }
      } else if (wasPersistent && focusIsInSidebar) {
        menuButtonRef.current?.focus()
      }

      wasPersistent = event.matches
    }

    media.addEventListener('change', handleBreakpointChange)
    return () => media.removeEventListener('change', handleBreakpointChange)
  }, [])

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return
    const media = window.matchMedia('(min-width: 768px) and (max-width: 1023px)')
    // eslint-disable-next-line react-hooks/set-state-in-effect -- synchronize responsive rail semantics
    setIsMediumRail(media.matches)
    const handleChange = (event: MediaQueryListEvent) => setIsMediumRail(event.matches)
    media.addEventListener('change', handleChange)
    return () => media.removeEventListener('change', handleChange)
  }, [])

  const toggleSidebar = () => {
    const newState = !isSidebarCollapsed
    setIsSidebarCollapsed(newState)
    localStorage.setItem('sidebarCollapsed', JSON.stringify(newState))
  }

  const effectiveSidebarCollapsed = isSidebarCollapsed || isMediumRail

  return (
    <div className={styles.shell}>
      <a href="#main-content" className={styles.skipLink}>Saltar al contenido</a>

      <header className={styles.mobileBar}>
        <button
          type="button"
          ref={menuButtonRef}
          className={styles.menuButton}
          onClick={() => {
            setIsScrimClosing(false)
            setIsMobileMenuOpen(true)
          }}
          aria-label="Abrir menú"
          aria-expanded={isMobileMenuOpen}
          aria-controls="app-sidebar"
        >
          <Menu size={20} />
        </button>
        <span className={styles.mobileBrand}>GestiónStock</span>
      </header>

      {(isMobileMenuOpen || isScrimClosing) && (
        <div
          className={`${styles.sheetScrim} ${isScrimClosing ? styles.sheetScrimClosing : ''}`}
          onClick={() => closeMobileMenu()}
          aria-hidden="true"
        />
      )}

      <Sidebar
        isMobileMenuOpen={isMobileMenuOpen}
        closeMobileMenu={closeMobileMenu}
        isCollapsed={effectiveSidebarCollapsed}
        toggleCollapse={toggleSidebar}
      />

      <main className={styles.main} data-collapsed={effectiveSidebarCollapsed}>
        <div id="main-content" className={styles.content} tabIndex={-1}>
          <Outlet />
        </div>
      </main>
    </div>
  )
}
