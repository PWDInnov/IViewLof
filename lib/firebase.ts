'use client'

import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app'
import { getAuth, type Auth } from 'firebase/auth'
import { getFirestore, type Firestore } from 'firebase/firestore'
import { getStorage, type FirebaseStorage } from 'firebase/storage'

const firebaseConfig = (apiKey: string) => ({
  apiKey,
  authDomain: 'independenceviewloft.firebaseapp.com',
  projectId: 'independenceviewloft',
  storageBucket: 'independenceviewloft.firebasestorage.app',
  messagingSenderId: '888590741323',
  appId: '1:888590741323:web:3f43bab721f5cf9c99c2ce',
  measurementId: 'G-YZN6ZLWSK8',
})

let cachedServices: { app: FirebaseApp; auth: Auth; db: Firestore; storage: FirebaseStorage } | undefined

export function getFirebaseServices(apiKey: string) {
  if (!apiKey) throw new Error('Firebase configuration is unavailable.')
  if (!cachedServices) {
    const app = getApps().length ? getApp() : initializeApp(firebaseConfig(apiKey))
    cachedServices = { app, auth: getAuth(app), db: getFirestore(app), storage: getStorage(app) }
  }
  return cachedServices
}
