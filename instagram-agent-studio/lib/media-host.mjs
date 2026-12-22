import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

/**
 * Resolves which public HTTPS media host strategy to use.
 * Meta Instagram Graph API requires publicly reachable HTTPS URLs for image_url and video_url.
 */
export function resolveMediaHostMode() {
  const explicit = (process.env.MEDIA_HOST || '').trim().toLowerCase();
  if (explicit === 'cloudinary' || explicit === 'github-pages' || explicit === 'github-raw') {
    return explicit;
  }
  if (
    process.env.CLOUDINARY_CLOUD_NAME &&
    process.env.CLOUDINARY_API_KEY &&
    process.env.CLOUDINARY_API_SECRET
  ) {
    return 'cloudinary';
  }
  if (process.env.GITHUB_PAGES_BASE_URL) {
    return 'github-pages';
  }
  return 'github-raw';
}

async function verifyPublicUrl(url) {
  const res = await fetch(url, { method: 'HEAD' });
  if (!res.ok) {
    throw new Error(`Hosted media URL returned HTTP ${res.status}: ${url}`);
  }
}

async function uploadToCloudinary(filePath, resourceType, publicId) {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim();
  const apiKey = process.env.CLOUDINARY_API_KEY?.trim();
  const apiSecret = process.env.CLOUDINARY_API_SECRET?.trim();

  if (!cloudName || !apiKey || !apiSecret) {
    throw new Error('Cloudinary credentials missing (CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET).');
  }

  const timestamp = Math.floor(Date.now() / 1000);
  const folder = 'examgo-ig-studio';
  const paramsToSign = `folder=${folder}&overwrite=true&public_id=${publicId}&timestamp=${timestamp}${apiSecret}`;
  const signature = crypto.createHash('sha1').update(paramsToSign).digest('hex');

  const bytes = await fs.readFile(filePath);
  const ext = path.extname(filePath).toLowerCase();
  const mime = ext === '.mp4' ? 'video/mp4' : ext === '.png' ? 'image/png' : 'image/jpeg';

  const form = new FormData();
  form.append('file', new Blob([bytes], { type: mime }), path.basename(filePath));
  form.append('api_key', apiKey);
  form.append('timestamp', String(timestamp));
  form.append('folder', folder);
  form.append('public_id', publicId);
  form.append('overwrite', 'true');
  form.append('signature', signature);

  const endpoint = `https://api.cloudinary.com/v1_1/${cloudName}/${resourceType}/upload`;
  const resp = await fetch(endpoint, { method: 'POST', body: form });
  const json = await resp.json();
  if (!resp.ok || !json.secure_url) {
    throw new Error(`Cloudinary upload failed (${resp.status}): ${JSON.stringify(json)}`);
  }
  await verifyPublicUrl(json.secure_url);
  return json.secure_url;
}

/**
 * Stages files under output/<date>/hosted/ when using GitHub branch/Pages hosting,
 * or uploads directly to Cloudinary and returns verified HTTPS URLs.
 */
export async function publishMediaToHost({ files, dateStr, runId, dryRun = false }) {
  const mode = resolveMediaHostMode();
  if (dryRun) {
    return {
      mode,
      urls: files.map((f, idx) => ({
        kind: f.kind,
        localPath: f.localPath,
        publicUrl: `https://dry-run.local/examgo/${dateStr}/${idx}_${path.basename(f.localPath)}`
      }))
    };
  }

  if (mode === 'cloudinary') {
    const urls = [];
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      const resourceType = f.kind === 'video' ? 'video' : 'image';
      const publicId = `${dateStr}_${runId}_${i}_${path.basename(f.localPath, path.extname(f.localPath))}`;
      const url = await uploadToCloudinary(f.localPath, resourceType, publicId);
      urls.push({ kind: f.kind, localPath: f.localPath, publicUrl: url });
    }
    return { mode, urls };
  }

  if (mode === 'github-pages') {
    const base = process.env.GITHUB_PAGES_BASE_URL.replace(/\/+$/, '');
    const urls = files.map((f) => {
      const rel = f.hostedRelativePath || `${dateStr}/${path.basename(f.localPath)}`;
      return { kind: f.kind, localPath: f.localPath, publicUrl: `${base}/${rel}` };
    });
    return { mode, urls, requiresBranchPush: true };
  }

  // github-raw fallback (requires public repository + ig-studio-state branch push prior to IG API call)
  const repoSlug = process.env.GITHUB_REPOSITORY || 'EnesKonur/YDS-Soru';
  const branch = process.env.IG_MEDIA_BRANCH || 'ig-studio-state';
  const urls = files.map((f) => {
    const rel = f.hostedRelativePath || `media/${dateStr}/${path.basename(f.localPath)}`;
    return {
      kind: f.kind,
      localPath: f.localPath,
      publicUrl: `https://raw.githubusercontent.com/${repoSlug}/${branch}/${rel}`
    };
  });
  return { mode, urls, requiresBranchPush: true };
}
