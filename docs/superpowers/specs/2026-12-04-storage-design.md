# Private screenshot storage

Implements #28 after #25 and #36. Keep the saved original immutable and readable only through an authenticated owner request. Notes keep their current workflow.

Cloud capture asks `/api/uploads` for a signed upload URL, sends the original directly to the private `sources` bucket, then finalizes `/api/recommendations` with the owned path. This preserves the 10 MB limit without sending a 10 MB body through Vercel's 4.5 MB function limit. The server downloads and fully decodes the original before acknowledging a saved recommendation. No saved record is created for an invalid image. Uploads do not overwrite; retries return the existing capture.

Paths are `user UUID/capture UUID/upload UUID.ext`. Storage RLS permits inserting only an unclaimed path in the user's folder, reading one's files, and deleting unreferenced files or files on a deleted record. It does not permit overwriting a saved original. Record columns bind paths to their owner/capture and freeze original-source fields after insertion.

Source views retain `/api/recommendations/{id}/source`. After authorization, the server creates a 60-second signed URL internally and streams its response; it never sends that bearer URL to the browser. Thus another user's copied application link still fails authorization. Streaming also avoids Vercel's buffered response size limit. Extraction uses the same stored bytes.

Deletion hides the record and invalidates its lease first, removes the image, then removes the row. A failed cleanup returns a retryable error and leaves a tombstone for retry. Existing notes/records migrations are not rerun; only the new image-column/bucket migration is applied after project access is available.

References: [Supabase Storage access control](https://supabase.com/docs/guides/storage/security/access-control), [Vercel function limits](https://vercel.com/docs/functions/limitations).
