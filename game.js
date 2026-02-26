const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');
const gameContainer = document.getElementById('game-container');

// UI Elements
const uiLayer = document.getElementById('ui-layer');
const titleScreen = document.getElementById('title-screen');
const gameoverScreen = document.getElementById('gameover-screen');
const currentScoreEl = document.getElementById('current-score');
const timeLeftEl = document.getElementById('time-left');
const highScoreHUD = document.getElementById('high-score');
const finalScoreEl = document.getElementById('final-score');

// Leaderboard elements
const leaderboardList = document.getElementById('leaderboard-list');
const hsEntryForm = document.getElementById('highscore-entry');
const hsNameInput = document.getElementById('hs-name');
const hsMsgInput = document.getElementById('hs-message');
const hsSubmitBtn = document.getElementById('hs-submit');
const restartPrompt = document.getElementById('restart-prompt');

// Game Constants
const GRID_SIZE = 20;
const TILE_COUNT_X = canvas.width / GRID_SIZE;
const TILE_COUNT_Y = canvas.height / GRID_SIZE;
const INITIAL_SPEED = 120; // ms per tick
const SPEED_INC = 2; // ms decrease per apple
const START_TIME = 60; // seconds

// Colors (matching CSS variables roughly for canvas drawing)
const COLOR_BG = '#050505';
const COLOR_SNAKE = '#00f3ff';
const COLOR_APPLE = '#39ff14';

// Game State
let snake = [];
let velocity = { x: 0, y: 0 };
let lastInput = { x: 0, y: 0 };
let apples = []; // Array to hold multiple apples
let deadBodyParts = []; // To hold the scattered body parts
let score = 0;
let highScore = localStorage.getItem('websnake_highscore') || 0;
let speed = INITIAL_SPEED;
let timeLeft = START_TIME;
let baseAppleCount = 5;

let lastTime = 0;
let accumulator = 0;
let timerAccumulator = 0;
let gameLoopId = null;
let currentGameState = 'TITLE'; // TITLE, PLAYING, GAMEOVER, SUBMITTING
let topScores = []; // Store fetched top 10

// Seeded RNG for deterministic apple placements
let gameSeed = 12345; // Fixed seed for online battle equality

function seededRandom() {
    let t = gameSeed += 0x6D2B79F5;
    t = Math.imul(t ^ t >>> 15, t | 1);
    t ^= t + Math.imul(t ^ t >>> 7, t | 61);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
}

let particles = []; // Particle engine

// Setup Init
fetchScores();
highScoreHUD.innerText = highScore;

// Event Listeners for Input
window.addEventListener('keydown', (e) => {
    // Only init audio context strictly on user interaction once per game boot
    if (synth.ctx.state === 'suspended') synth.init();

    if (currentGameState === 'TITLE') {
        if (e.code === 'Space') {
            startGame();
        }
        return;
    }

    if (currentGameState === 'GAMEOVER') {
        if (e.code === 'Space') {
            returnToTitle();
        }
        return;
    }

    if (currentGameState === 'SUBMITTING') {
        if (e.code === 'Escape') {
            returnToTitle();
        }
        return; // Don't process game inputs while typing
    }

    // Gameplay Controls
    switch (e.key) {
        case 'ArrowUp':
        case 'w':
        case 'W':
            if (lastInput.y !== 1) velocity = { x: 0, y: -1 };
            break;
        case 'ArrowDown':
        case 's':
        case 'S':
            if (lastInput.y !== -1) velocity = { x: 0, y: 1 };
            break;
        case 'ArrowLeft':
        case 'a':
        case 'A':
            if (lastInput.x !== 1) velocity = { x: -1, y: 0 };
            break;
        case 'ArrowRight':
        case 'd':
        case 'D':
            if (lastInput.x !== -1) velocity = { x: 1, y: 0 };
            break;
    }
});

function startGame() {
    synth.init();
    uiLayer.classList.remove('active');
    titleScreen.classList.remove('active');

    // Reset State
    gameSeed = 12345; // Reset the seed every new game

    // Start with length 6
    snake = [
        { x: 10, y: 10 },
        { x: 9, y: 10 },
        { x: 8, y: 10 },
        { x: 7, y: 10 },
        { x: 6, y: 10 },
        { x: 5, y: 10 }
    ];
    velocity = { x: 1, y: 0 };
    lastInput = { x: 1, y: 0 };
    score = 0;
    speed = INITIAL_SPEED;
    timeLeft = START_TIME;
    baseAppleCount = 5;

    currentScoreEl.innerText = score;
    timeLeftEl.innerText = timeLeft;
    timeLeftEl.classList.remove('time-warning');

    gameContainer.classList.remove('shake', 'shake-heavy');
    uiLayer.classList.remove('active');

    particles = [];
    deadBodyParts = [];

    placeApples();
    currentGameState = 'PLAYING';

    synth.startBGM();

    lastTime = performance.now();
    accumulator = 0;
    if (gameLoopId) cancelAnimationFrame(gameLoopId);
    gameLoopId = requestAnimationFrame(gameLoop);
}

function gameOver() {
    currentGameState = 'GAMEOVER';

    synth.stopBGM();
    synth.playGameOverSound();

    // Massive explosion at the head
    spawnParticles(snake[0].x, snake[0].y, '#ffffff', 50);

    // Convert snake body directly into physics objects that scatter outward
    deadBodyParts = snake.map((segment, index) => {
        // Calculate outward direction relative to the center of the snake
        let angle = Math.random() * Math.PI * 2;
        let force = (Math.random() * 8) + 2; // Speed of scattering
        return {
            x: segment.x * GRID_SIZE,
            y: segment.y * GRID_SIZE,
            vx: Math.cos(angle) * force,
            vy: Math.sin(angle) * force,
            rotation: 0,
            vRot: (Math.random() - 0.5) * 0.5,
            color: index === 0 ? '#ffffff' : COLOR_SNAKE
        };
    });

    // Hide actual snake and clear apples
    snake = [];
    apples = [];

    gameContainer.classList.remove('shake');
    void gameContainer.offsetWidth; // trigger reflow
    gameContainer.classList.add('shake-heavy');

    // Update High Score
    if (score > highScore) {
        highScore = score;
        localStorage.setItem('websnake_highscore', highScore);
        highScoreHUD.innerText = highScore;
    }

    // Check if score makes it to top 10
    let isTop10 = topScores.length < 10 || score > (topScores[topScores.length - 1]?.score || 0);

    // Show Game Over UI after a 1-second dramatic pause
    setTimeout(() => {
        finalScoreEl.innerText = score;
        gameoverScreen.classList.add('active');
        uiLayer.classList.add('active');

        if (isTop10 && score > 0) {
            currentGameState = 'SUBMITTING';
            hsEntryForm.classList.remove('hidden');
            restartPrompt.classList.add('hidden');
            hsNameInput.value = '';
            hsMsgInput.value = '';
            hsNameInput.focus();
        } else {
            hsEntryForm.classList.add('hidden');
            restartPrompt.classList.remove('hidden');
        }
    }, 1200);
}

function returnToTitle() {
    uiLayer.classList.remove('active');
    gameoverScreen.classList.remove('active');
    titleScreen.classList.add('active');
    uiLayer.classList.add('active');
    currentGameState = 'TITLE';
}

hsSubmitBtn.addEventListener('click', () => {
    if (currentGameState !== 'SUBMITTING') return;

    const name = hsNameInput.value || 'ANON';
    const message = hsMsgInput.value || '';

    hsSubmitBtn.innerText = 'SENDING...';
    hsSubmitBtn.disabled = true;

    submitScore(name, score, message).then(() => {
        hsSubmitBtn.innerText = 'SUBMIT TO NETWORK';
        hsSubmitBtn.disabled = false;
        returnToTitle();
    });
});

async function fetchScores() {
    try {
        const res = await fetch('/api/scores');
        topScores = await res.json();
        renderLeaderboard();
        if (topScores.length > 0) {
            highScore = topScores[0].score;
            highScoreHUD.innerText = highScore;
        }
    } catch (e) {
        console.error("Failed to fetch scores", e);
    }
}

async function submitScore(name, score, message) {
    try {
        const res = await fetch('/api/scores', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name, score, message })
        });
        topScores = await res.json();
        renderLeaderboard();
        if (topScores.length > 0) {
            highScore = topScores[0].score;
            highScoreHUD.innerText = highScore;
        }
    } catch (e) {
        console.error("Failed to submit score", e);
    }
}

function renderLeaderboard() {
    leaderboardList.innerHTML = '';
    topScores.forEach((s, idx) => {
        const li = document.createElement('li');
        li.className = 'lb-row ' + (idx === 0 ? 'highlight' : '');
        li.innerHTML = `<span>#${idx + 1}</span><span>${s.name}</span><span>${s.score}</span><span>${s.message}</span>`;
        leaderboardList.appendChild(li);
    });
}

function placeApples() {
    // Current target apple count = Base (5) + (score/10)
    let targetAppleCount = baseAppleCount + Math.floor(score / 10);

    // Add additional apples until we reach the target count
    while (apples.length < targetAppleCount) {
        let valid = false;
        let newApple = { x: 0, y: 0 };
        while (!valid) {
            newApple.x = Math.floor(seededRandom() * TILE_COUNT_X);
            newApple.y = Math.floor(seededRandom() * TILE_COUNT_Y);
            valid = true;
            // Check against snake
            for (let segment of snake) {
                if (segment.x === newApple.x && segment.y === newApple.y) {
                    valid = false;
                    break;
                }
            }
            // Check against existing apples
            for (let a of apples) {
                if (a.x === newApple.x && a.y === newApple.y) {
                    valid = false;
                    break;
                }
            }
        }
        apples.push(newApple);
    }
}

function triggerScreenShake() {
    gameContainer.classList.remove('shake');
    void gameContainer.offsetWidth; // trigger reflow
    gameContainer.classList.add('shake');
}

function spawnParticles(x, y, color, amount = 15) {
    for (let i = 0; i < amount; i++) {
        particles.push({
            x: x * GRID_SIZE + GRID_SIZE / 2,
            y: y * GRID_SIZE + GRID_SIZE / 2,
            vx: (Math.random() - 0.5) * 15, // Faster explosion
            vy: (Math.random() - 0.5) * 15,
            life: 1.0,
            decay: 0.02 + Math.random() * 0.03, // Variable decay rate
            color: color
        });
    }
}

function updateParticles() {
    for (let pos = particles.length - 1; pos >= 0; pos--) {
        let p = particles[pos];
        p.x += p.vx;
        p.y += p.vy;
        p.life -= p.decay;
        if (p.life <= 0) {
            particles.splice(pos, 1);
        }
    }
}

function drawParticles() {
    particles.forEach(p => {
        ctx.globalAlpha = p.life;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 3 * p.life, 0, Math.PI * 2);
        ctx.fill();

        // Neon glow
        ctx.shadowBlur = 10;
        ctx.shadowColor = p.color;
        ctx.fill();
        ctx.shadowBlur = 0; // reset
    });
    ctx.globalAlpha = 1.0;
}

// Fixed timestep logic update
function updateLogic() {
    lastInput = { x: velocity.x, y: velocity.y };

    let newHead = {
        x: snake[0].x + velocity.x,
        y: snake[0].y + velocity.y
    };

    // Wall Wrap around
    if (newHead.x < 0) newHead.x = TILE_COUNT_X - 1;
    if (newHead.x >= TILE_COUNT_X) newHead.x = 0;
    if (newHead.y < 0) newHead.y = TILE_COUNT_Y - 1;
    if (newHead.y >= TILE_COUNT_Y) newHead.y = 0;

    // Self collision
    for (let i = 0; i < snake.length; i++) {
        if (snake[i].x === newHead.x && snake[i].y === newHead.y) {
            gameOver();
            return;
        }
    }

    snake.unshift(newHead);

    // Apple pickup
    let ateApple = false;
    for (let i = 0; i < apples.length; i++) {
        if (newHead.x === apples[i].x && newHead.y === apples[i].y) {
            ateApple = true;
            score += 10;
            currentScoreEl.innerText = score;
            speed = Math.max(30, speed - SPEED_INC);

            synth.playEatSound();
            triggerScreenShake();
            spawnParticles(apples[i].x, apples[i].y, COLOR_APPLE);

            // Remove eaten apple
            apples.splice(i, 1);
            break; // Only eat one apple per tick
        }
    }

    if (ateApple) {
        placeApples(); // Will replenish missing apple + add new ones if threshold met
    } else {
        snake.pop(); // Remove tail if we didn't eat
    }

    synth.playMoveSound();
}

function drawGrid() {
    ctx.strokeStyle = 'rgba(0, 255, 255, 0.05)';
    ctx.lineWidth = 1;
    for (let i = 0; i < canvas.width; i += GRID_SIZE) {
        ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, canvas.height); ctx.stroke();
    }
    for (let i = 0; i < canvas.height; i += GRID_SIZE) {
        ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(canvas.width, i); ctx.stroke();
    }
}

function drawGame() {
    // Clear background
    ctx.fillStyle = COLOR_BG;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    drawGrid();

    // Draw Apples with Pulsating effect based on time
    let pulseFactor = (timeLeft <= 10) ? 50 : 150; // Faster pulse when time is low
    apples.forEach(a => {
        ctx.fillStyle = COLOR_APPLE;
        ctx.shadowBlur = ((timeLeft <= 10) ? 20 : 15) + Math.sin(performance.now() / pulseFactor) * 5;
        ctx.shadowColor = COLOR_APPLE;
        ctx.fillRect(a.x * GRID_SIZE + 2, a.y * GRID_SIZE + 2, GRID_SIZE - 4, GRID_SIZE - 4);
        ctx.shadowBlur = 0;
    });

    // Draw Snake
    ctx.fillStyle = COLOR_SNAKE;
    ctx.shadowBlur = (timeLeft <= 10) ? 15 : 10;
    ctx.shadowColor = (timeLeft <= 10) ? '#ff003c' : COLOR_SNAKE; // Turn snake shadow red when low time

    for (let i = 0; i < snake.length; i++) {
        let segment = snake[i];
        // Head is slightly brighter
        if (i === 0) {
            ctx.fillStyle = '#ffffff';
        } else {
            // Decay trailing colors slightly to blue
            ctx.fillStyle = (timeLeft <= 10 && i % 2 === 0) ? '#ff003c' : COLOR_SNAKE; // Flashy red segments when low time
            ctx.globalAlpha = 1 - (i / (snake.length * 1.5));
        }
        ctx.fillRect(segment.x * GRID_SIZE + 1, segment.y * GRID_SIZE + 1, GRID_SIZE - 2, GRID_SIZE - 2);
    }
    ctx.globalAlpha = 1.0;
    ctx.shadowBlur = 0;

    // Draw Dead Body Parts (Scattered)
    deadBodyParts.forEach(part => {
        ctx.save();
        ctx.translate(part.x + GRID_SIZE / 2, part.y + GRID_SIZE / 2);
        ctx.rotate(part.rotation);

        ctx.fillStyle = part.color;
        ctx.shadowBlur = 10;
        ctx.shadowColor = part.color;

        // Slightly shrink the scattered parts as they fly
        ctx.fillRect(-GRID_SIZE / 2 + 2, -GRID_SIZE / 2 + 2, GRID_SIZE - 4, GRID_SIZE - 4);
        ctx.restore();
    });

    // Draw Particles
    drawParticles();
}

function updatePhysics() {
    // Update dead body pieces for the explosion effect
    deadBodyParts.forEach(part => {
        part.x += part.vx;
        part.y += part.vy;
        part.rotation += part.vRot;

        // Add gravity or drag if desired, here just friction
        part.vx *= 0.98;
        part.vy *= 0.98;
    });
}

function gameLoop(timestamp) {
    let dt = timestamp - lastTime;
    lastTime = timestamp;
    accumulator += dt;

    if (currentGameState === 'PLAYING') {
        timerAccumulator += dt;

        // 1 Second passed for the countdown
        if (timerAccumulator >= 1000) {
            timerAccumulator -= 1000;
            timeLeft--;
            timeLeftEl.innerText = timeLeft;

            // Critical time juice
            if (timeLeft <= 10 && timeLeft > 0) {
                timeLeftEl.classList.add('time-warning');
                triggerScreenShake(); // shake every second on tick
                synth.playMoveSound(); // Use tiny beep for tick countdown
            }

            if (timeLeft <= 0) {
                timeLeft = 0;
                timeLeftEl.innerText = 0;
                gameOver();
            }
        }

        if (accumulator >= speed) {
            updateLogic();
            accumulator = 0;
        }
    }

    // Always update visual physics regardless of logic ticks
    updateParticles();
    if (currentGameState === 'GAMEOVER') {
        updatePhysics();
    }

    drawGame();

    gameLoopId = requestAnimationFrame(gameLoop);
}

// Initial draw of the background
ctx.fillStyle = COLOR_BG;
ctx.fillRect(0, 0, canvas.width, canvas.height);
drawGrid();
