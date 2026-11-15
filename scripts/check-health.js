const port = process.env.PORT || 5050;
const host = process.env.HOST || 'localhost';

async function check() {
  console.log(`Checking NORTHACTIVE API health at http://${host}:${port}...`);

  try {
    const liveRes = await fetch(`http://${host}:${port}/health/live`);
    const liveData = await liveRes.json();
    console.log(`[Liveness]  Status: ${liveRes.status} ${liveRes.statusText}`, liveData);
  } catch (err) {
    console.error('[Liveness]  FAILED to connect:', err.message);
  }

  try {
    const readyRes = await fetch(`http://${host}:${port}/health/ready`);
    const readyData = await readyRes.json();
    console.log(`[Readiness] Status: ${readyRes.status} ${readyRes.statusText}`, readyData);
  } catch (err) {
    console.error('[Readiness] FAILED to connect:', err.message);
  }
}

check();
