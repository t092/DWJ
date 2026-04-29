const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

const overlay = document.getElementById('overlay');
const overlayTitle = document.getElementById('overlayTitle');
const overlayText = document.getElementById('overlayText');
const startBtn = document.getElementById('startBtn');
const altitudeEl = document.getElementById('altitude');
const scoreEl = document.getElementById('score');
const livesEl = document.getElementById('lives');
const statusEl = document.getElementById('status');

const bgMusic = new Audio('./GameSe.mp3');
bgMusic.loop = true;
bgMusic.volume = 0.5;

overlay.style.backgroundImage = "url('./GAMEOP.jpg')";

const WORLD_TOP = 6800;
const LAYER_STEP = 130;
const PLATFORM_W = 130;
const PLATFORM_H = 12;
const PLAYER_W = 110;
const PLAYER_H = 110;
const WALL_WIDTH = 120;
const START_SCREEN_RATIO_FROM_BOTTOM = 0.6; // 3/5 up the screen
const START_FOOT_Y = Math.floor(canvas.height * START_SCREEN_RATIO_FROM_BOTTOM);

const GRAVITY = 1700;
const MOVE_SPEED = 410;
const JUMP_POWER = 860;
const AUTO_SCROLL = 62;
const BREAK_PLATFORM_DELAY = 0.6;

const input = { left: false, right: false, jump: false };
let running = false;
const MAX_LIVES = 3;

const rng = (seed => () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296)(20260427);

const assets = {
  forward: loadImage('./animations/dragon_forward_strip.png'),
  backward: loadImage('./animations/dragon_backward_strip.png'),
  jump: loadImage('./animations/dragon_jump_strip.png'),
  wall: loadImage('./wall.jpg'),
  peddle: loadImage('./Peddle.png'),
};

const animInfo = {
  forward: { frames: 12, fps: 13 },
  backward: { frames: 12, fps: 13 },
  jump: { frames: 16, fps: 14 },
};

let game;

startBtn.addEventListener('click', () => {
  resetGame();
  overlay.classList.add('hidden');
  running = true;
  statusEl.textContent = '持續向上衝';
  bgMusic.currentTime = 0;
  bgMusic.play().catch(e => console.error('Audio play failed:', e));
});

window.addEventListener('keydown', e => {
  if (['ArrowLeft', 'a', 'A'].includes(e.key)) input.left = true;
  if (['ArrowRight', 'd', 'D'].includes(e.key)) input.right = true;
  if (['ArrowUp', 'w', 'W', ' '].includes(e.key)) {
    input.jump = true;
    e.preventDefault();
  }
});

window.addEventListener('keyup', e => {
  if (['ArrowLeft', 'a', 'A'].includes(e.key)) input.left = false;
  if (['ArrowRight', 'd', 'D'].includes(e.key)) input.right = false;
  if (['ArrowUp', 'w', 'W', ' '].includes(e.key)) input.jump = false;
});

for (const btn of document.querySelectorAll('.touch-controls button')) {
  const key = btn.dataset.key;
  btn.addEventListener('touchstart', ev => {
    ev.preventDefault();
    input[key] = true;
  }, { passive: false });
  btn.addEventListener('touchend', ev => {
    ev.preventDefault();
    input[key] = false;
  }, { passive: false });
  btn.addEventListener('mousedown', () => { input[key] = true; });
  btn.addEventListener('mouseup', () => { input[key] = false; });
  btn.addEventListener('mouseleave', () => { input[key] = false; });
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

function makePlatforms() {
  const p = [];
  // Guaranteed safe start platform.
  p.push({
    x: 450 - 170 / 2,
    y: START_FOOT_Y - 14,
    w: 170,
    h: 14,
    safe: true,
    starter: true,
    tested: true,
    failed: false,
    type: 'normal',
    invisible: false
  });

  let y = START_FOOT_Y + 120;
  while (y < WORLD_TOP - 220) {
    const isMoving = rng() < 0.15;

    if (isMoving) {
      p.push({
        x: 450 - PLATFORM_W / 2,
        y,
        w: PLATFORM_W,
        h: PLATFORM_H,
        safe: true,
        tested: false,
        failed: false,
        collapseTimer: null,
        type: 'moving',
        vx: (rng() < 0.5 ? 1 : -1) * (90 + rng() * 80),
        invisible: false
      });
    } else {
      const slots = [230, 450, 670];
      const safeIdx = Math.floor(rng() * 3);

      slots.forEach((cx, idx) => {
        const jitter = (rng() - 0.5) * 56;
        p.push({
          x: cx + jitter - PLATFORM_W / 2,
          y,
          w: PLATFORM_W,
          h: PLATFORM_H,
          safe: idx === safeIdx,
          tested: false,
          failed: false,
          collapseTimer: null,
          type: 'normal',
          invisible: rng() < 0.2
        });
      });
    }

    y += LAYER_STEP + Math.floor(rng() * 18);
  }

  p.push({ x: 350, y: WORLD_TOP - 140, w: 200, h: 16, safe: true, goal: true, tested: true, failed: false, collapseTimer: null, type: 'normal', invisible: false });
  return p;
}

function resetGame() {
  const platforms = makePlatforms();
  const starter = platforms.find(pf => pf.starter);
  const spawnX = starter.x + starter.w / 2;
  const spawnY = starter.y + starter.h;
  game = {
    cameraY: 0,
    autoY: 0,
    t: 0,
    score: 0,
    bestHeight: 0,
    lives: MAX_LIVES,
    landedSafeCount: 0,
    checkpoint: { x: spawnX, y: spawnY },
    player: {
      x: spawnX,
      y: spawnY,
      vx: 0,
      vy: 0,
      grounded: true,
      coyote: 0,
      jumpBuffer: 0,
      facing: 1,
      anim: 'forward',
      animTime: 0,
      standingOn: null,
    },
    platforms,
    state: 'playing',
  };
  updateHud();
}

function update(dt) {
  if (!running || !game) return;
  if (game.state !== 'playing') return;

  game.t += dt;
  const pl = game.player;

  for (const pf of game.platforms) {
    if (pf.collapseTimer === null || pf.failed) continue;
    pf.collapseTimer -= dt;
    if (pf.collapseTimer <= 0) {
      pf.failed = true;
      pf.collapseTimer = 0;
    }
  }

  for (const pf of game.platforms) {
    if (pf.type === 'moving') {
      pf.x += pf.vx * dt;
      if (pf.x <= WALL_WIDTH) {
        pf.x = WALL_WIDTH;
        pf.vx *= -1;
      } else if (pf.x + pf.w >= canvas.width - WALL_WIDTH) {
        pf.x = canvas.width - WALL_WIDTH - pf.w;
        pf.vx *= -1;
      }
    }
  }

  const dir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  pl.vx = dir * MOVE_SPEED;
  if (dir !== 0) pl.facing = dir;

  if (pl.standingOn && pl.standingOn.type === 'moving') {
    pl.x += pl.standingOn.vx * dt;
  }

  pl.jumpBuffer = input.jump ? 0.12 : Math.max(0, pl.jumpBuffer - dt);
  pl.coyote = pl.grounded ? 0.12 : Math.max(0, pl.coyote - dt);

  if (pl.jumpBuffer > 0 && pl.coyote > 0) {
    pl.vy = JUMP_POWER;
    pl.grounded = false;
    pl.coyote = 0;
    pl.jumpBuffer = 0;
    pl.standingOn = null;
  }

  pl.vy -= GRAVITY * dt;
  const prevY = pl.y;
  pl.x += pl.vx * dt;
  pl.y += pl.vy * dt;

  pl.x = Math.max(WALL_WIDTH + 20, Math.min(canvas.width - WALL_WIDTH - 20, pl.x));

  pl.grounded = false;
  const footPrev = prevY;
  const footNow = pl.y;
  let landed = false;

  // Platform stickiness to avoid spawn-frame slips or tiny tunneling gaps.
  if (pl.vy <= 0) {
    let best = null;
    let bestDist = Infinity;
    for (const pf of game.platforms) {
      if (pf.failed) continue;
      const top = pf.y + pf.h;
      const inX = pl.x + PLAYER_W * 0.26 > pf.x && pl.x - PLAYER_W * 0.26 < pf.x + pf.w;
      const fromAbove = footPrev >= top - 1;
      const nearTop = footNow <= top + 8 && footNow >= top - 10;
      if (!inX || !fromAbove || !nearTop) continue;
      const dist = Math.abs(footNow - top);
      if (dist < bestDist) {
        best = pf;
        bestDist = dist;
      }
    }
    if (best) {
      best.tested = true;
      if (best.safe) {
        pl.y = best.y + best.h;
        pl.vy = 0;
        pl.grounded = true;
        landed = true;
        pl.standingOn = best;
        if (!best.goal) {
          game.checkpoint.x = best.x + best.w / 2;
          game.checkpoint.y = best.y + best.h;
        }
        if (!best.counted) {
          best.counted = true;
          game.landedSafeCount += 1;
          game.score += 120;
        }
      } else {
        if (best.collapseTimer === null) best.collapseTimer = BREAK_PLATFORM_DELAY;
        if (!best.failed) {
          pl.y = best.y + best.h;
          pl.vy = 0;
          pl.grounded = true;
          landed = true;
          pl.standingOn = best;
        }
      }
      if (best.goal && best.safe) {
        win();
      }
    }
  }

  if (!landed) {
    for (const pf of game.platforms) {
      if (pf.failed) continue;
      const inX = pl.x + PLAYER_W * 0.26 > pf.x && pl.x - PLAYER_W * 0.26 < pf.x + pf.w;
      const crosses = footPrev >= pf.y + pf.h && footNow <= pf.y + pf.h;
      if (pl.vy <= 0 && inX && crosses) {
        pf.tested = true;
        if (pf.safe) {
          pl.y = pf.y + pf.h;
          pl.vy = 0;
          pl.grounded = true;
          pl.standingOn = pf;
          if (!pf.goal) {
            game.checkpoint.x = pf.x + pf.w / 2;
            game.checkpoint.y = pf.y + pf.h;
          }
          if (!pf.counted) {
            pf.counted = true;
            game.landedSafeCount += 1;
            game.score += 120;
          }
        } else {
          if (pf.collapseTimer === null) pf.collapseTimer = BREAK_PLATFORM_DELAY;
          if (!pf.failed) {
            pl.y = pf.y + pf.h;
            pl.vy = 0;
            pl.grounded = true;
            pl.standingOn = pf;
          }
        }
        if (pf.goal && pf.safe) {
          win();
        }
        break;
      }
    }
  }

  if (!landed) pl.standingOn = null;

  game.autoY += AUTO_SCROLL * dt;
  const followY = pl.y - canvas.height * 0.34;
  game.cameraY = Math.max(game.cameraY, game.autoY, followY);

  if (pl.y < game.cameraY - 160) {
    loseLifeOrGameOver();
  }

  const meter = Math.max(0, Math.floor((pl.y - 64) / 10));
  game.bestHeight = Math.max(game.bestHeight, meter);
  game.score = Math.max(game.score, game.bestHeight * 10 + game.landedSafeCount * 120);
  updateHud();

  if (!pl.grounded) {
    pl.anim = 'jump';
  } else if (Math.abs(pl.vx) > 5) {
    pl.anim = pl.facing >= 0 ? 'forward' : 'backward';
  } else {
    pl.anim = pl.facing >= 0 ? 'forward' : 'backward';
  }

  pl.animTime += dt;
}

function lose() {
  running = false;
  game.state = 'lost';
  overlayTitle.textContent = '摔下去了';
  overlayText.textContent = '沒有踩到正確踏腳石。再試一次，找出安全路線。';
  startBtn.textContent = '重新挑戰';
  overlay.style.backgroundImage = "url('./BadEnd.jpg')";
  overlay.classList.remove('hidden');
  statusEl.textContent = '失敗';
  bgMusic.pause();
}

function loseLifeOrGameOver() {
  if (game.lives > 1) {
    game.lives -= 1;
    respawnAtCheckpoint();
    statusEl.textContent = `失誤，剩餘生命 ${game.lives}`;
    updateHud();
    return;
  }
  game.lives = 0;
  updateHud();
  lose();
}

function respawnAtCheckpoint() {
  const pl = game.player;
  pl.x = game.checkpoint.x;
  pl.y = game.checkpoint.y;
  pl.vx = 0;
  pl.vy = 0;
  pl.grounded = true;
  pl.coyote = 0.12;
  pl.jumpBuffer = 0;
  pl.anim = 'forward';
  pl.animTime = 0;
  pl.standingOn = null;
  game.cameraY = Math.max(0, pl.y - canvas.height * 0.34);
  game.autoY = Math.min(game.autoY, game.cameraY);
}

function updateHud() {
  altitudeEl.textContent = `高度 ${game ? game.bestHeight : 0}m`;
  scoreEl.textContent = `分數 ${game ? game.score : 0}`;
  livesEl.textContent = `生命 ${game ? game.lives : MAX_LIVES}`;
}

function win() {
  running = false;
  game.state = 'won';
  overlayTitle.textContent = '通關成功';
  overlayText.textContent = '小火龍抵達塔頂！';
  startBtn.textContent = '再玩一次';
  overlay.style.backgroundImage = "url('./HAPPYEND.jpg')";
  overlay.classList.remove('hidden');
  statusEl.textContent = '已登頂';
  bgMusic.pause();
}

function draw() {
  if (!game) return;

  const cam = game.cameraY;

  // === Full tiled wall background ===
  const wallImg = loaded.wall;
  if (wallImg && wallImg.naturalWidth) {
    // Tile the wall image across the entire canvas
    const imgW = wallImg.naturalWidth;
    const imgH = wallImg.naturalHeight;
    // Scale: fit image width to canvas width, tile vertically
    const scaleW = canvas.width;
    const scaleH = (imgH / imgW) * scaleW;
    const offsetY = cam % scaleH;
    for (let y = offsetY - scaleH; y < canvas.height + scaleH; y += scaleH) {
      ctx.drawImage(wallImg, 0, y, scaleW, scaleH);
    }
  } else {
    // Fallback gradient if image not loaded
    const grad = ctx.createLinearGradient(0, 0, 0, canvas.height);
    grad.addColorStop(0, '#1b4965');
    grad.addColorStop(0.4, '#275dad');
    grad.addColorStop(1, '#0b1b33');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  // Darken the playable center slightly for contrast with platforms
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.fillRect(WALL_WIDTH, 0, canvas.width - WALL_WIDTH * 2, canvas.height);

  // Darken wall zones (left & right) to mark impassable boundaries
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.fillRect(0, 0, WALL_WIDTH, canvas.height);
  ctx.fillRect(canvas.width - WALL_WIDTH, 0, WALL_WIDTH, canvas.height);

  // Wall edge glow lines
  ctx.strokeStyle = 'rgba(255,180,60,0.35)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(WALL_WIDTH, 0);
  ctx.lineTo(WALL_WIDTH, canvas.height);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(canvas.width - WALL_WIDTH, 0);
  ctx.lineTo(canvas.width - WALL_WIDTH, canvas.height);
  ctx.stroke();

  for (const pf of game.platforms) {
    const sy = canvas.height - (pf.y - cam);
    if (sy < -40 || sy > canvas.height + 60) continue;

    let drawAlpha = 1;
    if (pf.invisible && !pf.tested) {
      const cx = pf.x + pf.w / 2;
      const cy = sy - pf.h / 2;
      const playerCy = canvas.height - (game.player.y - cam) - PLAYER_H/2;
      const dist = Math.hypot(game.player.x - cx, playerCy - cy);
      if (dist > 250) {
        continue; // Fully invisible
      } else {
        drawAlpha = Math.max(0, 1 - (dist - 100) / 150);
      }
    }

    ctx.save();
    ctx.globalAlpha = drawAlpha;

    if (pf.goal) {
      ctx.fillStyle = '#ffe66d';
      ctx.fillRect(pf.x, sy - pf.h, pf.w, pf.h);
      ctx.fillStyle = '#fff3b0';
      ctx.fillRect(pf.x + 16, sy - pf.h - 28, pf.w - 32, 12);
      ctx.restore();
      continue;
    }

    if (loaded.peddle && loaded.peddle.naturalWidth) {
      let row = 0;
      let col = 0;

      if (pf.type === 'moving') {
        row = 2;
        col = Math.floor(game.t * 8) % 4;
      } else if (pf.invisible) {
        row = 3;
        col = Math.floor(game.t * 8) % 4;
        if (!pf.safe && pf.collapseTimer !== null) {
          row = 1;
          const t = Math.max(0, pf.collapseTimer / BREAK_PLATFORM_DELAY);
          col = Math.floor((1 - t) * 4);
          col = Math.min(3, Math.max(0, col));
        }
      } else if (!pf.safe) {
        row = 1;
        if (pf.collapseTimer !== null) {
          const t = Math.max(0, pf.collapseTimer / BREAK_PLATFORM_DELAY);
          col = Math.floor((1 - t) * 4);
          col = Math.min(3, Math.max(0, col));
        } else {
          col = 0;
        }
      } else {
        row = 0;
        col = 0; // First frame of first row for normal safe platforms
      }

      if (pf.failed && !pf.safe) {
        row = 1;
        col = 3; // Keep showing the broken frame if failed
        ctx.globalAlpha *= 0.3; // Fade out completely failed platform
      } else if (pf.failed) {
        ctx.globalAlpha *= 0.3;
      }

      const fw = loaded.peddle.naturalWidth / 4;
      const fh = loaded.peddle.naturalHeight / 4;
      const drawW = pf.w;
      const drawH = drawW * (fh / fw);
      
      const drawX = pf.x;
      const drawY = sy - pf.h / 2 - drawH / 2;

      ctx.drawImage(loaded.peddle, col * fw, row * fh, fw, fh, drawX, drawY, drawW, drawH);
    } else {
      if (pf.failed) {
        ctx.fillStyle = 'rgba(239,71,111,0.25)';
      } else if (!pf.safe && pf.collapseTimer !== null) {
        const t = Math.max(0, pf.collapseTimer / BREAK_PLATFORM_DELAY);
        const alpha = 0.35 + t * 0.45;
        ctx.fillStyle = `rgba(239,71,111,${alpha.toFixed(3)})`;
      } else if (pf.safe && pf.tested) {
        ctx.fillStyle = '#95d5b2';
      } else if (pf.safe) {
        ctx.fillStyle = '#9aa6b2';
      } else {
        ctx.fillStyle = '#7d8597';
      }

      roundRect(ctx, pf.x, sy - pf.h, pf.w, pf.h, 8, true, false);

      // small rune hint for safe platforms
      if (pf.safe && !pf.goal) {
        ctx.fillStyle = 'rgba(6,214,160,0.85)';
        ctx.beginPath();
        ctx.arc(pf.x + pf.w / 2, sy - pf.h - 8, 4, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();
  }

  drawDragon(game.player, cam);
}

function drawDragon(pl, cam) {
  const img = loaded[pl.anim];
  const info = animInfo[pl.anim];
  const fw = img.width / info.frames;
  const fh = img.height;
  const frame = Math.floor(pl.animTime * info.fps) % info.frames;

  const sx = frame * fw;
  const sy = 0;

  const x = pl.x - PLAYER_W / 2;
  const y = canvas.height - (pl.y - cam) - PLAYER_H;

  ctx.drawImage(img, sx, sy, fw, fh, x, y, PLAYER_W, PLAYER_H);
}

function roundRect(context, x, y, w, h, r, fill, stroke) {
  const rr = Math.min(r, w / 2, h / 2);
  context.beginPath();
  context.moveTo(x + rr, y);
  context.arcTo(x + w, y, x + w, y + h, rr);
  context.arcTo(x + w, y + h, x, y + h, rr);
  context.arcTo(x, y + h, x, y, rr);
  context.arcTo(x, y, x + w, y, rr);
  context.closePath();
  if (fill) context.fill();
  if (stroke) context.stroke();
}

let loaded;

Promise.all([assets.forward, assets.backward, assets.jump, assets.wall, assets.peddle]).then(([forward, backward, jump, wall, peddle]) => {
  loaded = { forward, backward, jump, wall, peddle };
  resetGame();
  let last = performance.now();

  const loop = now => {
    const dt = Math.min(0.033, (now - last) / 1000);
    last = now;
    update(dt);
    draw();
    requestAnimationFrame(loop);
  };

  requestAnimationFrame(loop);
}).catch(err => {
  overlayTitle.textContent = '資源載入失敗';
  overlayText.textContent = `找不到動畫素材: ${err?.message || err}`;
  startBtn.disabled = true;
  overlay.classList.remove('hidden');
});
