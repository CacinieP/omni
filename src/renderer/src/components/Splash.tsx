import React from 'react'
import icon from '../assets/icon.png'

function Splash(): React.JSX.Element {
    return (
        <div className="h-screen w-screen bg-transparent flex flex-col items-center justify-center overflow-hidden cursor-default select-none font-sans drag">
            <div className="animate-in fade-in zoom-in-50 duration-[1500ms] flex flex-col items-center gap-6">
                {/* No-background Icon */}
                <img
                    src={icon}
                    alt="Omni Logo"
                    className="w-48 h-48 object-contain drop-shadow-2xl animate-pulse-slow"
                />

                {/* Text: Your Omni LifeSpace */}
                <h1 className="text-2xl font-light text-foreground tracking-[0.2em] uppercase opacity-80">
                    Your Omni LifeSpace
                </h1>
            </div>
            <style>{`.animate-pulse-slow { animation: pulse 4s cubic-bezier(0.4, 0, 0.6, 1) infinite; }`}</style>
        </div>
    )
}

export default Splash
