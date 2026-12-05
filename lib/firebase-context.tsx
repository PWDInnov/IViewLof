'use client'

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import type { FirebaseApp } from 'firebase/app'
import type { Auth } from 'firebase/auth'
import type { Firestore } from 'firebase/firestore'
import type { FirebaseStorage } from 'firebase/storage'
import { getFirebaseServices } from '@/lib/firebase'

type FirebaseServices = { app: FirebaseApp; auth: Auth; db: Firestore; storage: FirebaseStorage }
type FirebaseRuntime = { services: FirebaseServices | null; configError: boolean }
const FirebaseRuntimeContext = createContext<FirebaseRuntime>({ services: null, configError: false })

export function FirebaseServicesProvider({ apiKey, children }: { apiKey: string; children: ReactNode }) {
  const [services, setServices] = useState<FirebaseServices | null>(null)
  const [configError, setConfigError] = useState(false)

  useEffect(() => {
    if (!apiKey) {
      setConfigError(true)
      return
    }
    try {
      setServices(getFirebaseServices(apiKey))
    } catch {
      setConfigError(true)
    }
  }, [apiKey])

  return <FirebaseRuntimeContext.Provider value={{ services, configError }}>{children}</FirebaseRuntimeContext.Provider>
}

export function useFirebaseServices() {
  return useContext(FirebaseRuntimeContext)
}

export function useRequiredFirebaseServices() {
  const runtime = useFirebaseServices()
  const user = runtime.services?.auth.currentUser
  if (!runtime.services || !user) throw new Error('Firebase services are not available outside an authenticated app session.')
  return { ...runtime.services, user }
}
