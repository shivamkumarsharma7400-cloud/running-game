import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const outDir = path.resolve(
  'C:/Users/shiva/.gemini/antigravity/brain/74ec727f-656c-4d7e-805e-c08051b3a821/scratch/qa_shots'
);
const userDataDir = path.join(outDir, 'chrome-profile');
fs.mkdirSync(userDataDir, { recursive: true });

const preview = spawn(
  process.execPath,
  ['node_modules/vite/bin/vite.js', 'preview', '--port', '4181', '--strictPort'],
  { stdio: 'ignore' }
);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitForServer(url) {
  for (let i = 0; i < 40; i++) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {}
    await sleep(250);
  }
  throw new Error('Preview server did not start in time');
}

async function main() {
  const url = 'http://localhost:4181';
  await waitForServer(url);

  const chrome = spawn(
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    [
      '--headless=new',
      '--remote-debugging-port=9231',
      `--user-data-dir=${userDataDir}`,
      '--window-size=390,844',
      '--enable-webgl',
      '--ignore-gpu-blocklist',
      '--no-first-run',
      '--no-default-browser-check',
      url,
    ],
    { stdio: 'ignore' }
  );

  try {
    let wsUrl = '';
    for (let i = 0; i < 40; i++) {
      try {
        const res = await fetch('http://127.0.0.1:9231/json/list');
        const tabs = await res.json();
        const page = tabs.find((t) => t.type === 'page');
        if (page?.webSocketDebuggerUrl) {
          wsUrl = page.webSocketDebuggerUrl;
          break;
        }
      } catch {}
      await sleep(250);
    }
    if (!wsUrl) throw new Error('Chrome DevTools WebSocket not found');

    const ws = new WebSocket(wsUrl);
    await new Promise((res, rej) => {
      ws.addEventListener('open', res);
      ws.addEventListener('error', rej);
    });

    let msgId = 1;
    const pending = new Map();
    const consoleErrors = [];
    const pageErrors = [];
    const failedRequests = [];

    ws.addEventListener('message', (ev) => {
      const data = JSON.parse(ev.data.toString());
      if (data.id && pending.has(data.id)) {
        const { resolve, reject } = pending.get(data.id);
        pending.delete(data.id);
        if (data.error) reject(new Error(data.error.message));
        else resolve(data.result);
      } else if (data.method === 'Runtime.consoleAPICalled' && data.params.type === 'error') {
        consoleErrors.push(data.params.args.map((a) => a.value ?? a.description ?? '').join(' '));
      } else if (data.method === 'Runtime.exceptionThrown') {
        pageErrors.push(JSON.stringify(data.params.exceptionDetails));
      } else if (data.method === 'Network.loadingFailed') {
        failedRequests.push(data.params.errorText);
      }
    });

    const cdp = (method, params = {}) =>
      new Promise((resolve, reject) => {
        const id = msgId++;
        pending.set(id, { resolve, reject });
        ws.send(JSON.stringify({ id, method, params }));
      });

    const evalJS = async (expression) => {
      const res = await cdp('Runtime.evaluate', { expression, returnByValue: true });
      return res.result?.value;
    };

    const shot = async (name) => {
      const s = await cdp('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(outDir, name), Buffer.from(s.data, 'base64'));
    };

    const pressKey = async (key) => {
      await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key, code: key });
      await sleep(45);
      await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key, code: key });
    };

    await cdp('Page.enable');
    await cdp('Runtime.enable');
    await cdp('Network.enable');

    // 1. Wait for loading to finish
    for (let i = 0; i < 60; i++) {
      const hidden = await evalJS(`document.getElementById('loading-screen')?.classList.contains('hidden')`);
      if (hidden === true) break;
      await sleep(250);
    }
    await sleep(1000);
    await shot('01_lobby_tanjiro.png');

    // 1b. Switch to Sasuke in Lobby, verify character switches, then capture Lobby & brief run
    await evalJS(`document.getElementById('char-btn-sasuke').click(); true`);
    await sleep(1400);
    const sasukeState = await evalJS(`window.__GAME_DEBUG__.getState().selectedCharacter`);
    await shot('01b_lobby_sasuke.png');

    await evalJS(`document.getElementById('btn-play').click(); true`);
    await sleep(900);
    await shot('03b_run_sasuke.png');

    // Return to Lobby via Pause -> Back to Lobby, switch back to Tanjiro
    await evalJS(`document.getElementById('btn-pause').click(); true`);
    await sleep(250);
    await evalJS(`document.getElementById('btn-pause-lobby').click(); true`);
    await sleep(450);
    await evalJS(`document.getElementById('char-btn-tanjiro').click(); true`);
    await sleep(600);
    const tanjiroState = await evalJS(`window.__GAME_DEBUG__.getState().selectedCharacter`);

    // 2. Open Upgrades & Settings
    await evalJS(`document.getElementById('btn-shop').click(); true`);
    await sleep(300);
    await shot('02_upgrades.png');
    await evalJS(`document.getElementById('btn-close-shop').click(); true`);
    await sleep(200);

    await evalJS(`document.getElementById('btn-settings').click(); true`);
    await sleep(250);
    await evalJS(`document.getElementById('btn-close-settings').click(); true`);
    await sleep(250);

    // 3. Start Infinite Run with Tanjiro!
    await evalJS(`document.getElementById('btn-play').click(); true`);
    await sleep(900);
    await shot('03_run_tanjiro.png');

    // 4. Inject 30ms in-page QA pilot so reflexes match real 60Hz gameplay (no CDP latency)
    await evalJS(`
      window.__QA_STATS__ = { maxDist: 0, maxZone: 1, peakCoins: 0, geoSamples: [] };
      let lastAct = 0;
      window.__QA_TIMER__ = setInterval(() => {
        const st = window.__GAME_DEBUG__.getState();
        if (!st || st.screen !== 'playing') return;
        window.__QA_STATS__.maxDist = Math.max(window.__QA_STATS__.maxDist, st.distanceMeters);
        window.__QA_STATS__.maxZone = Math.max(window.__QA_STATS__.maxZone, st.zoneId);
        window.__QA_STATS__.peakCoins = Math.max(window.__QA_STATS__.peakCoins, st.runCoins);

        const now = performance.now();
        if (now - lastAct < 210) return;

        const up = window.__GAME_DEBUG__.getUpcomingObstacles();
        const danger = up.find(o => (o.laneIndex === st.laneIndex || o.kind === 'chasm' || o.kind === 'roller') && o.dist < 10.5);
        if (!danger) return;

        lastAct = now;
        let key = null;
        if (danger.kind === 'branch') {
          key = 'ArrowDown';
        } else if (danger.kind === 'chasm') {
          key = 'ArrowUp';
        } else {
          const blocked = new Set(up.filter(o => o.dist < 14).map(o => o.laneIndex));
          const safe = [1, 0, 2].find(l => !blocked.has(l) && l !== st.laneIndex);
          if (safe !== undefined) key = safe < st.laneIndex ? 'ArrowLeft' : 'ArrowRight';
          else key = 'ArrowUp';
        }
        if (key) window.dispatchEvent(new KeyboardEvent('keydown', { key }));
      }, 30);
      true;
    `);

    let pausedVisible = false;
    let capturedJump = false;
    let capturedZone2 = false;
    const geoCounts = [];

    for (let i = 0; i < 65; i++) {
      await sleep(450);
      const st = await evalJS(`window.__GAME_DEBUG__.getState()`);
      if (!st) break;
      const mem = await evalJS(`window.__GAME_DEBUG__.getSceneStats()`);
      geoCounts.push(mem.geometries);

      if (!capturedJump && st.distanceMeters >= 25) {
        await pressKey('ArrowUp');
        await sleep(160);
        await shot('04_run_jump.png');
        capturedJump = true;
      }

      if (!pausedVisible && st.distanceMeters >= 90) {
        await evalJS(`document.getElementById('btn-pause').click(); true`);
        await sleep(250);
        pausedVisible = await evalJS(`!document.getElementById('pause-modal').classList.contains('hidden')`);
        await evalJS(`document.getElementById('btn-resume').click(); true`);
      }

      if (!capturedZone2 && st.distanceMeters >= 245) {
        await shot('05_run_zone2.png');
        capturedZone2 = true;
      }
      if (st.distanceMeters >= 320 || st.screen === 'result') break;
    }

    const qaStats = await evalJS(`clearInterval(window.__QA_TIMER__); window.__QA_STATS__`);
    const maxDist = qaStats?.maxDist ?? 0;
    const maxZone = qaStats?.maxZone ?? 1;
    const peakCoins = qaStats?.peakCoins ?? 0;

    // 6. Test Game Over summary & coin banking (wait/let hazards hit or finish cleanly)
    // Wait up to 15s without dodging until hearts reach 0
    for (let i = 0; i < 120; i++) {
      const state = await evalJS(`window.__GAME_DEBUG__.getState()`);
      if (!state || state.screen === 'result') break;
      await sleep(200);
    }
    await sleep(600);
    const endState = await evalJS(`window.__GAME_DEBUG__.getState()`);
    await shot('06_summary.png');

    // Return to Lobby and verify wallet persisted!
    await evalJS(`document.getElementById('btn-result-lobby').click(); true`);
    await sleep(500);
    const lobbyCoins = await evalJS(`document.getElementById('lobby-total-coins')?.textContent`);
    const lobbyBest = await evalJS(`document.getElementById('lobby-best-dist')?.textContent`);

    console.log('=== QA VERIFICATION REPORT ===');
    console.log(
      JSON.stringify(
        {
          sasukeState,
          tanjiroState,
          maxDist,
          maxZone,
          peakCoins,
          pausedVisible,
          endScreen: endState?.screen,
          lobbyCoins,
          lobbyBest,
          geometriesOverTime: geoCounts,
          consoleErrors,
          pageErrors,
          failedRequests,
        },
        null,
        2
      )
    );

    if (consoleErrors.length > 0 || pageErrors.length > 0 || failedRequests.length > 0) {
      process.exitCode = 1;
    }
    if (maxDist < 220 || !pausedVisible) {
      process.exitCode = 1;
    }

    ws.close();
  } finally {
    chrome.kill();
    preview.kill();
  }
}

main().catch((err) => {
  console.error('QA FAILED:', err);
  preview.kill();
  process.exit(1);
});
