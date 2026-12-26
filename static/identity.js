// Firebase manages credentials. Flask sees a short-lived ID token only.
let sdk, auth, config, initialization
export const enabled = () => Boolean(config?.firebase)
export const signedIn = () => Boolean(auth?.currentUser?.emailVerified)
export const pending = () => Boolean(auth?.currentUser && !auth.currentUser.emailVerified)
export const configured = () => Boolean(config?.firestore)

export async function prepare(){
  if(!config){
    const response=await fetch('/auth-config',{cache:'no-store'})
    if(!response.ok)throw new Error('Could not load sign-in settings.')
    config=await response.json()
  }
  if(!enabled())return
  if(!initialization)initialization=connect().catch(e=>{initialization=null;throw e})
  return initialization
}
async function connect(){
  const [core,authSDK]=await Promise.all([
    import('https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js'),
    import('https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js')
  ])
  sdk=authSDK
  const app=core.getApps().length?core.getApp():core.initializeApp(config.firebase)
  auth=sdk.getAuth(app)
  await sdk.setPersistence(auth,sdk.browserSessionPersistence)
  await auth.authStateReady()
  auth.useDeviceLanguage()
}
export async function authorization(){
  if(!signedIn())return {}
  return {Authorization:'Bearer '+await auth.currentUser.getIdToken()}
}
export async function authenticate(mode,fields={}){
  const email=fields.email?.trim()
  if(mode==='logout')return sdk.signOut(auth)
  if(mode==='reset')return sdk.sendPasswordResetEmail(auth,email)
  if(mode==='resend')return sdk.sendEmailVerification(auth.currentUser)
  if(mode==='check'){
    await auth.currentUser.reload()
    if(!signedIn())throw new Error('Check the link in your inbox first, then try again.')
    await auth.currentUser.getIdToken(true)
    return
  }
  if(mode==='google'){
    const provider=new sdk.GoogleAuthProvider()
    provider.setCustomParameters({prompt:'select_account'})
    await sdk.signInWithPopup(auth,provider)
  }else if(mode==='register'){
    const result=await sdk.createUserWithEmailAndPassword(auth,email,fields.password)
    await sdk.sendEmailVerification(result.user)
  }else if(mode==='signin'){
    await sdk.signInWithEmailAndPassword(auth,email,fields.password)
  }
}
export function friendly(e){
  const messages={
    'auth/invalid-credential':'Check your email and password and try again.',
    'auth/invalid-login-credentials':'Check your email and password and try again.',
    'auth/user-not-found':'Check your email and password and try again.',
    'auth/wrong-password':'Check your email and password and try again.',
    'auth/email-already-in-use':'Try signing in or resetting your password instead.',
    'auth/invalid-email':'Enter a valid email address.',
    'auth/too-many-requests':'Too many requests. Wait a few minutes before trying again.',
    'auth/popup-closed-by-user':'The Google sign-in window was closed.',
    'auth/cancelled-popup-request':'Please use one sign-in window at a time.',
    'auth/popup-blocked':'Allow pop-ups for ZERO TRACE and try again.',
    'auth/unauthorized-domain':'This site still needs authorization in Firebase.',
    'auth/operation-not-allowed':'This sign-in method is disabled in Firebase.',
    'auth/network-request-failed':'Check your internet connection and try again.',
    'auth/weak-password':'Use a stronger password with at least 12 characters.',
    'auth/account-exists-with-different-credential':'Use the original sign-in method for this email.'
  }
  return messages[e.code]||(!e.code&&e.message?.startsWith('Check the link')?e.message:'Could not complete sign-in. Please try again.')
}
