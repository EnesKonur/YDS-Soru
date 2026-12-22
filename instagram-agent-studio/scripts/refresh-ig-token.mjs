/**
 * Refreshes a 60-day Instagram Login long-lived user access token.
 * Usage: IG_ACCESS_TOKEN=... node scripts/refresh-ig-token.mjs
 */
const token = process.env.IG_ACCESS_TOKEN?.trim();
if (!token) {
  console.error('IG_ACCESS_TOKEN env variable is required.');
  process.exit(1);
}

const url = new URL('https://graph.instagram.com/refresh_access_token');
url.searchParams.set('grant_type', 'ig_refresh_token');
url.searchParams.set('access_token', token);

const res = await fetch(url);
const json = await res.json();
if (!res.ok || json.error) {
  console.error('Token refresh failed:', JSON.stringify(json, null, 2));
  process.exit(1);
}

console.log('Token refreshed successfully!');
console.log('Expires in (seconds):', json.expires_in);
console.log('New token (store safely in GitHub Secrets as IG_ACCESS_TOKEN):');
console.log(json.access_token);
