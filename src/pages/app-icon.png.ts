import sharp from 'sharp';

export async function GET() {
  const icon = await sharp('public/favicon.png')
    .resize(192, 192)
    .png()
    .toBuffer();
  return new Response(new Uint8Array(icon), {
    headers: { 'Content-Type': 'image/png' },
  });
}
