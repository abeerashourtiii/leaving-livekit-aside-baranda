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

---

## Version 53 amendment — Reels preloading (draft for legal review)
Privacy Policy — Storage and data use on your device (replaces the preloading sentence):
"…To make Reels play instantly, while you watch a reel the app preloads in the background only the first part (about 5 to 8 seconds, roughly 1 to 2 MB) of the next reel and the one after it, without downloading the rest of the video until you move to it and actually watch it, and without preloading anything for reels you skip through quickly. It also shows the cover image or first frame immediately until the video starts and keeps a temporary part of the video in the player's memory only while you browse, without saving it as a file on your device. This uses a limited amount of internet data (which may count against a mobile data plan), even if you close the app or skip those two reels without watching them, and no personal information about you is sent because of it."

---

## Version 54 amendment — Comprehensive publishing acknowledgment (draft for legal review)
Terms of Use — new clause:
"Comprehensive publishing acknowledgment: the user's agreement to the Terms of Use and the app's policies when creating an account or signing in constitutes a comprehensive and binding agreement to all legal acknowledgments and obligations relating to publishing ads, including the publisher's acknowledgment that they own the rights to the uploaded images, videos and content or hold a lawful license to use them, that they are free of any infringement of intellectual-property or third-party rights, and that the publisher bears full legal responsibility for any content they publish through the app, without the need for a separate signed acknowledgment or a checkbox at each publication."
Copyright policy / Privacy policy: references to the mandatory "copyright ownership" checkbox are replaced by a reference to this comprehensive acknowledgment; the first-publish timestamp is retained as evidence.
