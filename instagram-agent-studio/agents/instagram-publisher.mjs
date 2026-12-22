/**
 * Agent 6: Instagram Publisher
 * Publishes Single Image, Carousel (2-10 items), or Reels via Meta Instagram Graph API v22.0.
 * Never uses username/password login. Supports full DRY_RUN validation.
 */

function resolveApiBase(token) {
  const explicit = process.env.IG_API_BASE?.trim();
  if (explicit) return explicit.replace(/\/+$/, '');
  // Facebook Page / System User tokens start with EAA -> graph.facebook.com
  if (String(token || '').startsWith('EAA')) {
    return 'https://graph.facebook.com/v22.0';
  }
  // Instagram Login user tokens -> graph.instagram.com
  return 'https://graph.instagram.com/v22.0';
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function graphRequest(url, options = {}) {
  const res = await fetch(url, options);
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text };
  }
  if (!res.ok || json.error) {
    throw new Error(`Instagram Graph API error (${res.status}): ${JSON.stringify(json)}`);
  }
  return json;
}

async function waitForContainerReady(apiBase, containerId, token, timeoutMs = 180_000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const url = `${apiBase}/${containerId}?fields=status_code,status&access_token=${encodeURIComponent(token)}`;
    const status = await graphRequest(url);
    const code = status.status_code;
    if (code === 'FINISHED' || code === 'PUBLISHED') {
      return status;
    }
    if (code === 'ERROR' || code === 'EXPIRED') {
      throw new Error(`Container ${containerId} failed with status ${code}: ${JSON.stringify(status)}`);
    }
    await sleep(4000);
  }
  throw new Error(`Timed out waiting for Instagram container ${containerId} to finish processing.`);
}

async function publishContainer(apiBase, igUserId, creationId, token) {
  const body = new URLSearchParams({
    creation_id: creationId,
    access_token: token
  });
  return graphRequest(`${apiBase}/${igUserId}/media_publish`, {
    method: 'POST',
    body
  });
}

async function postFirstComment(apiBase, mediaId, message, token) {
  if (!message) return null;
  try {
    const body = new URLSearchParams({
      message,
      access_token: token
    });
    return await graphRequest(`${apiBase}/${mediaId}/comments`, {
      method: 'POST',
      body
    });
  } catch (err) {
    // Non-fatal: some apps only approve content_publish without manage_comments
    console.warn(`[Ajan-6-Yayinci] İlk yorum eklenemedi (yetki eksik olabilir): ${err?.message || err}`);
    return null;
  }
}

export async function runInstagramPublisherAgent({
  format,
  hostedMedia,
  copy,
  dryRun = false
}) {
  const startedAt = Date.now();

  if (!copy?.full_caption) {
    throw new Error('Publisher requires copy.full_caption.');
  }

  if (dryRun) {
    let authCheck = { checked: false, ok: null };
    const dryIgUserId = process.env.IG_USER_ID?.trim();
    const dryToken = process.env.IG_ACCESS_TOKEN?.trim();
    if (dryIgUserId && dryToken) {
      const apiBase = resolveApiBase(dryToken);
      try {
        const info = await graphRequest(
          `${apiBase}/${dryIgUserId}?fields=id,username&access_token=${encodeURIComponent(dryToken)}`
        );
        authCheck = {
          checked: true,
          ok: true,
          id: info.id || dryIgUserId,
          username: info.username || null,
          apiBase
        };
        console.log(`[Ajan-6-Yayinci] IG Auth Check: OK (@${info.username || info.id})`);
      } catch (err) {
        authCheck = {
          checked: true,
          ok: false,
          apiBase,
          error: String(err?.message || err)
        };
        console.warn(`[Ajan-6-Yayinci] IG Auth Check: FAILED (${authCheck.error})`);
      }
    }

    return {
      published: false,
      dryRun: true,
      format,
      authCheck,
      payloadPreview: {
        mediaHostMode: hostedMedia.mode,
        mediaCount: hostedMedia.urls.length,
        urls: hostedMedia.urls.map((u) => u.publicUrl),
        captionLength: copy.full_caption.length,
        firstComment: copy.first_comment
      },
      meta: {
        agentName: 'Ajan-6-Instagram-Yayincisi',
        durationMs: Date.now() - startedAt
      }
    };
  }

  const igUserId = process.env.IG_USER_ID?.trim();
  const token = process.env.IG_ACCESS_TOKEN?.trim();
  if (!igUserId || !token) {
    throw new Error('IG_USER_ID or IG_ACCESS_TOKEN missing. Set them in GitHub Secrets or .env.');
  }

  const apiBase = resolveApiBase(token);
  let creationId = null;

  if (format === 'single') {
    const imgUrl = hostedMedia.urls[0]?.publicUrl;
    const body = new URLSearchParams({
      image_url: imgUrl,
      caption: copy.full_caption,
      access_token: token
    });

    const created = await graphRequest(`${apiBase}/${igUserId}/media`, { method: 'POST', body });
    creationId = created.id;
    await waitForContainerReady(apiBase, creationId, token, 90_000);
  } else if (format === 'carousel') {
    const childIds = [];
    for (const item of hostedMedia.urls) {
      const body = new URLSearchParams({
        image_url: item.publicUrl,
        is_carousel_item: 'true',
        access_token: token
      });
      const child = await graphRequest(`${apiBase}/${igUserId}/media`, { method: 'POST', body });
      await waitForContainerReady(apiBase, child.id, token, 90_000);
      childIds.push(child.id);
    }

    const parentBody = new URLSearchParams({
      media_type: 'CAROUSEL',
      children: childIds.join(','),
      caption: copy.full_caption,
      access_token: token
    });
    const parent = await graphRequest(`${apiBase}/${igUserId}/media`, { method: 'POST', body: parentBody });
    creationId = parent.id;
    await waitForContainerReady(apiBase, creationId, token, 90_000);
  } else if (format === 'reel') {
    const videoItem = hostedMedia.urls.find((u) => u.kind === 'video');
    const coverItem = hostedMedia.urls.find((u) => u.kind === 'cover');
    if (!videoItem) throw new Error('Reel format requires hosted video URL.');

    const body = new URLSearchParams({
      media_type: 'REELS',
      video_url: videoItem.publicUrl,
      caption: copy.full_caption,
      share_to_feed: 'true',
      access_token: token
    });
    if (coverItem?.publicUrl) {
      body.set('cover_url', coverItem.publicUrl);
    }

    const created = await graphRequest(`${apiBase}/${igUserId}/media`, { method: 'POST', body });
    creationId = created.id;
    await waitForContainerReady(apiBase, creationId, token, 240_000);
  } else {
    throw new Error(`Unsupported Instagram format: ${format}`);
  }

  const published = await publishContainer(apiBase, igUserId, creationId, token);
  const mediaId = published.id;
  const commentRes = await postFirstComment(apiBase, mediaId, copy.first_comment, token);

  return {
    published: true,
    dryRun: false,
    format,
    apiBase,
    creationId,
    mediaId,
    firstCommentId: commentRes?.id || null,
    meta: {
      agentName: 'Ajan-6-Instagram-Yayincisi',
      durationMs: Date.now() - startedAt
    }
  };
}
