import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import sharp from "sharp";
import { AppError, MAX_IMAGE_BYTES, MAX_IMAGE_PIXELS, validateImage, validateImageContents } from "../lib/validation";
import { POST } from "../app/api/recommendations/route";

const storeMock = vi.hoisted(() => ({ create: vi.fn(() => ({ id: "saved-image" })) }));
vi.mock("../lib/store", () => ({ getStore: () => storeMock }));

function uploadRequest(data: Buffer, mimeType: string): Request {
  const form = new FormData();
  form.set("capture_id", "10000000-0000-4000-8000-000000000001");
  form.set("image", new File([new Uint8Array(data)], "source.png", { type: mimeType }));
  return new Request("http://localhost:3000/api/recommendations", { method: "POST", body: form });
}

describe("uploaded image contents", () => {
  let png: Buffer;
  let jpeg: Buffer;
  beforeEach(() => storeMock.create.mockClear());

  beforeAll(async () => {
    const source = { create: { width: 16, height: 12, channels: 3 as const, background: "#56458c" } };
    png = await sharp(source).png().toBuffer();
    jpeg = await sharp(source).jpeg().toBuffer();
  });

  it("accepts a genuinely decodable PNG and preserves its bytes", async () => {
    const original = Buffer.from(png);
    await expect(validateImageContents(png, "image/png")).resolves.toBe("image/png");
    expect(png.equals(original)).toBe(true);
  });

  it("accepts a genuinely decodable JPEG and preserves its bytes", async () => {
    const original = Buffer.from(jpeg);
    await expect(validateImageContents(jpeg, "image/jpeg")).resolves.toBe("image/jpeg");
    expect(jpeg.equals(original)).toBe(true);
  });

  it("rejects a four-byte JPEG header in the fast check", () => {
    expect(() => validateImage(Buffer.from([255, 216, 255, 0]), "image/jpeg")).toThrow(AppError);
  });

  it("rejects fake data even when its magic bytes pass the fast check", async () => {
    const fakeJpeg = Buffer.alloc(100);
    fakeJpeg.set([255, 216, 255, 224]);
    expect(validateImage(fakeJpeg, "image/jpeg")).toBe("image/jpeg");
    await expect(validateImageContents(fakeJpeg, "image/jpeg")).rejects.toMatchObject({ code: "INVALID_IMAGE", status: 415 });
    const fakePng = Buffer.alloc(100);
    fakePng.set(png.subarray(0, 24));
    expect(validateImage(fakePng, "image/png")).toBe("image/png");
    await expect(validateImageContents(fakePng, "image/png")).rejects.toMatchObject({ code: "INVALID_IMAGE", status: 415 });
  });

  it("rejects PNG and JPEG files with truncated pixel data", async () => {
    const pngIdat = png.indexOf(Buffer.from("IDAT"));
    const truncatedPng = png.subarray(0, pngIdat + 5);
    expect(validateImage(truncatedPng, "image/png")).toBe("image/png");
    await expect(validateImageContents(truncatedPng, "image/png")).rejects.toMatchObject({ code: "INVALID_IMAGE", status: 415 });
    const startOfScan = jpeg.indexOf(Buffer.from([255, 218]));
    const truncatedJpeg = jpeg.subarray(0, startOfScan + 6);
    expect(validateImage(truncatedJpeg, "image/jpeg")).toBe("image/jpeg");
    await expect(validateImageContents(truncatedJpeg, "image/jpeg")).rejects.toMatchObject({ code: "INVALID_IMAGE", status: 415 });
  });

  it("rejects a correctly encoded image above the decoded pixel limit", async () => {
    const large = await sharp({ create: { width: 4001, height: 4000, channels: 3, background: "#ffffff" } }).png().toBuffer();
    expect(4001 * 4000).toBeGreaterThan(MAX_IMAGE_PIXELS);
    expect(large.length).toBeLessThan(MAX_IMAGE_BYTES);
    await expect(validateImageContents(large, "image/png")).rejects.toMatchObject({ code: "INVALID_IMAGE", status: 415 });
  });

  it("rejects claimed MIME type mismatches and oversized compressed files", async () => {
    await expect(validateImageContents(png, "image/jpeg")).rejects.toMatchObject({ code: "INVALID_IMAGE", status: 415 });
    await expect(validateImageContents(Buffer.alloc(MAX_IMAGE_BYTES + 1), "image/png")).rejects.toMatchObject({ code: "IMAGE_TOO_LARGE", status: 413 });
  });

  it("returns a stable public error without leaking the decoder message", async () => {
    const invalid = Buffer.alloc(100);
    invalid.set([255, 216, 255, 224]);
    await expect(validateImageContents(invalid, "image/jpeg")).rejects.toMatchObject({
      code: "INVALID_IMAGE",
      message: "This image could not be read. Choose a complete JPG or PNG with no more than 16 million pixels.",
      status: 415,
      retryable: false,
    });
  });

  it("does not persist an upload whose image contents cannot be decoded", async () => {
    const invalid = Buffer.alloc(100);
    invalid.set([255, 216, 255, 224]);
    const response = await POST(uploadRequest(invalid, "image/jpeg"));
    expect(response.status).toBe(415);
    expect(await response.json()).toMatchObject({ error: { code: "INVALID_IMAGE", retryable: false } });
    expect(storeMock.create).not.toHaveBeenCalled();
  });

  it("passes the original bytes to persistence only after a successful decode", async () => {
    const response = await POST(uploadRequest(png, "image/png"));
    expect(response.status).toBe(201);
    expect(storeMock.create).toHaveBeenCalledOnce();
    expect(storeMock.create).toHaveBeenCalledWith(expect.objectContaining({ image: expect.objectContaining({ data: png, mimeType: "image/png" }) }));
  });
});
