const socket = io();

const createSessionBtn = document.getElementById('createSessionBtn');
const sessionIdDisplay = document.getElementById('sessionId');
const joinSessionIdInput = document.getElementById('joinSessionId');
const playerIdInput = document.getElementById('playerId');
const playerNameInput = document.getElementById('playerName');
const joinBtn = document.getElementById('joinBtn');
const startQuizBtn = document.getElementById('startQuizBtn');
const playersList = document.getElementById('playersList');
const questionText = document.getElementById('questionText');
const optionsContainer = document.getElementById('options');
const timerEl = document.getElementById('timer');
const resultEl = document.getElementById('result');
const submitAnswerBtn = document.getElementById('submitAnswerBtn');
const logEl = document.getElementById('log');
const isAdminCheckbox = document.getElementById('isAdminCheckbox');

let selectedAnswer = null;
let currentSessionId = null;
let currentPlayerId = null;
let countdownInterval = null;

createSessionBtn.addEventListener('click', async () => {
  try {
    const res = await fetch('/session/create', { method: 'POST' });
    const data = await res.json();
    sessionIdDisplay.textContent = data.sessionId;
    joinSessionIdInput.value = data.sessionId;
    log(`Created session ${data.sessionId}`);
  } catch (error) {
    log(`Failed to create session: ${error.message}`);
  }
});

joinBtn.addEventListener('click', () => {
  const sessionId = joinSessionIdInput.value.trim();
  const playerId = playerIdInput.value.trim();
  const name = playerNameInput.value.trim();
  const isAdmin = isAdminCheckbox.checked;

  socket.emit('join_session', { sessionId, playerId, name, isAdmin }, (res) => {
    if (!res?.ok) {
      log(`Join failed: ${res?.message || 'Unknown error'}`);
      return;
    }
    currentSessionId = sessionId;
    currentPlayerId = playerId;
    log(`Joined session ${sessionId} as ${name}`);
    playersList.innerHTML = renderPlayers(res.players);
  });
});

startQuizBtn.addEventListener('click', () => {
  if (!currentSessionId || !currentPlayerId) {
    log('Join a session as admin first.');
    return;
  }

  socket.emit('start_quiz', { sessionId: currentSessionId, playerId: currentPlayerId }, (res) => {
    if (!res?.ok) {
      log(`Cannot start quiz: ${res?.message}`);
    }
  });
});

submitAnswerBtn.addEventListener('click', () => {
  if (!selectedAnswer) {
    log('Select an answer first.');
    return;
  }
  if (!currentSessionId || !currentPlayerId) {
    log('Join a session first.');
    return;
  }

  socket.emit(
    'submit_answer',
    { sessionId: currentSessionId, playerId: currentPlayerId, answer: selectedAnswer },
    (res) => {
      if (res?.ok) {
        log(`Answer submitted: ${selectedAnswer}`);
      } else {
        log(`Answer rejected: ${res?.message}`);
      }
    },
  );
});

socket.on('players_update', ({ players }) => {
  playersList.innerHTML = renderPlayers(players);
});

socket.on('answers_update', ({ submittedPlayers, totalPlayers }) => {
  log(`Answers: ${submittedPlayers}/${totalPlayers}`);
});

socket.on('quiz_started', ({ question, options, endsAt }) => {
  questionText.textContent = question;
  optionsContainer.innerHTML = '';
  resultEl.textContent = '';
  selectedAnswer = null;

  options.forEach((option) => {
    const optBtn = document.createElement('button');
    optBtn.textContent = option;
    optBtn.addEventListener('click', () => selectAnswer(option, optBtn));
    optionsContainer.appendChild(optBtn);
  });

  startCountdown(endsAt);
  log('Quiz started!');
});

socket.on('quiz_result', (payload) => {
  stopCountdown();
  resultEl.textContent = JSON.stringify(payload, null, 2);
  log('Quiz finished.');
});

function renderPlayers(players = []) {
  if (!players.length) return '<li>No players yet</li>';
  return players
    .map((p) => `<li>${p.name} (${p.playerId})${p.isAdmin ? ' ⭐' : ''}</li>`)
    .join('');
}

function selectAnswer(answer, buttonEl) {
  selectedAnswer = answer;
  [...optionsContainer.children].forEach((child) => child.classList.remove('selected'));
  buttonEl.classList.add('selected');
}

function startCountdown(endsAt) {
  stopCountdown();
  const update = () => {
    const remainingMs = Math.max(0, endsAt - Date.now());
    timerEl.textContent = `Timer: ${(remainingMs / 1000).toFixed(1)}s`;
    if (remainingMs <= 0) {
      stopCountdown();
    }
  };
  update();
  countdownInterval = setInterval(update, 100);
}

function stopCountdown() {
  if (countdownInterval) {
    clearInterval(countdownInterval);
    countdownInterval = null;
  }
}

function log(message) {
  const timestamp = new Date().toLocaleTimeString();
  logEl.textContent = `[${timestamp}] ${message}\n` + logEl.textContent;
}

