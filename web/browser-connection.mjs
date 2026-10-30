const encode=bytes=>btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
export async function createConnectionAttempt(config,returnURL){
  const verifier=encode(crypto.getRandomValues(new Uint8Array(32))),state=encode(crypto.getRandomValues(new Uint8Array(32)));
  const challenge=encode(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier))));
  const target=new URL('/connect',new URL(config.endpoint).origin);target.searchParams.set('state',state);target.searchParams.set('challenge',challenge);target.searchParams.set('return_to',returnURL);target.searchParams.set('remember_days',String(config.rememberDays||7));
  return {config,verifier,state,createdAt:Date.now(),url:target.href};
}
