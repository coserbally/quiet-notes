# Ethanverse public media

Pages is the default. Enable R2 only after provisioning the dedicated public bucket
`ethanverse-media` on the 1705021.xyz account and connecting `media.1705021.xyz` to it.
Never add private entries, private KV objects or secrets to public/uploads.
Use Standard storage, disable directory listings, preserve Range and Content-Type.
Allow anonymous GET/HEAD for public objects. No cross-origin credentials are needed.
Scope any cache rules to this hostname and /ethanverse/ only. Respect origin Cache-Control.
Do not cache error responses. No changes to blog-api are required.

1. In Cloudflare create an R2 Object Read & Write S3 token limited to this bucket.
   Set GitHub Actions repository secrets R2_ACCESS_KEY_ID and R2_SECRET_ACCESS_KEY
   directly in GitHub. Do not put them in source or chat.
2. Set repository variable ETHANVERSE_R2 to 1 and run Deploy blog to GitHub Pages.
   The workflow uses AWS CLI v2 on ubuntu-latest. It uploads content-addressed files
   before deploying HTML and checks Range, size and MIME through the public host.
   A failed validation stops publication. Disable the variable and rebuild to roll back.
3. Replace the landscape intro with npm run intro -- "/absolute/path/to/master.mp4".
   The separate portrait phone asset is src/assets/galaxy-portrait.mp4 with
   src/assets/galaxy-portrait.jpg. Keep both files when replacing the landscape master.
   Verify the homepage center logo replays the right variant after skipping and after completion.
   Keep the master outside the repo. Commit both MP4s, poster and checksum.
   npm run build also validates H.264, pixel format, duration and Fast Start.
4. Public uploads still enter GitHub via the existing editor. CI restores the derivative
   cache and generates AVIF/WebP, video posters and H.264 playback copies. Pages keeps
   original editor URLs and both light landscape and portrait intros for fallback. Private KV content is excluded.
   No automatic deletion of older R2 keys. For takedowns remove every related object
   and purge its CDN URLs. Long-lived client caches may retain public downloads.

Local validation (no account writes):

    ETHANVERSE_R2=1 npm run build
    ETHANVERSE_R2=1 node scripts/publish-media.mjs --dry-run

The dry run stages public objects in a temporary directory. Check a fresh Pages visit,
a cached visit, WeChat tap-to-play, and a failed CDN request after deployment.
