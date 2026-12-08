export const GET = () =>
  new Response(
    JSON.stringify({
      commit: process.env.GITHUB_SHA || 'local',
      built: new Date().toISOString(),
    }),
    {
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
      },
    },
  );
