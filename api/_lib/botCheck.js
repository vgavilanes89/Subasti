// Cloudflare Turnstile ("are you a bot?"), on when both keys are set.
export const botCheckOn = () => Boolean(process.env.TURNSTILE_SITE_KEY && process.env.TURNSTILE_SECRET_KEY);

// Throws if Turnstile can't be reached.
export async function passedBotCheck(token, ip) {
  const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ secret: process.env.TURNSTILE_SECRET_KEY, response: token, remoteip: ip }).toString(),
  });
  if (!res.ok) throw new Error(`Turnstile answered ${res.status}`);
  return Boolean((await res.json()).success);
}
