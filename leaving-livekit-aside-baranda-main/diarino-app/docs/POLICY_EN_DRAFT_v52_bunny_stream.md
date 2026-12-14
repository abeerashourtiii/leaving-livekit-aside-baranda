# English draft — Bunny Stream clauses (policy version 52)

> **Status: draft for legal review — not shown in the app.**
> The app shows the Arabic text as the authoritative version of the Terms and Policies (see `app/policy/[key].tsx`).
> This file gives a faithful draft translation of the privacy-policy clauses changed in version 52 so counsel can review and publish it under the same version number.

## Privacy Policy — Service providers
"…Supabase for databases and authentication; Cloudinary for uploading and serving images and music, and for displaying older videos uploaded to it; Bunny.net (Bunny Stream) for hosting, compressing, processing and streaming new Reels videos (new videos are uploaded directly from your device to Bunny, so the service receives the video itself, its automatically generated thumbnail, your device type and your IP address at upload and viewing, for operation, delivery and security purposes; the processed video is stored on Bunny servers in the Europe region); Cloudflare for …"

## Privacy Policy — Duplicate-upload prevention
"Before uploading a photo or an audio file (or a video on the legacy Cloudinary service), the app computes a 'digital fingerprint' of the file (MD5 or SHA-256) …"

## Privacy Policy — Deleting your files from the storage service
"When you delete a listing, a music track, a photo or your account, or replace a photo, video or audio file with a new one, the old file is automatically deleted from the media storage service (Cloudinary, or Bunny Stream for new Reels videos) immediately or within minutes, after making sure it is not used by another item, retrying on any temporary error without blocking your deletion. Files that are uploaded and not saved in any item within at least 24 hours (at least 48 hours for Bunny videos) are automatically deleted as unlinked files. A temporary copy of the deleted file may remain in the content-delivery network cache or on the devices of those who viewed it for a short time after deletion."
