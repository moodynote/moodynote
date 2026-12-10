import {
  AbortMultipartUploadCommand,
  CompleteMultipartUploadCommand,
  CreateBucketCommand,
  CreateMultipartUploadCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client,
  UploadPartCommand,
} from '@aws-sdk/client-s3';
import { Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import type { Readable } from 'node:stream';
import { ENV } from '../config/config.module';
import type { Env } from '../config/env';

// S3 refuses a part under 5 MB, the last one excepted.
const PART_BYTES = 8 * 1024 * 1024;

export class StreamRefusedError extends Error {}

@Injectable()
export class StorageService implements OnModuleInit {
  private readonly logger = new Logger(StorageService.name);
  private readonly client: S3Client;

  constructor(@Inject(ENV) private readonly env: Env) {
    this.client = new S3Client({
      endpoint: env.S3_ENDPOINT,
      region: env.S3_REGION,
      credentials: { accessKeyId: env.S3_ACCESS_KEY, secretAccessKey: env.S3_SECRET_KEY },
      // Virtual-host style would resolve bucket.storage, a host the internal network does not have.
      forcePathStyle: true,
    });
  }

  async onModuleInit(): Promise<void> {
    const Bucket = this.env.S3_BUCKET;

    try {
      await this.client.send(new HeadBucketCommand({ Bucket }));
    } catch {
      try {
        await this.client.send(new CreateBucketCommand({ Bucket }));
        this.logger.log(`Created storage bucket ${Bucket}`);
      } catch (error: unknown) {
        this.logger.warn(
          `Storage bucket ${Bucket} is neither present nor creatable; uploads will fail until it is: ${String(error)}`,
        );
      }
    }
  }

  async put(key: string, body: Buffer, contentType: string): Promise<void> {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.env.S3_BUCKET,
        Key: key,
        Body: body,
        ContentType: contentType,
      }),
    );
  }

  async delete(key: string): Promise<void> {
    await this.client.send(new DeleteObjectCommand({ Bucket: this.env.S3_BUCKET, Key: key }));
  }

  async putStream(
    key: string,
    body: AsyncIterable<unknown>,
    contentType: string,
    maxBytes: number,
    onChunk?: (chunk: Buffer) => void,
  ): Promise<number> {
    const Bucket = this.env.S3_BUCKET;
    const { UploadId } = await this.client.send(
      new CreateMultipartUploadCommand({ Bucket, Key: key, ContentType: contentType }),
    );
    if (UploadId === undefined) throw new Error(`No multipart upload was opened for ${key}`);

    const parts: { ETag: string; PartNumber: number }[] = [];
    let pendingChunks: Buffer[] = [];
    let pendingBytes = 0;
    let totalBytes = 0;
    const sendPendingPart = async () => {
      if (pendingBytes === 0) return;
      const PartNumber = parts.length + 1;
      const { ETag } = await this.client.send(
        new UploadPartCommand({
          Bucket,
          Key: key,
          UploadId,
          PartNumber,
          Body: Buffer.concat(pendingChunks, pendingBytes),
        }),
      );
      parts.push({ ETag: ETag ?? '', PartNumber });
      pendingChunks = [];
      pendingBytes = 0;
    };

    try {
      for await (const rawChunk of body) {
        const chunk = Buffer.isBuffer(rawChunk) ? rawChunk : Buffer.from(rawChunk as Uint8Array);
        totalBytes += chunk.length;
        if (totalBytes > maxBytes)
          throw new StreamRefusedError(`More than ${String(maxBytes)} bytes`);
        onChunk?.(chunk);
        pendingChunks.push(chunk);
        pendingBytes += chunk.length;
        if (pendingBytes >= PART_BYTES) await sendPendingPart();
      }
      await sendPendingPart();
      if (parts.length === 0) throw new StreamRefusedError('An empty body');
      await this.client.send(
        new CompleteMultipartUploadCommand({
          Bucket,
          Key: key,
          UploadId,
          MultipartUpload: { Parts: parts },
        }),
      );
      return totalBytes;
    } catch (error: unknown) {
      await this.client
        .send(new AbortMultipartUploadCommand({ Bucket, Key: key, UploadId }))
        .catch(() => undefined);
      throw error;
    }
  }

  // Both ends included, as in an HTTP Range header.
  async getRange(
    key: string,
    start: number,
    end: number | undefined,
  ): Promise<{ stream: Readable; first: number; last: number; total: number }> {
    const response = await this.client.send(
      new GetObjectCommand({
        Bucket: this.env.S3_BUCKET,
        Key: key,
        Range: `bytes=${String(start)}-${end === undefined ? '' : String(end)}`,
      }),
    );
    const body = response.Body;
    const match = /bytes (\d+)-(\d+)\/(\d+)/.exec(response.ContentRange ?? '');
    if (body === undefined || match === null) throw new Error(`Object ${key} answered no range`);
    return {
      stream: body as Readable,
      first: Number(match[1]),
      last: Number(match[2]),
      total: Number(match[3]),
    };
  }

  async getStream(key: string): Promise<Readable> {
    const response = await this.client.send(
      new GetObjectCommand({ Bucket: this.env.S3_BUCKET, Key: key }),
    );

    const body = response.Body;
    if (body === undefined) throw new Error(`Object ${key} returned no body`);
    return body as Readable;
  }
}
