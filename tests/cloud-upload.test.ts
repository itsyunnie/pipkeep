import { afterEach, describe, expect, it, vi } from "vitest";
import { prepareCloudUpload, uploadCloudImage } from "../components/cloud-upload";

afterEach(() => vi.unstubAllGlobals());
describe("direct screenshot uploads", () => {
  const file = () => new File([new Uint8Array(5 * 1024 * 1024)], "large.png", { type: "image/png" });
  const ticket = () => ({ path: "owner/capture/image.png", signedUrl: "https://storage.example/upload?token=test", token: "test" });
  it("sends only metadata through the app, and bytes directly without cookies or overwrite", async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(Response.json(ticket())).mockResolvedValueOnce(Response.json({ Key: "image.png" }));
    vi.stubGlobal("fetch", fetcher);
    const image = file(), prepared = await prepareCloudUpload(image, "capture");
    await uploadCloudImage(image, prepared);
    expect(fetcher.mock.calls[0][0]).toBe("/api/uploads");
    expect(fetcher.mock.calls[0][1].body.length).toBeLessThan(200);
    expect(fetcher.mock.calls[1][1]).toMatchObject({ body: image, credentials: "omit", headers: { "x-upsert": "false" } });
    await uploadCloudImage(image, prepared);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
  it("allows finalization after an upload response was lost, without overwriting", async () => {
    const fetcher = vi.fn().mockResolvedValue(Response.json({ statusCode: "409" }, { status: 400 }));
    vi.stubGlobal("fetch", fetcher);
    const prepared = ticket();
    await expect(uploadCloudImage(file(), prepared)).resolves.toBeUndefined();
    await uploadCloudImage(file(), prepared);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it("does not finalize a failed upload or expose provider text", async () => {
    const fetcher = vi.fn().mockResolvedValue(Response.json({ message: "sensitive token" }, { status: 403 }));
    vi.stubGlobal("fetch", fetcher);
    const prepared = ticket();
    await expect(uploadCloudImage(file(), prepared)).rejects.toThrow("could not finish uploading");
    expect(prepared).not.toHaveProperty("complete");
    expect(prepared).toHaveProperty("expired", true);
  });
});
