import { onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth'
import { getFirebaseServices } from './firebase'

export function watchAuth(callback) {
  const { auth } = getFirebaseServices()
  return onAuthStateChanged(auth, callback)
}

export async function signInWithGoogle() {
  const { auth, googleProvider } = getFirebaseServices()
  return signInWithPopup(auth, googleProvider)
}

export async function signOutUser() {
  const { auth } = getFirebaseServices()
  return signOut(auth)
}
