import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { execFile } from 'node:child_process';
import { createReadStream, createWriteStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import type { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { promisify } from 'node:util';
import type postgres from 'postgres';
import type { Env } from '../config/env';
import type { VideoPorts, VideoTools } from './convert';

const run = promisify(execFile);

const CONVERT_TIMEOUT_MS = 60 * 60 * 1000;
const STEP_TIMEOUT_MS = 60 * 1000;

// ffmpeg and ffprobe are installed in the worker's image only.
export const ffmpegTools: VideoTools = {
  convert: async (input, output) => {
    await run(
      'ffmpeg',
      [
        '-y',
        '-i',
        input,
        '-map',
        '0:v:0',
        '-map',
        '0:a:0?',
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-crf',
        '23',
        '-pix_fmt',
        'yuv420p',
        '-vf',
        "scale='min(1920,iw)':-2",
        '-c:a',
        'aac',
        '-b:a',
        '128k',
        // The index goes first, so a player can start before it has the whole file.
        '-movflags',
        '+faststart',
        output,
      ],
      { timeout: CONVERT_TIMEOUT_MS, maxBuffer: 16 * 1024 * 1024 },
    );
  },
  probe: async (file) => {
    const { stdout } = await run(
      'ffprobe',
      [
        '-v',
        'error',
        '-select_streams',
        'v:0',
        '-show_entries',
        'stream=width,height:format=duration',
        '-of',
        'json',
        file,
      ],
      { timeout: STEP_TIMEOUT_MS },
    );
    const probeResult = JSON.parse(stdout) as {
      streams?: { width?: number; height?: number }[];
      format?: { duration?: string };
    };
    const stream = probeResult.streams?.[0];
    if (stream?.width === undefined || stream.height === undefined) {
      throw new Error('ffprobe found no picture');
    }
    return {
      width: stream.width,
      height: stream.height,
      durationSeconds: Number(probeResult.format?.duration ?? 0),
    };
  },
  cover: async (input, output, width, atSeconds) => {
    await run(
      'ffmpeg',
      [
        '-y',
        '-ss',
        String(atSeconds),
        '-i',
        input,
        '-frames:v',
        '1',
        '-vf',
        `scale=${String(width)}:-2`,
        '-c:v',
        'libwebp',
        '-quality',
        '80',
        output,
      ],
      { timeout: STEP_TIMEOUT_MS },
    );
  },
};

export const videoPorts = (env: Env, sql: postgres.Sql): VideoPorts => {
  const storage = new S3Client({
    endpoint: env.S3_ENDPOINT,
    region: env.S3_REGION,
    credentials: { accessKeyId: env.S3_ACCESS_KEY, secretAccessKey: env.S3_SECRET_KEY },
    forcePathStyle: true,
  });
  const Bucket = env.S3_BUCKET;

  return {
    readAsset: async (id) => {
      const [row] = await sql<{ storage_key: string }[]>`
        select storage_key from assets where id = ${id}
      `;
      return row === undefined ? null : { storageKey: row.storage_key };
    },
    download: async (key, file) => {
      const { Body } = await storage.send(new GetObjectCommand({ Bucket, Key: key }));
      if (Body === undefined) throw new Error(`Object ${key} returned no body`);
      await pipeline(Body as Readable, createWriteStream(file));
    },
    upload: async (key, file, contentType) => {
      const { size } = await stat(file);
      await storage.send(
        new PutObjectCommand({
          Bucket,
          Key: key,
          Body: createReadStream(file),
          ContentLength: size,
          ContentType: contentType,
        }),
      );
      return size;
    },
    saveReady: async (id, ready) => {
      const metadata = {
        width: ready.width,
        height: ready.height,
        variants: ready.variants,
        video: { status: 'ready', durationSeconds: ready.durationSeconds },
      };
      await sql`
        update assets
        set storage_key = ${ready.storageKey}, mime_type = 'video/mp4',
            size_bytes = ${ready.sizeBytes}, metadata = ${sql.json(metadata)}
        where id = ${id}
      `;
    },
    saveFailed: async (id) => {
      await sql`
        update assets
        set metadata = jsonb_set(metadata, '{video,status}', '"failed"')
        where id = ${id}
      `;
    },
    tools: ffmpegTools,
  };
};
