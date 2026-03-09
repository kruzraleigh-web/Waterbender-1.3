/*
  Waterbender Waves (vanilla JS + HTML5 canvas)
  =============================================
  This file is intentionally well-commented and beginner friendly.
  The game uses a simple side-scrolling world where the camera follows the player.
*/

const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");

// UI references
const healthFill = document.getElementById("healthFill");
const orbFill = document.getElementById("orbFill");
const waveInfo = document.getElementById("waveInfo");
const scoreInfo = document.getElementById("scoreInfo");
const abilityInfo = document.getElementById("abilityInfo");
const restartBtn = document.getElementById("restartBtn");
const levelUpPanel = document.getElementById("levelUpPanel");
const upgradeButtons = document.getElementById("upgradeButtons");
const gameOverPanel = document.getElementById("gameOverPanel");
const finalScore = document.getElementById("finalScore");
const restartFromGameOver = document.getElementById("restartFromGameOver");

// Core constants for physics and world size.
const GRAVITY = 0.65;
const GROUND_Y = 520;
const WORLD_WIDTH = 3600;

// Keyboard and mouse input state.
const keys = {};
const mouse = { x: 0, y: 0, down: false };

// Global game state is wrapped in one object for easier reset.
let state;

function createInitialState() {
  return {
    cameraX: 0,
    score: 0,
    wave: 1,
    level: 1,
    enemiesToSpawn: 3,
    waveActive: true,
    gameOver: false,
    particles: [],
    structures: [],
    projectiles: [],
    enemyProjectiles: [],
    abilities: {
      waterWaveUnlocked: true,
      iceShardUnlocked: true,
      blockReflectUnlocked: false,
      strongerWhip: false,
      strongerPunch: false,
      orbRegenBoost: false,
    },
    player: {
      x: 120,
      y: GROUND_Y - 96,
      w: 44,
      h: 96,
      vx: 0,
      vy: 0,
      speed: 5,
      jumpPower: 13,
      health: 100,
      maxHealth: 100,
      onGround: false,
      facing: 1,
      punchCooldown: 0,
      waveCooldown: 0,
      invuln: 0,
      animTick: 0,
    },
    orb: {
      // Orb hovers beside the player unless grabbed or launched.
      x: 190,
      y: GROUND_Y - 120,
      radius: 16,
      maxEnergy: 100,
      energy: 100,
      grabbed: false,
      inFlight: false,
      iceMode: false,
      vx: 0,
      vy: 0,
      regenRate: 0.26,
      dragPath: [],
      lastDragDir: { x: 1, y: 0 },
      hitCooldown: 0,
    },
    enemies: [],
  };
}

function resetGame() {
  state = createInitialState();
  levelUpPanel.classList.add("hidden");
  gameOverPanel.classList.add("hidden");
  spawnWave(state.wave);
}

function spawnWave(waveNumber) {
  // Enemies are intentionally low in count but varied in behavior.
  state.enemies = [];
  state.enemyProjectiles = [];
  state.waveActive = true;
  state.enemiesToSpawn = Math.min(3 + waveNumber, 8);

  for (let i = 0; i < state.enemiesToSpawn; i++) {
    const typePool = ["patrol", "jumper", "evasive", "projectile"];
    const type = typePool[i % Math.min(typePool.length, 2 + Math.floor(waveNumber / 2))];
    const sizeScale = 0.85 + Math.random() * 0.8;
    state.enemies.push({
      type,
      x: 700 + i * 240 + Math.random() * 100 + waveNumber * 70,
      y: GROUND_Y - 82 * sizeScale,
      w: 36 * sizeScale,
      h: 82 * sizeScale,
      vx: 0,
      vy: 0,
      hp: 30 + waveNumber * 8,
      maxHp: 30 + waveNumber * 8,
      speed: 1.2 + Math.random() * 1.6 + waveNumber * 0.08,
      dir: Math.random() > 0.5 ? 1 : -1,
      frozen: 0,
      jumpTimer: 70 + Math.random() * 90,
      attackTimer: 120,
      evadeTimer: 0,
      patrolCenter: 650 + i * 220,
      animTick: 0,
    });
  }

  // Structures refresh each wave to change tactics.
  state.structures = [];
  const count = 2 + Math.floor(waveNumber / 2);
  for (let i = 0; i < count; i++) {
    const w = 80 + Math.random() * 90;
    const h = 70 + Math.random() * 120;
    state.structures.push({
      x: 530 + i * 370 + Math.random() * 80,
      y: GROUND_Y - h,
      w,
      h,
    });
  }
}

function levelUpChoices() {
  return [
    { label: "+15 Max Health", apply: () => { state.player.maxHealth += 15; state.player.health += 15; } },
    { label: "Faster Orb Regen", apply: () => { state.orb.regenRate += 0.16; state.abilities.orbRegenBoost = true; } },
    { label: "Stronger Water Whip", apply: () => { state.abilities.strongerWhip = true; } },
    { label: "Stronger Punch/Kick", apply: () => { state.abilities.strongerPunch = true; } },
    { label: "Unlock Reflection Guard", apply: () => { state.abilities.blockReflectUnlocked = true; } },
  ];
}

function showLevelUpPanel() {
  state.waveActive = false;
  levelUpPanel.classList.remove("hidden");
  upgradeButtons.innerHTML = "";

  const choices = levelUpChoices().sort(() => Math.random() - 0.5).slice(0, 3);
  choices.forEach((choice) => {
    const button = document.createElement("button");
    button.textContent = choice.label;
    button.addEventListener("click", () => {
      choice.apply();
      state.level += 1;
      state.wave += 1;
      levelUpPanel.classList.add("hidden");
      spawnWave(state.wave);
    });
    upgradeButtons.appendChild(button);
  });
}

function aabb(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

function orbHitEnemy(enemy, damage, freeze = false) {
  enemy.hp -= damage;
  enemy.vx += state.orb.lastDragDir.x * 3;
  if (freeze) enemy.frozen = 120;
  if (enemy.hp <= 0) {
    state.score += 70;
    for (let i = 0; i < 16; i++) {
      spawnParticle(enemy.x + enemy.w / 2, enemy.y + enemy.h / 2, freeze ? "ice" : "water");
    }
  }
}

function spawnParticle(x, y, type = "water") {
  state.particles.push({
    x,
    y,
    vx: (Math.random() - 0.5) * 4,
    vy: (Math.random() - 0.5) * 4 - 1,
    life: 30 + Math.random() * 25,
    type,
  });
}

function handleInput() {
  const p = state.player;
  p.vx = 0;

  if (keys["a"]) { p.vx = -p.speed; p.facing = -1; }
  if (keys["d"]) { p.vx = p.speed; p.facing = 1; }

  // Support W or Space for jump.
  if ((keys["w"] || (keys[" "] && !state.orb.grabbed)) && p.onGround) {
    p.vy = -p.jumpPower;
    p.onGround = false;
  }

  // Basic water wave ability (short-range push animation).
  if (keys["q"] && p.waveCooldown <= 0 && state.abilities.waterWaveUnlocked) {
    p.waveCooldown = 45;
    const range = 150;
    for (const e of state.enemies) {
      const dx = (e.x + e.w / 2) - (p.x + p.w / 2);
      const dy = Math.abs((e.y + e.h / 2) - (p.y + p.h / 2));
      if (Math.abs(dx) < range && dy < 90) {
        e.vx += Math.sign(dx) * 5;
        e.hp -= 8;
        for (let i = 0; i < 8; i++) spawnParticle(e.x + e.w / 2, e.y + e.h / 2, "water");
      }
    }
  }

  // Punch and kick when orb is not being dragged.
  if (mouse.down && !state.orb.grabbed && p.punchCooldown <= 0) {
    const meleeRange = 58;
    p.punchCooldown = 20;
    for (const e of state.enemies) {
      const reachX = p.facing === 1 ? p.x + p.w : p.x - meleeRange;
      const hitBox = { x: reachX, y: p.y + 20, w: meleeRange, h: 40 };
      if (aabb(hitBox, e)) {
        e.hp -= state.abilities.strongerPunch ? 14 : 9;
        e.vx += p.facing * 3;
      }
    }
  }
}

function updatePlayer() {
  const p = state.player;

  p.vy += GRAVITY;
  p.x += p.vx;
  p.y += p.vy;
  p.animTick += Math.abs(p.vx) * 0.25 + 0.2;

  p.x = Math.max(0, Math.min(WORLD_WIDTH - p.w, p.x));

  // Ground collision.
  if (p.y + p.h >= GROUND_Y) {
    p.y = GROUND_Y - p.h;
    p.vy = 0;
    p.onGround = true;
  }

  // Structure collision for platforming.
  for (const s of state.structures) {
    if (aabb(p, s)) {
      if (p.vy > 0 && p.y + p.h - p.vy <= s.y + 10) {
        p.y = s.y - p.h;
        p.vy = 0;
        p.onGround = true;
      } else if (p.vx > 0) {
        p.x = s.x - p.w;
      } else if (p.vx < 0) {
        p.x = s.x + s.w;
      }
    }
  }

  p.punchCooldown -= 1;
  p.waveCooldown -= 1;
  p.invuln -= 1;
}

function updateOrb() {
  const orb = state.orb;
  const p = state.player;

  orb.hitCooldown -= 1;

  // Orb regens when not in flight.
  if (!orb.inFlight) {
    orb.energy = Math.min(orb.maxEnergy, orb.energy + orb.regenRate);
  }

  if (orb.grabbed) {
    // Drag path enables whip damage while dragging.
    const worldMouseX = mouse.x + state.cameraX;
    const worldMouseY = mouse.y;
    orb.x += (worldMouseX - orb.x) * 0.28;
    orb.y += (worldMouseY - orb.y) * 0.28;
    orb.dragPath.push({ x: orb.x, y: orb.y });
    if (orb.dragPath.length > 14) orb.dragPath.shift();

    const dx = worldMouseX - (p.x + p.w / 2);
    const dy = worldMouseY - (p.y + p.h / 2);
    const len = Math.hypot(dx, dy) || 1;
    orb.lastDragDir = { x: dx / len, y: dy / len };

    // Water Whip: actively deal damage while dragging across enemies.
    if (orb.energy > 1 && orb.hitCooldown <= 0) {
      for (const e of state.enemies) {
        const dist = Math.hypot((e.x + e.w / 2) - orb.x, (e.y + e.h / 2) - orb.y);
        if (dist < 52) {
          orbHitEnemy(e, state.abilities.strongerWhip ? 2.8 : 1.8, keys["Shift"]);
          orb.energy -= 2;
          orb.hitCooldown = 4;
          for (let i = 0; i < 5; i++) spawnParticle(orb.x, orb.y, keys["Shift"] ? "ice" : "water");
          break;
        }
      }
    }

    // Shift toggles ice conversion while dragging.
    orb.iceMode = keys["Shift"];
  } else if (orb.inFlight) {
    orb.x += orb.vx;
    orb.y += orb.vy;
    orb.vy += 0.1;

    // Interact with structures: block or redirect.
    for (const s of state.structures) {
      const hit = orb.x > s.x && orb.x < s.x + s.w && orb.y > s.y && orb.y < s.y + s.h;
      if (hit) {
        orb.vx *= -0.65;
        orb.vy *= 0.7;
      }
    }

    for (const e of state.enemies) {
      const dist = Math.hypot((e.x + e.w / 2) - orb.x, (e.y + e.h / 2) - orb.y);
      if (dist < 34) {
        orbHitEnemy(e, orb.iceMode ? 20 : 16, orb.iceMode);
        orb.vx *= 0.35;
        orb.vy *= -0.25;
      }
    }

    // Spawn trailing particles for visual style.
    if (Math.random() < 0.7) spawnParticle(orb.x, orb.y, orb.iceMode ? "ice" : "water");

    if (orb.y > canvas.height + 120 || orb.x < 0 || orb.x > WORLD_WIDTH) {
      orb.inFlight = false;
    }
  } else {
    // Idle hover (follows player side-to-side, not bobbing up/down too much).
    const targetX = p.x + p.facing * 48;
    const targetY = p.y + 36;
    orb.x += (targetX - orb.x) * 0.14;
    orb.y += (targetY - orb.y) * 0.14;
    orb.dragPath.length = 0;
  }

  // Automatic return when launched orb slows down.
  if (orb.inFlight && Math.abs(orb.vx) + Math.abs(orb.vy) < 0.5) {
    orb.inFlight = false;
  }
}

function updateEnemies() {
  const p = state.player;

  for (const e of state.enemies) {
    e.animTick += 0.16;

    if (e.frozen > 0) {
      e.frozen -= 1;
      continue;
    }

    const dx = p.x - e.x;

    // Different behavior styles.
    if (e.type === "patrol") {
      // Patrol around center, then chase if player gets close.
      if (Math.abs(dx) < 220) {
        e.vx = Math.sign(dx) * e.speed;
      } else {
        const edgeL = e.patrolCenter - 90;
        const edgeR = e.patrolCenter + 90;
        if (e.x < edgeL) e.dir = 1;
        if (e.x > edgeR) e.dir = -1;
        e.vx = e.dir * e.speed * 0.8;
      }
    } else if (e.type === "jumper") {
      e.vx = Math.sign(dx) * e.speed;
      e.jumpTimer -= 1;
      if (e.jumpTimer <= 0 && e.y + e.h >= GROUND_Y - 0.5) {
        e.vy = -10 - Math.random() * 3;
        e.jumpTimer = 80 + Math.random() * 60;
      }
    } else if (e.type === "evasive") {
      // Evasive enemies sidestep when orb is close.
      const orbDx = state.orb.x - e.x;
      const orbDy = state.orb.y - e.y;
      if (Math.hypot(orbDx, orbDy) < 130) {
        e.vx = -Math.sign(orbDx) * (e.speed + 1.4);
      } else {
        e.vx = Math.sign(dx) * e.speed * 0.8;
      }
    } else if (e.type === "projectile") {
      // Projectile type keeps distance and throws shots.
      const preferredDist = 210;
      if (Math.abs(dx) < preferredDist - 40) e.vx = -Math.sign(dx) * e.speed;
      else if (Math.abs(dx) > preferredDist + 30) e.vx = Math.sign(dx) * e.speed;
      else e.vx = 0;

      e.attackTimer -= 1;
      if (e.attackTimer <= 0) {
        e.attackTimer = 110;
        const dirX = Math.sign((p.x + p.w / 2) - (e.x + e.w / 2));
        state.enemyProjectiles.push({ x: e.x + e.w / 2, y: e.y + 20, vx: dirX * 5, vy: -1, r: 7 });
      }
    }

    e.vy += GRAVITY;
    e.x += e.vx;
    e.y += e.vy;

    // Ground and structure collision.
    if (e.y + e.h >= GROUND_Y) {
      e.y = GROUND_Y - e.h;
      e.vy = 0;
    }

    for (const s of state.structures) {
      if (aabb(e, s)) {
        if (e.vy > 0 && e.y + e.h - e.vy <= s.y + 6) {
          e.y = s.y - e.h;
          e.vy = 0;
        } else {
          e.x -= e.vx * 1.4;
          e.vx *= -0.6;
        }
      }
    }

    e.x = Math.max(20, Math.min(WORLD_WIDTH - e.w - 20, e.x));

    // Damage player on contact.
    if (aabb(p, e) && p.invuln <= 0) {
      p.health -= 7;
      p.invuln = 40;
      p.vx -= Math.sign(dx) * 4;
    }
  }

  state.enemies = state.enemies.filter((e) => e.hp > 0);

  if (state.waveActive && state.enemies.length === 0) {
    showLevelUpPanel();
  }
}

function updateEnemyProjectiles() {
  const p = state.player;
  for (const pr of state.enemyProjectiles) {
    pr.x += pr.vx;
    pr.y += pr.vy;
    pr.vy += 0.08;

    // Structures can block projectiles.
    for (const s of state.structures) {
      const hit = pr.x > s.x && pr.x < s.x + s.w && pr.y > s.y && pr.y < s.y + s.h;
      if (hit) pr.dead = true;
    }

    // Optional reflect guard: hold right mouse while dragging as watery shield.
    if (state.abilities.blockReflectUnlocked && mouse.down && state.orb.grabbed) {
      const d = Math.hypot(pr.x - state.orb.x, pr.y - state.orb.y);
      if (d < 38) {
        pr.vx *= -1.15;
        pr.vy *= -0.3;
      }
    }

    if (pr.x > p.x && pr.x < p.x + p.w && pr.y > p.y && pr.y < p.y + p.h && p.invuln <= 0) {
      p.health -= 10;
      p.invuln = 40;
      pr.dead = true;
    }

    if (pr.x < 0 || pr.x > WORLD_WIDTH || pr.y > canvas.height + 80) pr.dead = true;
  }

  state.enemyProjectiles = state.enemyProjectiles.filter((p2) => !p2.dead);
}

function updateParticles() {
  for (const p of state.particles) {
    p.x += p.vx;
    p.y += p.vy;
    p.vy += 0.06;
    p.life -= 1;
  }
  state.particles = state.particles.filter((p) => p.life > 0);
}

function updateCamera() {
  const target = state.player.x - canvas.width * 0.35;
  state.cameraX += (target - state.cameraX) * 0.09;
  state.cameraX = Math.max(0, Math.min(WORLD_WIDTH - canvas.width, state.cameraX));
}

function updateUI() {
  healthFill.style.width = `${(state.player.health / state.player.maxHealth) * 100}%`;
  orbFill.style.width = `${(state.orb.energy / state.orb.maxEnergy) * 100}%`;
  waveInfo.textContent = `Wave ${state.wave} · Level ${state.level}`;
  scoreInfo.textContent = `Score: ${Math.floor(state.score)}`;
  abilityInfo.textContent = `Ability: ${state.orb.iceMode ? "Ice Shard" : "Water Whip"} ${state.abilities.blockReflectUnlocked ? "· Reflect Guard" : ""}`;
}

function drawBackground() {
  // Layered parallax bands to sell side-scrolling movement.
  const cx = state.cameraX;
  ctx.fillStyle = "#0b1f35";
  ctx.fillRect(0, GROUND_Y, canvas.width, canvas.height - GROUND_Y);

  for (let i = 0; i < 8; i++) {
    const x = ((i * 280 - cx * 0.2) % (canvas.width + 300)) - 150;
    ctx.fillStyle = "rgba(81, 167, 215, 0.12)";
    ctx.fillRect(x, 260 + (i % 3) * 18, 210, 120);
  }
}

function drawPlayer() {
  const p = state.player;
  const x = p.x - state.cameraX;

  // Flash when invulnerable.
  if (p.invuln > 0 && Math.floor(p.invuln / 4) % 2 === 0) return;

  // Humanoid body.
  ctx.fillStyle = "#4ad0ff";
  ctx.fillRect(x + 11, p.y + 18, 22, 44); // torso
  ctx.beginPath();
  ctx.arc(x + 22, p.y + 10, 10, 0, Math.PI * 2);
  ctx.fill();

  // Simple animated legs and arms.
  const step = Math.sin(p.animTick) * 7;
  ctx.strokeStyle = "#99ecff";
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(x + 14, p.y + 62);
  ctx.lineTo(x + 12 + step, p.y + 92);
  ctx.moveTo(x + 30, p.y + 62);
  ctx.lineTo(x + 31 - step, p.y + 92);
  ctx.moveTo(x + 11, p.y + 30);
  ctx.lineTo(x + 2 + p.facing * 4, p.y + 50);
  ctx.moveTo(x + 34, p.y + 30);
  ctx.lineTo(x + 42 + p.facing * 4, p.y + 50);
  ctx.stroke();
}

function drawOrb() {
  const orb = state.orb;

  // Draw whip trail as a smooth path.
  if (orb.dragPath.length > 1) {
    ctx.strokeStyle = orb.iceMode ? "rgba(190,245,255,0.8)" : "rgba(80,200,255,0.8)";
    ctx.lineWidth = 8;
    ctx.beginPath();
    orb.dragPath.forEach((pt, i) => {
      const px = pt.x - state.cameraX;
      if (i === 0) ctx.moveTo(px, pt.y);
      else ctx.lineTo(px, pt.y);
    });
    ctx.stroke();
  }

  const x = orb.x - state.cameraX;
  const pulse = 2 + Math.sin(Date.now() * 0.01) * 2;
  ctx.beginPath();
  ctx.arc(x, orb.y, orb.radius + pulse, 0, Math.PI * 2);
  ctx.fillStyle = orb.iceMode ? "rgba(190,250,255,0.35)" : "rgba(54,182,255,0.35)";
  ctx.fill();
  ctx.beginPath();
  ctx.arc(x, orb.y, orb.radius, 0, Math.PI * 2);
  ctx.fillStyle = orb.iceMode ? "#c0f4ff" : "#4cc5ff";
  ctx.fill();
}

function drawEnemies() {
  for (const e of state.enemies) {
    const x = e.x - state.cameraX;

    ctx.fillStyle = e.frozen > 0 ? "#8adfff" : "#ff6767";
    ctx.fillRect(x + e.w * 0.25, e.y + 16, e.w * 0.5, e.h * 0.52);
    ctx.beginPath();
    ctx.arc(x + e.w * 0.5, e.y + 8, e.w * 0.22, 0, Math.PI * 2);
    ctx.fill();

    const stride = Math.sin(e.animTick * 6) * 4;
    ctx.strokeStyle = e.frozen > 0 ? "#d9f7ff" : "#ffc5c5";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x + e.w * 0.35, e.y + e.h * 0.68);
    ctx.lineTo(x + e.w * 0.35 + stride, e.y + e.h * 0.95);
    ctx.moveTo(x + e.w * 0.65, e.y + e.h * 0.68);
    ctx.lineTo(x + e.w * 0.65 - stride, e.y + e.h * 0.95);
    ctx.stroke();

    // Health bar above each enemy.
    ctx.fillStyle = "rgba(255,255,255,0.2)";
    ctx.fillRect(x, e.y - 10, e.w, 5);
    ctx.fillStyle = "#77e6ff";
    ctx.fillRect(x, e.y - 10, e.w * (e.hp / e.maxHp), 5);
  }
}

function drawStructures() {
  for (const s of state.structures) {
    const x = s.x - state.cameraX;
    ctx.fillStyle = "#45637f";
    ctx.fillRect(x, s.y, s.w, s.h);
    ctx.strokeStyle = "rgba(167, 212, 245, 0.3)";
    ctx.strokeRect(x, s.y, s.w, s.h);
  }
}

function drawProjectiles() {
  for (const p of state.enemyProjectiles) {
    ctx.beginPath();
    ctx.arc(p.x - state.cameraX, p.y, p.r, 0, Math.PI * 2);
    ctx.fillStyle = "#ffb5b5";
    ctx.fill();
  }
}

function drawParticles() {
  for (const p of state.particles) {
    const alpha = p.life / 55;
    ctx.fillStyle = p.type === "ice" ? `rgba(200,245,255,${alpha})` : `rgba(75,200,255,${alpha})`;
    ctx.fillRect(p.x - state.cameraX, p.y, 4, 4);
  }
}

function render() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  drawBackground();
  drawStructures();
  drawPlayer();
  drawEnemies();
  drawProjectiles();
  drawOrb();
  drawParticles();

  // Quick prompts for beginner discoverability.
  ctx.fillStyle = "rgba(220,245,255,0.8)";
  ctx.font = "16px Segoe UI";
  ctx.fillText("Drag the orb to whip enemies. Release to launch. Hold Shift while dragging for ice.", 20, 26);
  ctx.fillText("Press Q for Water Wave. Use structures for cover and redirection.", 20, 46);
}

function gameLoop() {
  if (!state.gameOver && state.waveActive) {
    handleInput();
    updatePlayer();
    updateOrb();
    updateEnemies();
    updateEnemyProjectiles();
    updateParticles();
    updateCamera();

    if (state.player.health <= 0) {
      state.gameOver = true;
      gameOverPanel.classList.remove("hidden");
      finalScore.textContent = `Score: ${Math.floor(state.score)}`;
    }
  }

  updateUI();
  render();
  requestAnimationFrame(gameLoop);
}

function isMouseOnOrb(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  const x = clientX - rect.left;
  const y = clientY - rect.top;
  const worldX = x + state.cameraX;
  return Math.hypot(worldX - state.orb.x, y - state.orb.y) <= state.orb.radius + 10;
}

// Input listeners
window.addEventListener("keydown", (e) => {
  keys[e.key] = true;
});

window.addEventListener("keyup", (e) => {
  keys[e.key] = false;
});

canvas.addEventListener("mousemove", (e) => {
  const rect = canvas.getBoundingClientRect();
  mouse.x = e.clientX - rect.left;
  mouse.y = e.clientY - rect.top;
});

canvas.addEventListener("mousedown", (e) => {
  mouse.down = true;
  if (!state.orb.inFlight && isMouseOnOrb(e.clientX, e.clientY) && state.orb.energy > 5) {
    state.orb.grabbed = true;
  }
});

canvas.addEventListener("mouseup", () => {
  mouse.down = false;

  // Release launches the water in last dragged direction.
  if (state.orb.grabbed) {
    const orb = state.orb;
    orb.grabbed = false;
    orb.inFlight = true;
    const launchSpeed = 12;
    orb.vx = orb.lastDragDir.x * launchSpeed;
    orb.vy = orb.lastDragDir.y * launchSpeed;
    orb.energy = Math.max(0, orb.energy - 18);
  }
});

restartBtn.addEventListener("click", resetGame);
restartFromGameOver.addEventListener("click", resetGame);

resetGame();
gameLoop();
