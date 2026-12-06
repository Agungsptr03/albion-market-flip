"use client"

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react"
import { API_HOSTS, DEFAULT_REGION, type Region } from "@/lib/constants"

type PreferencesValue = {
  region: Region
  setRegion: (next: Region) => void
  demoMode: boolean
  setDemoMode: (next: boolean) => void
}

const PreferencesContext = createContext<PreferencesValue>({
  region: DEFAULT_REGION,
  setRegion: () => {},
  demoMode: false,
  setDemoMode: () => {},
})

export function PreferencesProvider({ children }: { children: ReactNode }) {
  const [region, setRegionState] = useState<Region>(DEFAULT_REGION)
  const [demoMode, setDemoModeState] = useState<boolean>(false)

  useEffect(() => {
    try {
      const sp = new URLSearchParams(window.location.search)
      const urlRegion = sp.get("region")
      const savedRegion = window.localStorage.getItem("albion.region")
      if (urlRegion && urlRegion in API_HOSTS) {
        setRegionState(urlRegion as Region)
      } else if (savedRegion && savedRegion in API_HOSTS) {
        setRegionState(savedRegion as Region)
      }

      if (sp.get("demo") === "1" || sp.get("mode") === "snapshot") {
        setDemoModeState(true)
      } else if (window.localStorage.getItem("albion.demoMode") === "1") {
        setDemoModeState(true)
      }
    } catch {
      // Abaikan bila akses storage dibatasi browser
    }
  }, [])

  const setRegion = useCallback((next: Region) => {
    setRegionState(next)
    try {
      window.localStorage.setItem("albion.region", next)
    } catch {
      // Abaikan
    }
  }, [])

  const setDemoMode = useCallback((next: boolean) => {
    setDemoModeState(next)
    try {
      window.localStorage.setItem("albion.demoMode", next ? "1" : "0")
    } catch {
      // Abaikan
    }
  }, [])

  return (
    <PreferencesContext.Provider value={{ region, setRegion, demoMode, setDemoMode }}>
      {children}
    </PreferencesContext.Provider>
  )
}

export function usePreferences(): PreferencesValue {
  return useContext(PreferencesContext)
}