import fs from 'node:fs/promises';
import path from 'node:path';

export interface GeminiUploadedFile {
  name: string;
  uri: string;
  mimeType: string;
}

function delayWithAbort(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new Error('Aborted'));
      return;
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new Error('Aborted'));
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

/**
 * Uploads large video/audio files via Gemini File API Resumable Upload
 * (`upload/v1beta/files`), waits until `state === 'ACTIVE'`, and returns `fileUri`.
 */
export async function uploadMediaToGeminiFileApi(params: {
  apiKey: string;
  filePath?: string;
  buffer?: Buffer;
  mimeType: string;
  displayName: string;
  signal: AbortSignal;
  onPhase?: (phase: string) => void;
}): Promise<GeminiUploadedFile> {
  const { apiKey, filePath, mimeType, displayName, signal, onPhase } = params;
  const rawBuffer =
    params.buffer ??
    (filePath ? await fs.readFile(path.resolve(filePath)) : null);

  if (!rawBuffer || rawBuffer.length === 0) {
    throw new Error('Video file contents unavailable for upload.');
  }

  const numBytes = rawBuffer.length;
  onPhase?.('Uploading video...');

  const startUrl = `https://generativelanguage.googleapis.com/upload/v1beta/files?key=${encodeURIComponent(
    apiKey.trim()
  )}`;
  const startRes = await fetch(startUrl, {
    method: 'POST',
    signal,
    headers: {
      'X-Goog-Upload-Protocol': 'resumable',
      'X-Goog-Upload-Command': 'start',
      'X-Goog-Upload-Header-Content-Length': String(numBytes),
      'X-Goog-Upload-Header-Content-Type': mimeType || 'video/mp4',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      file: { displayName: displayName || 'kima-video' },
    }),
  });

  if (!startRes.ok) {
    const errText = await startRes.text().catch(() => '');
    throw new Error(`Gemini File upload start failed (${startRes.status}): ${errText}`);
  }

  const uploadUrl =
    startRes.headers.get('x-goog-upload-url') ||
    startRes.headers.get('X-Goog-Upload-Url');
  if (!uploadUrl) {
    throw new Error('Gemini File API did not return an upload session URL.');
  }

  const uploadRes = await fetch(uploadUrl, {
    method: 'POST',
    signal,
    headers: {
      'Content-Length': String(numBytes),
      'X-Goog-Upload-Offset': '0',
      'X-Goog-Upload-Command': 'upload, finalize',
    },
    body: new Uint8Array(rawBuffer),
  });

  if (!uploadRes.ok) {
    const errText = await uploadRes.text().catch(() => '');
    throw new Error(`Gemini File upload finalize failed (${uploadRes.status}): ${errText}`);
  }

  const uploadedPayload = (await uploadRes.json()) as {
    file?: { name?: string; uri?: string; mimeType?: string; state?: string };
  };
  const fileMeta = uploadedPayload.file;
  if (!fileMeta?.name || !fileMeta.uri) {
    throw new Error('Gemini File API returned incomplete file metadata.');
  }

  let currentState = fileMeta.state || 'PROCESSING';
  let currentUri = fileMeta.uri;
  let currentMime = fileMeta.mimeType || mimeType;

  onPhase?.('Processing frames...');
  const pollStart = Date.now();
  while (currentState !== 'ACTIVE') {
    if (signal.aborted) throw new Error('Aborted');
    if (currentState === 'FAILED') {
      throw new Error('Gemini failed to process video frames.');
    }
    if (Date.now() - pollStart > 90_000) {
      throw new Error('Timed out waiting for Gemini video processing.');
    }
    await delayWithAbort(1500, signal);

    const statusRes = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/${fileMeta.name}?key=${encodeURIComponent(
        apiKey.trim()
      )}`,
      { signal }
    );
    if (!statusRes.ok) continue;
    const statusJson = (await statusRes.json()) as {
      state?: string;
      uri?: string;
      mimeType?: string;
    };
    currentState = statusJson.state || currentState;
    if (statusJson.uri) currentUri = statusJson.uri;
    if (statusJson.mimeType) currentMime = statusJson.mimeType;
  }

  onPhase?.('Video ready for timeline analysis...');
  return {
    name: fileMeta.name,
    uri: currentUri,
    mimeType: currentMime,
  };
}

export async function deleteGeminiUploadedFile(
  apiKey: string,
  fileName: string
): Promise<void> {
  if (!apiKey || !fileName) return;
  try {
    await fetch(
      `https://generativelanguage.googleapis.com/v1beta/${fileName}?key=${encodeURIComponent(
        apiKey.trim()
      )}`,
      { method: 'DELETE' }
    );
  } catch {
    // Non-fatal cleanup; Gemini expires uploaded files automatically after 48h
  }
}
