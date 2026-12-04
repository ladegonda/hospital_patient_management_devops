
const { spawn } = require('child_process');

describe('HopeCare Hospital Health Endpoint', () => {
  let server;
  let baseUrl;
  let output = '';

  beforeAll(async () => {
    const port = 3101;

    server = spawn(process.execPath, ['server.js'], {
      cwd: __dirname + '/..',
      env: {
        ...process.env,
        PORT: String(port)
      },
      stdio: ['ignore', 'pipe', 'pipe']
    });

    server.stdout.on('data', data => {
      output += data.toString();
    });

    server.stderr.on('data', data => {
      output += data.toString();
    });

    baseUrl = `http://127.0.0.1:${port}`;

    let ready = false;

    for (let i = 0; i < 30; i++) {
      if (server.exitCode !== null) {
        throw new Error(output);
      }

      try {
        const response = await fetch(`${baseUrl}/health`);

        if (response.status === 200) {
          ready = true;
          break;
        }
      } catch (error) {
        // Server may still be starting.
      }

      await new Promise(resolve => setTimeout(resolve, 500));
    }

    if (!ready) {
      throw new Error(`Server did not become ready:\n${output}`);
    }
  }, 20000);

  afterAll(() => {
    if (server && server.exitCode === null) {
      server.kill('SIGTERM');
    }
  });

  test('GET /health should return HTTP 200', async () => {
    const response = await fetch(`${baseUrl}/health`);

    expect(response.status).toBe(200);
  });

  test('GET /health should return healthy status', async () => {
    const response = await fetch(`${baseUrl}/health`);
    const data = await response.json();

    expect(data.status).toBe('healthy');
    expect(data.service).toBe('hospital-patient-management');
  });
});
