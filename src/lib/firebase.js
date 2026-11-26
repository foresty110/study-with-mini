import { initializeApp } from 'firebase/app'
import { getAuth, GoogleAuthProvider } from 'firebase/auth'
import { getFirestore } from 'firebase/firestore'

let services
export function getFirebaseServices() {
  if (services) return services
  const config = {
    apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
    projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
    appId: import.meta.env.VITE_FIREBASE_APP_ID,
  }
  if (Object.values(config).some(value => !value)) {
    throw new Error('Firebase 연결 정보를 .env.local에 입력해 주세요.')
  }
  const app = initializeApp(config)
  services = { auth: getAuth(app), db: getFirestore(app), googleProvider: new GoogleAuthProvider() }
  return services
}
