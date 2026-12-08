'use client'

import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app'
import {
  browserLocalPersistence,
  browserPopupRedirectResolver,
  browserSessionPersistence,
  getAuth,
  initializeAuth,
  inMemoryPersistence,
  type Auth,
} from 'firebase/auth'
import {
  getFirestore,
  initializeFirestore,
  memoryLocalCache,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from 'firebase/firestore'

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

function createAuth(app: FirebaseApp): Auth {
  try {
    return initializeAuth(app, {
      persistence: [browserLocalPersistence, browserSessionPersistence, inMemoryPersistence],
      popupRedirectResolver: browserPopupRedirectResolver,
    })
  } catch {
    return getAuth(app)
  }
}

function createFirestore(app: FirebaseApp): Firestore {
  try {
    return initializeFirestore(app, {
      localCache: persistentLocalCache({
        tabManager: persistentMultipleTabManager(),
      }),
      experimentalAutoDetectLongPolling: true,
    })
  } catch {
    try {
      return initializeFirestore(app, {
        localCache: memoryLocalCache(),
        experimentalAutoDetectLongPolling: true,
      })
    } catch {
      return getFirestore(app)
    }
  }
}

export function getFirebaseServices(apiKey: string) {
  const cleanedKey = apiKey.trim()
  if (!cleanedKey || cleanedKey === 'YOUR_FIREBASE_API_KEY') {
    throw new Error('Firebase configuration is unavailable.')
  }
  if (!cachedServices) {
    const app = getApps().length ? getApp() : initializeApp(firebaseConfig(cleanedKey))
    cachedServices = { app, auth: createAuth(app), db: createFirestore(app) }
  }
  return cachedServices
}
