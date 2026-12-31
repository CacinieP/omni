import React, { useEffect, useState } from 'react'
import icon from '../assets/icon.png'
import { applyThemeClass, readStoredThemeIsDark, subscribeThemeSync } from '../lib/theme'

function Splash(): React.JSX.Element {
  const [exiting, setExiting] = useState(false)

  useEffect(() => {
    applyThemeClass(readStoredThemeIsDark())
    const unsubTheme = subscribeThemeSync()
    const unsubExit = window.api.onSplashExit(() => setExiting(true))
    return () => {
      unsubTheme()
      unsubExit()
    }
  }, [])

  return (
    <div className="h-screen w-screen bg-transparent flex flex-col items-center justify-center overflow-hidden cursor-default select-none font-sans">
      <div
        className={`transition-[opacity,transform] duration-200 ease-out ${
          exiting ? 'opacity-0 scale-[1.03]' : 'opacity-100 scale-100'
        }`}
      >
        <div className="splash-stage flex flex-col items-center gap-5">
          <img
            src={icon}
            alt="Omni Logo"
            draggable={false}
            className="w-36 h-36 object-contain drop-shadow-[0_14px_26px_rgba(0,0,0,0.45)]"
          />

          <div className="px-5 py-1.5 rounded-full bg-card/90 border border-border/50 shadow-xl">
            <h1 className="text-base font-light text-foreground tracking-[0.24em] uppercase">
              Your Omni LifeSpace
            </h1>
          </div>
        </div>
      </div>
    </div>
  )
}

export default Splash
