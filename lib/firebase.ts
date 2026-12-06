'use client'

import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app'
import { getAuth, type Auth } from 'firebase/auth'
import { getFirestore, initializeFirestore, type Firestore } from 'firebase/firestore'

const firebaseConfig = (apiKey: string) => ({
  apiKey,
  authDomain: 'independenceviewloft.firebaseapp.com',
  projectId: 'independenceviewloft',
  storageBucket: 'independenceviewloft.firebasestorage.app',
  messagingSenderId: '888590741323',
  appId: '1:888590741323:web:3f43bab721f5cf9c99c2ce',
  measurementId: 'G-YZN6ZLWSK8',
})

let cachedServices: { app: FirebaseApp; auth: Auth; db: Firestore } | undefined

function createFirestore(app: FirebaseApp): Firestore {
  try {
    return initializeFirestore(app, { experimentalAutoDetectLongPolling: true })
  } catch {
    return getFirestore(app)
  }
}

export function getFirebaseServices(apiKey: string) {
  const cleanedKey = apiKey.trim()
  if (!cleanedKey || cleanedKey === 'YOUR_FIREBASE_API_KEY') {
    throw new Error('Firebase configuration is unavailable.')
  }
  if (!cachedServices) {
    const app = getApps().length ? getApp() : initializeApp(firebaseConfig(cleanedKey))
    cachedServices = { app, auth: getAuth(app), db: createFirestore(app) }
  }
  return cachedServices
}
