/**
 * PENALTY SHOOTOUT CHAMPIONSHIP SIMULATOR
 * Core Logic and Game State Machine incorporating AI prediction analytics,
 * dynamic audio, precision collision animations, and persistent storage.
 */

/* ==========================================================================
   1. GLOBAL & GAME STATE VARIABLES
   ========================================================================== */
let playerTeam = "";
let cpuTeam = "";

let round = 1;
let playerScore = 0;
let cpuScore = 0;
let isPlayerTurn = true;
let isSuddenDeath = false;
let gameOver = false;
let isPaused = false; // Prevents actions while game is paused
let waitingForDive = false;
let playerDiveChoice = "center";
let playerTracker = []; // goal tracking (true = score, false = miss)
let cpuTracker = [];

/* ==========================================================================
   2. AI & ANALYTICS TRACKING
   Tracks the last 10 player shot directions to calculate diving probabilities
   ========================================================================== */
let playerShotHistory = []; 
const MAX_HISTORY = 10;

// Local Storage for lifetime win/loss
let statsWins = parseInt(localStorage.getItem("ps_wins") || "0");
let statsLosses = parseInt(localStorage.getItem("ps_losses") || "0");

const teams = ["Brazil", "Argentina", "France", "Germany", "Spain"];

/* ==========================================================================
   3. WEB AUDIO API SYNTHESIZER
   Using native browser synthesis ensures zero load times and no external 
   MP3 dependencies, showcasing clean web architecture.
   ========================================================================== */
let audioCtx = null;

function initAudio() {
  if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
}

function playTone(freq, type, duration, vol) {
  if (!audioCtx) return;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
  gain.gain.setValueAtTime(vol, audioCtx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + duration);
  osc.connect(gain);
  gain.connect(audioCtx.destination);
  osc.start();
  osc.stop(audioCtx.currentTime + duration);
}

// Map logical actions to specific synthesizer sounds
function playKickSound() { playTone(150, "triangle", 0.2, 0.5); }
function playWhistleSound() { playTone(1200, "square", 0.4, 0.2); setTimeout(()=>playTone(1300, "square", 0.6, 0.2), 200); }
function playGoalSound() { playTone(400, "sine", 0.5, 0.5); playTone(600, "sine", 0.6, 0.5); playTone(800, "sine", 0.7, 0.4); }
function playSaveSound() { playTone(100, "sawtooth", 0.3, 0.5); }

/* ==========================================================================
   4. INITIALIZATION & SETUP
   ========================================================================== */
/**
 * Loads historical data from the browser's localStorage for the AI to analyze.
 */
function loadHistory() {
  const h = localStorage.getItem("ps_history");
  if (h) {
    try { playerShotHistory = JSON.parse(h); } catch (e) { playerShotHistory = []; }
  }
}

/**
 * Saves a new shot direction into the rolling history buffer to evolve the AI.
 */
function saveHistory(direction) {
  playerShotHistory.push(direction);
  if (playerShotHistory.length > MAX_HISTORY) playerShotHistory.shift();
  localStorage.setItem("ps_history", JSON.stringify(playerShotHistory));
}

// ---- UI Navigation Functions ----

function toggleInstructions() {
  const modal = document.getElementById("instructions-modal");
  modal.classList.toggle("active");
}

function showTeams() {
  initAudio(); // Required on first user interaction to bypass browser audio autoplay limits
  document.getElementById("home").classList.remove("active");
  document.getElementById("teams-screen").classList.add("active");
}

function selectTeam(element, team) {
  initAudio();
  playerTeam = team;
  document.querySelectorAll(".team").forEach(t => t.classList.remove("selected"));
  element.classList.add("selected");
  document.getElementById("startBtn").disabled = false;
}

/**
 * Triggers an artificial loading delay, demonstrating asynchronous flow.
 */
function simulateLoading() {
  document.getElementById("teams-screen").classList.remove("active");
  document.getElementById("loading-screen").classList.add("active");
  // Pre-load history while 'loading'
  loadHistory();
  setTimeout(startGame, 1500);
}

function startGame() {
  // Select random CPU team without conflicting with Player's choice
  do { cpuTeam = teams[Math.floor(Math.random() * teams.length)]; } while (cpuTeam === playerTeam);

  // Reset Game State variables
  round = 1;
  playerScore = 0;
  cpuScore = 0;
  isPlayerTurn = true;
  isSuddenDeath = false;
  gameOver = false;
  isPaused = false;
  playerTracker = [];
  cpuTracker = [];

  document.getElementById("loading-screen").classList.remove("active");
  document.getElementById("end-screen").classList.remove("active");
  document.getElementById("game").classList.add("active");

  document.getElementById("player-banner").innerText = playerTeam + " (You)";
  document.getElementById("cpu-banner").innerText = cpuTeam + " (CPU)";
  document.getElementById("pauseBtn").innerText = "⏸ Pause";
  
  playWhistleSound();
  updateUI();
  resetBall(true);
}

function togglePause() {
  if (gameOver) return;
  isPaused = !isPaused;
  document.getElementById("pauseBtn").innerText = isPaused ? "▶ Resume" : "⏸ Pause";
}

/* ==========================================================================
   5. AI PREDICTION ALGORITHM
   Calculates probability density based on Player history array.
   ========================================================================== */
function getAIPrediction() {
  // If not enough history, fallback to random (1/3)
  if (playerShotHistory.length < 3) {
    const dirs = ["left", "center", "right"];
    return dirs[Math.floor(Math.random() * 3)];
  }

  // Count historical distributions
  let counts = { left: 0, center: 0, right: 0 };
  for (let d of playerShotHistory) counts[d]++;
  
  let total = playerShotHistory.length;
  let rand = Math.random();
  
  // Weights the random generation natively using historical frequency
  if (rand < counts.left / total) return "left";
  else if (rand < (counts.left + counts.center) / total) return "center";
  return "right";
}

/* ==========================================================================
   6. CORE GAMEPLAY MECHANICS
   ========================================================================== */

/**
 * Handles the Player's offensive stage (Shoot phase)
 */
function shoot(event) {
  // Block interaction if paused, game over, or waiting for transition
  if (!isPlayerTurn || gameOver || isPaused || document.getElementById("ball").classList.contains("ball-bounce-out")) return;

  playKickSound();

  const goal = event.currentTarget;
  const rect = goal.getBoundingClientRect();
  const x = event.clientX - rect.left;
  const y = event.clientY - rect.top;

  const ball = document.getElementById("ball");
  const target = document.getElementById("target");
  const keeper = document.getElementById("keeper");

  // Show visual target and move ball natively using precise CSS coordinates
  target.style.display = "block";
  target.style.left = x + "px";
  target.style.top = y + "px";

  ball.style.left = x + "px";
  ball.style.top = y + "px";

  // Translate exact coordinate into general tracking chunk (Left third, center third, right third)
  const thirdWidth = rect.width / 3;
  let playerDir = x < thirdWidth ? "left" : x < (thirdWidth * 2) ? "center" : "right";
  
  saveHistory(playerDir);

  const keeperChoice = getAIPrediction();

  // Wait for ball travel animation before checking resolution
  setTimeout(() => {
    let saved = (playerDir === keeperChoice);

    if (saved) {
      // Precision Save Move: AI Keeper snaps exactly to the ball's coordinates
      keeper.style.left = x + "px";
      keeper.style.top = (y - 20) + "px"; 
      
      playSaveSound();
      document.getElementById("result").innerText = "❌ Saved by AI!";
      ball.classList.add("ball-bounce-out");
      playerTracker.push(false);
    } else {
      // Missed Move: Keeper dives generally, misses the precise Y/X coordinates
      let missX = (keeperChoice === "left") ? "20%" : (keeperChoice === "right") ? "80%" : "50%";
      keeper.style.left = missX;
      keeper.style.top = "100px";
      
      playGoalSound();
      document.getElementById("result").innerText = "⚽ Goal!";
      goal.classList.add("shaking");
      playerScore++;
      playerTracker.push(true);
      setTimeout(() => goal.classList.remove("shaking"), 500); // Remove shake animation safely
    }

    isPlayerTurn = false;
    updateUI();

    // Trigger state machine check
    setTimeout(() => checkGameState(cpuTurn), 1500);
  }, 400); 
}

/**
 * Initiates the CPU's offensive stage (Defend phase)
 */
function cpuTurn() {
  if (gameOver) return;
  isPlayerTurn = false;
  waitingForDive = true;
  playerDiveChoice = "center"; 
  resetKeeper();

  document.getElementById("turn").innerText = "Defend! Press ⬅️ ⬆️ ➡️";
  document.getElementById("result").innerText = "Use arrows to dive!";
  updateSides();
}

/**
 * Listens for user's keyboard input to execute the dive while defending
 */
document.addEventListener("keydown", function(e) {
  if (!waitingForDive || gameOver || isPaused) return;

  let direction = null;
  if (e.key === "ArrowLeft") direction = "left";
  if (e.key === "ArrowUp") direction = "center";
  if (e.key === "ArrowRight") direction = "right";

  if (!direction) return;

  playerDiveChoice = direction;
  waitingForDive = false;
  
  processCpuShot();
});

function processCpuShot() {
  const directions = ["left", "center", "right"];
  const cpuShot = directions[Math.floor(Math.random() * 3)];

  const target = document.getElementById("target");
  const ball = document.getElementById("ball");
  const keeper = document.getElementById("keeper");
  const goal = document.querySelector(".goal");

  // Dynamically calculate coordinate percentages for the CPU engine
  let targetXPercent = (cpuShot === "left") ? 20 : (cpuShot === "center") ? 50 : 80;
  let targetYPercent = 40 + Math.random() * 30; // Randomize height variation
  
  target.style.left = targetXPercent + "%";
  target.style.top = targetYPercent + "%";
  target.style.display = "block";
  
  playKickSound();

  ball.style.left = targetXPercent + "%";
  ball.style.top = targetYPercent + "%";

  setTimeout(() => {
    let saved = (cpuShot === playerDiveChoice);

    if (saved) {
      // Player made correct prediction - match CPU exact spot
      keeper.style.left = targetXPercent + "%";
      keeper.style.top = (targetYPercent - 10) + "%";
      
      playSaveSound();
      document.getElementById("result").innerText = "🧤 You saved it!";
      ball.classList.add("ball-bounce-out");
      cpuTracker.push(false);
    } else {
      let missX = (playerDiveChoice === "left") ? "20%" : (playerDiveChoice === "right") ? "80%" : "50%";
      keeper.style.left = missX;
      keeper.style.top = "auto";
      
      playGoalSound();
      document.getElementById("result").innerText = "😢 Goal by CPU!";
      goal.classList.add("shaking");
      cpuScore++;
      cpuTracker.push(true);
      setTimeout(() => goal.classList.remove("shaking"), 500);
    }
    
    setTimeout(() => { target.style.display = "none"; }, 800);

    isPlayerTurn = true;
    if (!isSuddenDeath) round++; 
    else round++; // In sudden death, each loop cycle implies an incremented round.
    
    updateUI();
    setTimeout(() => checkGameState(playerTurnSequence), 1500);
  }, 400);
}

function playerTurnSequence() {
  if (gameOver) return;
  document.getElementById("turn").innerText = "Your Turn (Shoot)";
  document.getElementById("result").innerText = "Click inside goal to shoot";
  resetBall(false);
  resetKeeper();
  updateSides();
}

/* ==========================================================================
   7. GAME STATE MACHINE (Win, Loss, Sudden Death Calculations)
   ========================================================================== */
function checkGameState(nextTurnFn) {
  let pRemaining = isSuddenDeath ? 1 : (5 - playerTracker.length);
  let cRemaining = isSuddenDeath ? 1 : (5 - cpuTracker.length);

  // During sudden death, match points can resolve immediately
  if (isSuddenDeath && isPlayerTurn) {
     if (playerScore !== cpuScore) {
       endGame(playerScore > cpuScore);
       return;
     }
  }

  // Optimize Early Win Check (e.g. up 3-0 with 1 shot remaining)
  if (!isSuddenDeath && playerTracker.length <= 5 && cpuTracker.length <= 5) {
     if (playerScore > cpuScore + cRemaining) { endGame(true); return; }
     if (cpuScore > playerScore + pRemaining) { endGame(false); return; }
  }

  // Trigger Sudden Death Phase
  if (!isSuddenDeath && playerTracker.length === 5 && cpuTracker.length === 5) {
     if (playerScore === cpuScore) {
       isSuddenDeath = true;
       document.getElementById("round-info").innerText = "Sudden Death!";
       document.getElementById("round-info").style.color = "#ef4444";
     } else {
       endGame(playerScore > cpuScore); return;
     }
  }

  // Callback to execute next sequence securely
  nextTurnFn();
}

function endGame(playerWon) {
  gameOver = true;
  playWhistleSound();
  
  if (playerWon) {
    statsWins++;
    localStorage.setItem("ps_wins", statsWins);
    document.getElementById("end-title").innerText = "🏆 You Won!";
    document.getElementById("end-title").style.color = "#4ade80";
  } else {
    statsLosses++;
    localStorage.setItem("ps_losses", statsLosses);
    document.getElementById("end-title").innerText = "💀 You Lost!";
    document.getElementById("end-title").style.color = "#f87171";
  }

  document.getElementById("end-score").innerText = playerScore + " - " + cpuScore;
  document.getElementById("stat-wins").innerText = statsWins;
  document.getElementById("stat-losses").innerText = statsLosses;

  setTimeout(() => {
    document.getElementById("game").classList.remove("active");
    document.getElementById("end-screen").classList.add("active");
  }, 1000);
}

function restartGame() {
  document.getElementById("end-screen").classList.remove("active");
  document.getElementById("teams-screen").classList.add("active");
}

/* ==========================================================================
   8. VISUAL / UI RENDER LOOP
   ========================================================================== */
function updateUI() {
  document.getElementById("score").innerText = playerScore + " - " + cpuScore;

  if (!isSuddenDeath) {
    document.getElementById("round-info").innerText = "Round " + Math.min(round, 5) + " / 5";
  } else {
    document.getElementById("round-info").innerText = "Sudden Death: R" + (round - 5);
  }

  renderTrackers();
}

/**
 * Creates visual DOM tracking dots below team banners.
 */
function renderTrackers() {
  const pTracker = document.getElementById("player-tracker");
  const cTracker = document.getElementById("cpu-tracker");
  
  pTracker.innerHTML = "";
  cTracker.innerHTML = "";

  playerTracker.forEach(scoreStatus => {
    let dot = document.createElement("div");
    dot.className = "dot " + (scoreStatus ? "scored" : "miss");
    pTracker.appendChild(dot);
  });

  cpuTracker.forEach(scoreStatus => {
    let dot = document.createElement("div");
    dot.className = "dot " + (scoreStatus ? "scored" : "miss");
    cTracker.appendChild(dot);
  });
}

function resetBall(initial) {
  const ball = document.getElementById("ball");
  ball.classList.remove("ball-bounce-out");
  ball.style.transition = "none"; // Disable CSS transitons instantly to snap ball back
  ball.style.left = "50%";
  ball.style.top = "auto";
  ball.style.bottom = "80px";
  ball.style.transform = "translateX(-50%)"; 
  
  if (!initial) {
    setTimeout(() => {
      // Re-initialize physics after 1 frame latency
      ball.style.transition = "top 0.4s cubic-bezier(0.2, 0.8, 0.2, 1), left 0.4s cubic-bezier(0.2, 0.8, 0.2, 1), transform 0.4s";
    }, 50);
  }
}

function resetKeeper() {
  const keeper = document.getElementById("keeper");
  keeper.style.transition = "none";
  keeper.style.left = "50%";
  keeper.style.top = "auto";
  keeper.style.bottom = "10px";
  setTimeout(() => {
    keeper.style.transition = "top 0.4s cubic-bezier(0.2, 0.8, 0.2, 1), left 0.4s cubic-bezier(0.2, 0.8, 0.2, 1)";
  }, 50);
}

/**
 * Toggles thematic colorations depending on active offense/defense status.
 */
function updateSides() {
  const ball = document.getElementById("ball");
  const keeper = document.getElementById("keeper");

  ball.classList.remove("player-ball", "cpu-ball");
  keeper.classList.remove("player-keeper", "cpu-keeper");

  if (isPlayerTurn) {
    ball.classList.add("player-ball");
    keeper.classList.add("cpu-keeper");
  } else {
    ball.classList.add("cpu-ball");
    keeper.classList.add("player-keeper");
  }
}