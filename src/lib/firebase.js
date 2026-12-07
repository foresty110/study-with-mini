import { getApp, getApps, initializeApp } from 'firebase/app'
import { getAuth, GoogleAuthProvider } from 'firebase/auth'
import { getFirestore } from 'firebase/firestore'
import { getAnalytics, isSupported, logEvent } from 'firebase/analytics'

let services
function getFirebaseConfig() {
  return {
    apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
    projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
    appId: import.meta.env.VITE_FIREBASE_APP_ID,
    measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID,
  }
}
function getFirebaseApp() {
  const config = getFirebaseConfig()
  if ([config.apiKey, config.authDomain, config.projectId, config.appId].some(value => !value)) {
    throw new Error('Firebase 연결 정보를 .env.local에 입력해 주세요.')
  }
  const app = getApps().some(existingApp => existingApp.name === '[DEFAULT]') ? getApp() : initializeApp(config)
  return app
}
export function getFirebaseServices() {
  if (services) return services
  const app = getFirebaseApp()
  services = { auth: getAuth(app), db: getFirestore(app), googleProvider: new GoogleAuthProvider() }
  return services
}

async function loadAnalytics() {
  const config = getFirebaseConfig()
  if (!config.measurementId || [config.apiKey, config.authDomain, config.projectId, config.appId].some(value => !value)) return
  if (await isSupported()) {
    return getAnalytics(getFirebaseApp())
  }
}

let analyticsReady
export function initializeAnalytics() {
  return analyticsReady ??= loadAnalytics()
}

export function trackStudyEvent(name, params = {}) {
  void initializeAnalytics().then(analytics => {
    if (analytics) logEvent(analytics, name, params)
  }).catch(() => {})
}
